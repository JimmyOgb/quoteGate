// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title RealFiReceiptVault
/// @notice ERC-2771 showcase contract for QuotaGate proving original 0-gas sender preservation and selector allowlisting.
contract RealFiReceiptVault {
    struct Receipt {
        address user;
        string resourceId;
        bytes32 paymentRef;
        string note;
        uint256 timestamp;
    }

    address public immutable trustedSponsor;
    uint256 public receiptCount;

    mapping(uint256 => Receipt) public receipts;
    mapping(address => uint256[]) private _userReceiptIds;
    mapping(address => uint256) public actionScores;
    mapping(address => mapping(uint256 => uint256)) public badgeCounts;

    event ReceiptRecorded(
        uint256 indexed receiptId,
        address indexed user,
        string resourceId,
        bytes32 paymentRef,
        string note,
        uint256 timestamp
    );

    event ActionBadgeClaimed(address indexed user, uint256 indexed actionType, uint256 newScore);
    event RestrictedAdminExecuted(address indexed caller, uint256 timestamp);

    constructor(address _trustedSponsor) {
        require(_trustedSponsor != address(0), "Invalid sponsor");
        trustedSponsor = _trustedSponsor;
    }

    /// @dev Extracts the ERC-2771 appended sender when called by trustedSponsor.
    function _msgSender() internal view returns (address sender) {
        if (msg.sender == trustedSponsor && msg.data.length >= 20) {
            assembly {
                sender := shr(96, calldataload(sub(calldatasize(), 20)))
            }
        } else {
            sender = msg.sender;
        }
    }

    /// @notice Record an immutable on-chain receipt attributed to the gasless _msgSender().
    function recordReceipt(string calldata resourceId, bytes32 paymentRef, string calldata note)
        external
        returns (uint256 receiptId)
    {
        address user = _msgSender();
        receiptId = ++receiptCount;
        receipts[receiptId] = Receipt({
            user: user,
            resourceId: resourceId,
            paymentRef: paymentRef,
            note: note,
            timestamp: block.timestamp
        });
        _userReceiptIds[user].push(receiptId);

        emit ReceiptRecorded(receiptId, user, resourceId, paymentRef, note, block.timestamp);
    }

    /// @notice Claim an on-chain action badge, incrementing the user's score.
    function claimActionBadge(uint256 actionType) external returns (uint256 newScore) {
        address user = _msgSender();
        badgeCounts[user][actionType] += 1;
        newScore = actionScores[user] + 10;
        actionScores[user] = newScore;

        emit ActionBadgeClaimed(user, actionType, newScore);
    }

    /// @notice Intentionally omitted from default policy allowlist to prove TargetNotAllowed on-chain.
    function restrictedAdminAction() external {
        emit RestrictedAdminExecuted(_msgSender(), block.timestamp);
    }

    function getUserReceiptIds(address user) external view returns (uint256[] memory) {
        return _userReceiptIds[user];
    }
}
