// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title QuotaGateSponsor
/// @notice Reusable gasless sponsorship policy engine with per-user epoch quotas and one-time session activation.
/// @dev Designed for Pharos Atlantic Testnet where gas fees are charged upfront on gasLimit.
contract QuotaGateSponsor is EIP712, ReentrancyGuard, Ownable {
    using ECDSA for bytes32;

    struct Policy {
        address owner;
        uint32 maxTxPerEpoch;
        uint64 maxGasPerEpoch;
        uint64 epochDuration;
        uint64 maxGasPerTx;
        uint256 globalTxCap;
        uint256 totalSponsoredTxs;
        bool paused;
    }

    struct Session {
        address sessionKey;
        uint64 expiry;
        bool active;
    }

    struct EpochUsage {
        uint64 epochId;
        uint32 txCount;
        uint64 gasUsed;
    }

    bytes32 public constant ACTIVATE_SESSION_TYPEHASH = keccak256(
        "ActivateSession(uint256 policyId,address user,address sessionKey,uint64 expiry,uint256 nonce,uint256 deadline)"
    );

    bytes32 public constant EXECUTE_SPONSORED_TYPEHASH = keccak256(
        "ExecuteSponsored(uint256 policyId,address user,address target,bytes32 dataHash,uint64 gasLimit,uint256 nonce,uint256 deadline)"
    );

    uint256 public policyCount;
    uint256 public totalGlobalSponsoredTxs;

    mapping(uint256 => Policy) public policies;
    mapping(uint256 => mapping(address => bool)) public allowedTargets;
    mapping(uint256 => mapping(address => mapping(bytes4 => bool))) public allowedSelectors;
    mapping(uint256 => mapping(address => Session)) public sessions;
    mapping(uint256 => mapping(address => uint256)) public nonces;
    mapping(uint256 => mapping(address => EpochUsage)) public usage;

    // --- Custom Errors ---
    error PolicyNotFound(uint256 policyId);
    error PolicyPaused(uint256 policyId);
    error NotPolicyOwner(uint256 policyId, address caller);
    error InvalidPolicyConfig();
    error InvalidSignature();
    error SignatureExpired(uint256 deadline);
    error InvalidSessionKey();
    error SessionNotActive(uint256 policyId, address user);
    error SessionExpired(uint256 policyId, address user, uint64 expiry);
    error CalldataTooShort();
    error TargetNotAllowed(uint256 policyId, address target, bytes4 selector);
    error GasLimitTooHigh(uint256 policyId, uint64 requested, uint64 maxAllowed);
    error TxQuotaExceeded(uint256 policyId, address user, uint32 used, uint32 limit);
    error GasQuotaExceeded(uint256 policyId, address user, uint64 used, uint64 requested, uint64 limit);
    error GlobalCapExceeded(uint256 policyId, uint256 used, uint256 cap);
    error TargetCallFailed(bytes reason);

    // --- Events ---
    event PolicyCreated(
        uint256 indexed policyId,
        address indexed owner,
        uint32 maxTxPerEpoch,
        uint64 maxGasPerEpoch,
        uint64 epochDuration,
        uint64 maxGasPerTx,
        uint256 globalTxCap
    );
    event PolicyPausedUpdated(uint256 indexed policyId, bool paused);
    event AllowlistUpdated(uint256 indexed policyId, address indexed target, bytes4 indexed selector, bool allowed);
    event SessionActivated(uint256 indexed policyId, address indexed user, address indexed sessionKey, uint64 expiry);
    event SponsoredExecution(
        uint256 indexed policyId,
        address indexed user,
        address indexed target,
        bytes4 selector,
        uint64 gasLimit,
        uint32 newTxCount,
        uint64 newGasUsed
    );

    constructor() EIP712("QuotaGateSponsor", "1") Ownable(msg.sender) {}

    /// @notice Register a new isolated sponsorship policy with initial target & selector allowlists.
    function createPolicy(
        uint32 maxTxPerEpoch,
        uint64 maxGasPerEpoch,
        uint64 epochDuration,
        uint64 maxGasPerTx,
        uint256 globalTxCap,
        address[] calldata targets,
        bytes4[][] calldata selectors
    ) external returns (uint256 policyId) {
        if (
            maxTxPerEpoch == 0 || maxGasPerEpoch == 0 || epochDuration == 0 || maxGasPerTx == 0
                || maxGasPerTx > maxGasPerEpoch || globalTxCap == 0 || targets.length != selectors.length
        ) {
            revert InvalidPolicyConfig();
        }

        policyId = ++policyCount;
        policies[policyId] = Policy({
            owner: msg.sender,
            maxTxPerEpoch: maxTxPerEpoch,
            maxGasPerEpoch: maxGasPerEpoch,
            epochDuration: epochDuration,
            maxGasPerTx: maxGasPerTx,
            globalTxCap: globalTxCap,
            totalSponsoredTxs: 0,
            paused: false
        });

        for (uint256 i = 0; i < targets.length; ++i) {
            address target = targets[i];
            if (target == address(0)) revert InvalidPolicyConfig();
            allowedTargets[policyId][target] = true;
            bytes4[] calldata sels = selectors[i];
            for (uint256 j = 0; j < sels.length; ++j) {
                allowedSelectors[policyId][target][sels[j]] = true;
                emit AllowlistUpdated(policyId, target, sels[j], true);
            }
        }

        emit PolicyCreated(
            policyId, msg.sender, maxTxPerEpoch, maxGasPerEpoch, epochDuration, maxGasPerTx, globalTxCap
        );
    }

    /// @notice Pause or unpause a policy (policy owner only).
    function setPolicyPaused(uint256 policyId, bool paused) external {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyNotFound(policyId);
        if (policy.owner != msg.sender) revert NotPolicyOwner(policyId, msg.sender);
        policy.paused = paused;
        emit PolicyPausedUpdated(policyId, paused);
    }

    /// @notice Add or remove a target/selector pair from a policy's allowlist (policy owner only).
    function updateAllowlist(uint256 policyId, address target, bytes4 selector, bool allowed) external {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyNotFound(policyId);
        if (policy.owner != msg.sender) revert NotPolicyOwner(policyId, msg.sender);
        if (target == address(0)) revert InvalidPolicyConfig();

        allowedTargets[policyId][target] = allowed;
        allowedSelectors[policyId][target][selector] = allowed;
        emit AllowlistUpdated(policyId, target, selector, allowed);
    }

    /// @notice One-time EIP-712 session activation signed by the 0-gas user.
    function activateSession(
        uint256 policyId,
        address user,
        address sessionKey,
        uint64 expiry,
        uint256 deadline,
        bytes calldata userSig
    ) external {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyNotFound(policyId);
        if (policy.paused) revert PolicyPaused(policyId);
        if (block.timestamp > deadline) revert SignatureExpired(deadline);
        if (user == address(0) || sessionKey == address(0) || expiry <= block.timestamp) {
            revert InvalidSessionKey();
        }

        uint256 currentNonce = nonces[policyId][user];
        bytes32 structHash = keccak256(
            abi.encode(ACTIVATE_SESSION_TYPEHASH, policyId, user, sessionKey, expiry, currentNonce, deadline)
        );
        address signer = _hashTypedDataV4(structHash).recover(userSig);
        if (signer != user) revert InvalidSignature();

        nonces[policyId][user] = currentNonce + 1;
        sessions[policyId][user] = Session({sessionKey: sessionKey, expiry: expiry, active: true});

        emit SessionActivated(policyId, user, sessionKey, expiry);
    }

    /// @notice Execute a sponsored call signed by the user's active session key.
    /// @dev Enforces per-tx gas ceiling, per-user epoch tx & gasLimit quotas, global cap, and target/selector allowlists.
    function executeSponsored(
        uint256 policyId,
        address user,
        address target,
        bytes calldata data,
        uint64 gasLimit,
        uint256 deadline,
        bytes calldata sessionSig
    ) external nonReentrant returns (bytes memory) {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyNotFound(policyId);
        if (policy.paused) revert PolicyPaused(policyId);
        if (block.timestamp > deadline) revert SignatureExpired(deadline);

        Session storage session = sessions[policyId][user];
        if (!session.active) revert SessionNotActive(policyId, user);
        if (block.timestamp > session.expiry) revert SessionExpired(policyId, user, session.expiry);

        if (data.length < 4) revert CalldataTooShort();
        bytes4 selector = bytes4(data[:4]);
        if (!allowedTargets[policyId][target] || !allowedSelectors[policyId][target][selector]) {
            revert TargetNotAllowed(policyId, target, selector);
        }

        if (gasLimit == 0 || gasLimit > policy.maxGasPerTx) {
            revert GasLimitTooHigh(policyId, gasLimit, policy.maxGasPerTx);
        }

        uint64 currentEpoch = uint64(block.timestamp / policy.epochDuration);
        EpochUsage storage userUsage = usage[policyId][user];
        if (userUsage.epochId != currentEpoch) {
            userUsage.epochId = currentEpoch;
            userUsage.txCount = 0;
            userUsage.gasUsed = 0;
        }

        if (uint256(userUsage.txCount) + 1 > policy.maxTxPerEpoch) {
            revert TxQuotaExceeded(policyId, user, userUsage.txCount, policy.maxTxPerEpoch);
        }

        if (uint256(userUsage.gasUsed) + uint256(gasLimit) > policy.maxGasPerEpoch) {
            revert GasQuotaExceeded(policyId, user, userUsage.gasUsed, gasLimit, policy.maxGasPerEpoch);
        }

        if (policy.totalSponsoredTxs + 1 > policy.globalTxCap) {
            revert GlobalCapExceeded(policyId, policy.totalSponsoredTxs, policy.globalTxCap);
        }

        uint256 currentNonce = nonces[policyId][user];
        _verifyExecuteSignature(
            session.sessionKey, policyId, user, target, keccak256(data), gasLimit, currentNonce, deadline, sessionSig
        );

        // Effects before interaction
        nonces[policyId][user] = currentNonce + 1;
        uint32 newTxCount = userUsage.txCount + 1;
        uint64 newGasUsed = userUsage.gasUsed + gasLimit;
        userUsage.txCount = newTxCount;
        userUsage.gasUsed = newGasUsed;
        policy.totalSponsoredTxs += 1;
        totalGlobalSponsoredTxs += 1;

        // ERC-2771 sender-appending call
        (bool success, bytes memory ret) = target.call{gas: gasLimit}(abi.encodePacked(data, user));
        if (!success) {
            revert TargetCallFailed(ret);
        }

        emit SponsoredExecution(policyId, user, target, selector, gasLimit, newTxCount, newGasUsed);
        return ret;
    }

    function _verifyExecuteSignature(
        address expectedSigner,
        uint256 policyId,
        address user,
        address target,
        bytes32 dataHash,
        uint64 gasLimit,
        uint256 nonce,
        uint256 deadline,
        bytes calldata sessionSig
    ) internal view {
        bytes32 structHash = keccak256(
            abi.encode(EXECUTE_SPONSORED_TYPEHASH, policyId, user, target, dataHash, gasLimit, nonce, deadline)
        );
        address signer = _hashTypedDataV4(structHash).recover(sessionSig);
        if (signer != expectedSigner) revert InvalidSignature();
    }

    /// @notice Live on-chain quota & session status helper for a user under a policy.
    function getQuotaStatus(uint256 policyId, address user)
        external
        view
        returns (
            bool active,
            address sessionKey,
            uint64 expiry,
            uint32 txUsed,
            uint32 txLimit,
            uint64 gasUsed,
            uint64 gasLimit,
            uint64 epochEndsAt,
            uint256 nonce
        )
    {
        Policy storage policy = policies[policyId];
        if (policy.owner == address(0)) revert PolicyNotFound(policyId);

        Session storage session = sessions[policyId][user];
        active = session.active && block.timestamp <= session.expiry;
        sessionKey = session.sessionKey;
        expiry = session.expiry;

        uint64 currentEpoch = uint64(block.timestamp / policy.epochDuration);
        EpochUsage storage userUsage = usage[policyId][user];
        if (userUsage.epochId == currentEpoch) {
            txUsed = userUsage.txCount;
            gasUsed = userUsage.gasUsed;
        } else {
            txUsed = 0;
            gasUsed = 0;
        }

        txLimit = policy.maxTxPerEpoch;
        gasLimit = policy.maxGasPerEpoch;
        epochEndsAt = (currentEpoch + 1) * policy.epochDuration;
        nonce = nonces[policyId][user];
    }
}
