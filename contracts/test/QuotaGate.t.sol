// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {QuotaGateSponsor} from "../src/QuotaGateSponsor.sol";
import {RealFiReceiptVault} from "../src/RealFiReceiptVault.sol";

contract QuotaGateTest is Test {
    QuotaGateSponsor public sponsor;
    RealFiReceiptVault public vault;

    uint256 internal userPk = 0xA11CE;
    address internal user;
    uint256 internal sessionPk = 0xB0B;
    address internal sessionKey;
    address internal relayer = makeAddr("relayer");
    address internal dev = makeAddr("dev");
    address internal attacker = makeAddr("attacker");

    uint256 internal policyId;

    uint32 constant MAX_TX_PER_EPOCH = 3;
    uint64 constant MAX_GAS_PER_EPOCH = 900_000;
    uint64 constant EPOCH_DURATION = 3600;
    uint64 constant MAX_GAS_PER_TX = 350_000;
    uint256 constant GLOBAL_TX_CAP = 10_000;

    function setUp() public {
        user = vm.addr(userPk);
        sessionKey = vm.addr(sessionPk);

        vm.warp(1_700_000_000);

        sponsor = new QuotaGateSponsor();
        vault = new RealFiReceiptVault(address(sponsor));

        address[] memory targets = new address[](1);
        targets[0] = address(vault);

        bytes4[][] memory selectors = new bytes4[][](1);
        selectors[0] = new bytes4[](2);
        selectors[0][0] = vault.recordReceipt.selector;
        selectors[0][1] = vault.claimActionBadge.selector;

        vm.prank(dev);
        policyId = sponsor.createPolicy(
            MAX_TX_PER_EPOCH,
            MAX_GAS_PER_EPOCH,
            EPOCH_DURATION,
            MAX_GAS_PER_TX,
            GLOBAL_TX_CAP,
            targets,
            selectors
        );
    }

    function _domainSeparator() internal view returns (bytes32) {
        return keccak256(
            abi.encode(
                keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)"),
                keccak256("QuotaGateSponsor"),
                keccak256("1"),
                block.chainid,
                address(sponsor)
            )
        );
    }

    function _signActivate(
        uint256 _pk,
        uint256 _policyId,
        address _user,
        address _sessionKey,
        uint64 _expiry,
        uint256 _nonce,
        uint256 _deadline
    ) internal view returns (bytes memory) {
        bytes32 structHash = keccak256(
            abi.encode(
                sponsor.ACTIVATE_SESSION_TYPEHASH(), _policyId, _user, _sessionKey, _expiry, _nonce, _deadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", _domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(_pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _signExecute(
        uint256 _pk,
        uint256 _policyId,
        address _user,
        address _target,
        bytes memory _data,
        uint64 _gasLimit,
        uint256 _nonce,
        uint256 _deadline
    ) internal view returns (bytes memory) {
        bytes32 structHash = keccak256(
            abi.encode(
                sponsor.EXECUTE_SPONSORED_TYPEHASH(),
                _policyId,
                _user,
                _target,
                keccak256(_data),
                _gasLimit,
                _nonce,
                _deadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", _domainSeparator(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(_pk, digest);
        return abi.encodePacked(r, s, v);
    }

    function _activateDefaultSession() internal returns (uint64 expiry) {
        expiry = uint64(block.timestamp + 86400);
        uint256 deadline = block.timestamp + 600;
        uint256 nonce = sponsor.nonces(policyId, user);
        bytes memory sig = _signActivate(userPk, policyId, user, sessionKey, expiry, nonce, deadline);

        vm.prank(relayer);
        sponsor.activateSession(policyId, user, sessionKey, expiry, deadline, sig);
    }

    function test_PolicyCreationAndAllowlistManagement() public {
        (
            address owner,
            uint32 maxTx,
            uint64 maxGas,
            uint64 epochDur,
            uint64 maxGasPerTx,
            uint256 globalCap,
            uint256 totalTxs,
            bool paused
        ) = sponsor.policies(policyId);

        assertEq(owner, dev);
        assertEq(maxTx, MAX_TX_PER_EPOCH);
        assertEq(maxGas, MAX_GAS_PER_EPOCH);
        assertEq(epochDur, EPOCH_DURATION);
        assertEq(maxGasPerTx, MAX_GAS_PER_TX);
        assertEq(globalCap, GLOBAL_TX_CAP);
        assertEq(totalTxs, 0);
        assertFalse(paused);

        assertTrue(sponsor.allowedTargets(policyId, address(vault)));
        assertTrue(sponsor.allowedSelectors(policyId, address(vault), vault.recordReceipt.selector));
        assertTrue(sponsor.allowedSelectors(policyId, address(vault), vault.claimActionBadge.selector));
        assertFalse(sponsor.allowedSelectors(policyId, address(vault), vault.restrictedAdminAction.selector));

        // Non-owner cannot update allowlist or pause
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(QuotaGateSponsor.NotPolicyOwner.selector, policyId, attacker));
        sponsor.updateAllowlist(policyId, address(vault), vault.restrictedAdminAction.selector, true);

        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(QuotaGateSponsor.NotPolicyOwner.selector, policyId, attacker));
        sponsor.setPolicyPaused(policyId, true);

        // Owner can update allowlist
        vm.prank(dev);
        sponsor.updateAllowlist(policyId, address(vault), vault.restrictedAdminAction.selector, true);
        assertTrue(sponsor.allowedSelectors(policyId, address(vault), vault.restrictedAdminAction.selector));
    }

    function test_ActivateOnceAndExecuteMultipleGaslessCallsPreservingUser() public {
        assertEq(user.balance, 0);
        uint64 expiry = _activateDefaultSession();

        (bool active, address sk, uint64 exp, uint32 txUsed, uint32 txLimit, uint64 gasUsed, uint64 gasLimit,, uint256 nonce)
        = sponsor.getQuotaStatus(policyId, user);
        assertTrue(active);
        assertEq(sk, sessionKey);
        assertEq(exp, expiry);
        assertEq(txUsed, 0);
        assertEq(txLimit, MAX_TX_PER_EPOCH);
        assertEq(gasUsed, 0);
        assertEq(gasLimit, MAX_GAS_PER_EPOCH);
        assertEq(nonce, 1);

        // Call 1: recordReceipt
        bytes memory data1 =
            abi.encodeCall(vault.recordReceipt, ("signal-btc-01", keccak256("x402-ref-1"), "First gasless receipt"));
        uint64 reqGas = 250_000;
        uint256 deadline = block.timestamp + 600;
        bytes memory sig1 = _signExecute(sessionPk, policyId, user, address(vault), data1, reqGas, 1, deadline);

        vm.prank(relayer);
        sponsor.executeSponsored(policyId, user, address(vault), data1, reqGas, deadline, sig1);

        // Verify ERC-2771 preserved 0-gas user (NOT relayer!)
        (address receiptUser, string memory resId, bytes32 payRef,,) = vault.receipts(1);
        assertEq(receiptUser, user);
        assertEq(resId, "signal-btc-01");
        assertEq(payRef, keccak256("x402-ref-1"));

        // Call 2: claimActionBadge
        bytes memory data2 = abi.encodeCall(vault.claimActionBadge, (1));
        bytes memory sig2 = _signExecute(sessionPk, policyId, user, address(vault), data2, 200_000, 2, deadline);
        vm.prank(relayer);
        sponsor.executeSponsored(policyId, user, address(vault), data2, 200_000, deadline, sig2);

        assertEq(vault.actionScores(user), 10);
        assertEq(vault.actionScores(relayer), 0);

        // Call 3: recordReceipt again
        bytes memory data3 =
            abi.encodeCall(vault.recordReceipt, ("signal-eth-02", keccak256("x402-ref-2"), "Third gasless receipt"));
        bytes memory sig3 = _signExecute(sessionPk, policyId, user, address(vault), data3, 250_000, 3, deadline);
        vm.prank(relayer);
        sponsor.executeSponsored(policyId, user, address(vault), data3, 250_000, deadline, sig3);

        (,,, txUsed,, gasUsed,,, nonce) = sponsor.getQuotaStatus(policyId, user);
        assertEq(txUsed, 3);
        assertEq(gasUsed, 700_000);
        assertEq(nonce, 4);
    }

    function test_Revert_TxQuotaExceededOnCallNPlusOne() public {
        _activateDefaultSession();
        uint256 deadline = block.timestamp + 600;

        for (uint256 i = 0; i < MAX_TX_PER_EPOCH; i++) {
            bytes memory data = abi.encodeCall(vault.claimActionBadge, (i));
            uint256 nonce = sponsor.nonces(policyId, user);
            bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, 150_000, nonce, deadline);
            vm.prank(relayer);
            sponsor.executeSponsored(policyId, user, address(vault), data, 150_000, deadline, sig);
        }

        // 4th call must revert with TxQuotaExceeded
        bytes memory data4 = abi.encodeCall(vault.claimActionBadge, (99));
        uint256 nonce4 = sponsor.nonces(policyId, user);
        bytes memory sig4 = _signExecute(sessionPk, policyId, user, address(vault), data4, 150_000, nonce4, deadline);

        vm.prank(relayer);
        vm.expectRevert(
            abi.encodeWithSelector(
                QuotaGateSponsor.TxQuotaExceeded.selector, policyId, user, MAX_TX_PER_EPOCH, MAX_TX_PER_EPOCH
            )
        );
        sponsor.executeSponsored(policyId, user, address(vault), data4, 150_000, deadline, sig4);
    }

    function test_Revert_GasQuotaExceeded() public {
        _activateDefaultSession();
        uint256 deadline = block.timestamp + 600;

        // 2 calls of 350_000 each = 700_000 gasUsed
        for (uint256 i = 0; i < 2; i++) {
            bytes memory data = abi.encodeCall(vault.claimActionBadge, (i));
            uint256 nonce = sponsor.nonces(policyId, user);
            bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, 350_000, nonce, deadline);
            vm.prank(relayer);
            sponsor.executeSponsored(policyId, user, address(vault), data, 350_000, deadline, sig);
        }

        // 3rd call requesting 250_000 -> 700_000 + 250_000 = 950_000 > 900_000
        bytes memory data3 = abi.encodeCall(vault.claimActionBadge, (2));
        uint256 nonce3 = sponsor.nonces(policyId, user);
        bytes memory sig3 = _signExecute(sessionPk, policyId, user, address(vault), data3, 250_000, nonce3, deadline);

        vm.prank(relayer);
        vm.expectRevert(
            abi.encodeWithSelector(
                QuotaGateSponsor.GasQuotaExceeded.selector, policyId, user, 700_000, 250_000, MAX_GAS_PER_EPOCH
            )
        );
        sponsor.executeSponsored(policyId, user, address(vault), data3, 250_000, deadline, sig3);
    }

    function test_Revert_GasLimitTooHigh() public {
        _activateDefaultSession();
        uint256 deadline = block.timestamp + 600;
        bytes memory data = abi.encodeCall(vault.claimActionBadge, (1));
        uint256 nonce = sponsor.nonces(policyId, user);
        uint64 tooHigh = MAX_GAS_PER_TX + 1;
        bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, tooHigh, nonce, deadline);

        vm.prank(relayer);
        vm.expectRevert(
            abi.encodeWithSelector(QuotaGateSponsor.GasLimitTooHigh.selector, policyId, tooHigh, MAX_GAS_PER_TX)
        );
        sponsor.executeSponsored(policyId, user, address(vault), data, tooHigh, deadline, sig);
    }

    function test_Revert_TargetNotAllowed_SelectorAndContract() public {
        _activateDefaultSession();
        uint256 deadline = block.timestamp + 600;

        // 1. Unlisted selector on allowlisted vault
        bytes memory data1 = abi.encodeCall(vault.restrictedAdminAction, ());
        uint256 nonce = sponsor.nonces(policyId, user);
        bytes memory sig1 = _signExecute(sessionPk, policyId, user, address(vault), data1, 150_000, nonce, deadline);

        vm.prank(relayer);
        vm.expectRevert(
            abi.encodeWithSelector(
                QuotaGateSponsor.TargetNotAllowed.selector, policyId, address(vault), vault.restrictedAdminAction.selector
            )
        );
        sponsor.executeSponsored(policyId, user, address(vault), data1, 150_000, deadline, sig1);

        // 2. Unlisted contract
        address randomTarget = makeAddr("randomTarget");
        bytes memory data2 = abi.encodeWithSignature("foo()");
        bytes memory sig2 = _signExecute(sessionPk, policyId, user, randomTarget, data2, 150_000, nonce, deadline);

        vm.prank(relayer);
        vm.expectRevert(
            abi.encodeWithSelector(
                QuotaGateSponsor.TargetNotAllowed.selector, policyId, randomTarget, bytes4(data2)
            )
        );
        sponsor.executeSponsored(policyId, user, randomTarget, data2, 150_000, deadline, sig2);
    }

    function test_Revert_SessionExpired() public {
        uint64 expiry = _activateDefaultSession();
        vm.warp(expiry + 1);

        uint256 deadline = block.timestamp + 600;
        bytes memory data = abi.encodeCall(vault.claimActionBadge, (1));
        uint256 nonce = sponsor.nonces(policyId, user);
        bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, 150_000, nonce, deadline);

        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(QuotaGateSponsor.SessionExpired.selector, policyId, user, expiry));
        sponsor.executeSponsored(policyId, user, address(vault), data, 150_000, deadline, sig);
    }

    function test_Revert_PolicyPaused() public {
        _activateDefaultSession();
        vm.prank(dev);
        sponsor.setPolicyPaused(policyId, true);

        uint256 deadline = block.timestamp + 600;
        bytes memory data = abi.encodeCall(vault.claimActionBadge, (1));
        uint256 nonce = sponsor.nonces(policyId, user);
        bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, 150_000, nonce, deadline);

        vm.prank(relayer);
        vm.expectRevert(abi.encodeWithSelector(QuotaGateSponsor.PolicyPaused.selector, policyId));
        sponsor.executeSponsored(policyId, user, address(vault), data, 150_000, deadline, sig);
    }

    function test_Revert_GlobalCapExceeded() public {
        address[] memory targets = new address[](1);
        targets[0] = address(vault);
        bytes4[][] memory selectors = new bytes4[][](1);
        selectors[0] = new bytes4[](1);
        selectors[0][0] = vault.claimActionBadge.selector;

        vm.prank(dev);
        uint256 cappedPolicyId = sponsor.createPolicy(10, 1_000_000, 3600, 200_000, 1, targets, selectors);

        uint64 expiry = uint64(block.timestamp + 86400);
        uint256 deadline = block.timestamp + 600;
        bytes memory actSig = _signActivate(userPk, cappedPolicyId, user, sessionKey, expiry, 0, deadline);
        sponsor.activateSession(cappedPolicyId, user, sessionKey, expiry, deadline, actSig);

        bytes memory data = abi.encodeCall(vault.claimActionBadge, (1));
        bytes memory sig1 = _signExecute(sessionPk, cappedPolicyId, user, address(vault), data, 150_000, 1, deadline);
        sponsor.executeSponsored(cappedPolicyId, user, address(vault), data, 150_000, deadline, sig1);

        bytes memory sig2 = _signExecute(sessionPk, cappedPolicyId, user, address(vault), data, 150_000, 2, deadline);
        vm.expectRevert(abi.encodeWithSelector(QuotaGateSponsor.GlobalCapExceeded.selector, cappedPolicyId, 1, 1));
        sponsor.executeSponsored(cappedPolicyId, user, address(vault), data, 150_000, deadline, sig2);
    }

    function test_Revert_ReplayAttackReusedNonce() public {
        _activateDefaultSession();
        uint256 deadline = block.timestamp + 600;
        bytes memory data = abi.encodeCall(vault.claimActionBadge, (1));
        bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, 150_000, 1, deadline);

        vm.prank(relayer);
        sponsor.executeSponsored(policyId, user, address(vault), data, 150_000, deadline, sig);

        // Replay exact same signature & nonce -> signer recovered won't match sessionKey
        vm.prank(attacker);
        vm.expectRevert(QuotaGateSponsor.InvalidSignature.selector);
        sponsor.executeSponsored(policyId, user, address(vault), data, 150_000, deadline, sig);
    }

    function test_EpochRolloverResetsQuota() public {
        _activateDefaultSession();
        uint256 deadline = block.timestamp + 10_000;

        for (uint256 i = 0; i < MAX_TX_PER_EPOCH; i++) {
            bytes memory data = abi.encodeCall(vault.claimActionBadge, (i));
            uint256 nonce = sponsor.nonces(policyId, user);
            bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, 150_000, nonce, deadline);
            sponsor.executeSponsored(policyId, user, address(vault), data, 150_000, deadline, sig);
        }

        // Warp past epochDuration
        vm.warp(block.timestamp + EPOCH_DURATION);

        (,,, uint32 txUsed,, uint64 gasUsed,,,) = sponsor.getQuotaStatus(policyId, user);
        assertEq(txUsed, 0);
        assertEq(gasUsed, 0);

        // Next call succeeds cleanly
        bytes memory dataNext = abi.encodeCall(vault.claimActionBadge, (42));
        uint256 nonceNext = sponsor.nonces(policyId, user);
        bytes memory sigNext =
            _signExecute(sessionPk, policyId, user, address(vault), dataNext, 150_000, nonceNext, deadline);
        sponsor.executeSponsored(policyId, user, address(vault), dataNext, 150_000, deadline, sigNext);

        (,,, txUsed,, gasUsed,,,) = sponsor.getQuotaStatus(policyId, user);
        assertEq(txUsed, 1);
        assertEq(gasUsed, 150_000);
    }

    function testFuzz_GasLimitAccounting(uint64 requestedGas) public {
        requestedGas = uint64(bound(requestedGas, 100_000, MAX_GAS_PER_TX));
        _activateDefaultSession();

        uint256 deadline = block.timestamp + 600;
        bytes memory data = abi.encodeCall(vault.claimActionBadge, (7));
        uint256 nonce = sponsor.nonces(policyId, user);
        bytes memory sig = _signExecute(sessionPk, policyId, user, address(vault), data, requestedGas, nonce, deadline);

        sponsor.executeSponsored(policyId, user, address(vault), data, requestedGas, deadline, sig);

        (,,, uint32 txUsed,, uint64 gasUsed,,,) = sponsor.getQuotaStatus(policyId, user);
        assertEq(txUsed, 1);
        assertEq(gasUsed, requestedGas);
    }
}
