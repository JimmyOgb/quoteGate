// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Script, console2} from "forge-std/Script.sol";
import {QuotaGateSponsor} from "../src/QuotaGateSponsor.sol";
import {RealFiReceiptVault} from "../src/RealFiReceiptVault.sol";

contract DeployScript is Script {
    function run() external {
        uint256 deployerPk = vm.envUint("RELAYER_PRIVATE_KEY");
        vm.startBroadcast(deployerPk);

        QuotaGateSponsor sponsor = new QuotaGateSponsor();
        RealFiReceiptVault vault = new RealFiReceiptVault(address(sponsor));

        address[] memory targets = new address[](1);
        targets[0] = address(vault);

        bytes4[][] memory selectors = new bytes4[][](1);
        selectors[0] = new bytes4[](2);
        selectors[0][0] = vault.recordReceipt.selector;
        selectors[0][1] = vault.claimActionBadge.selector;

        uint256 policyId = sponsor.createPolicy(
            3,          // maxTxPerEpoch
            900_000,    // maxGasPerEpoch
            3600,       // epochDuration (1 hour)
            350_000,    // maxGasPerTx
            10_000,     // globalTxCap
            targets,
            selectors
        );

        vm.stopBroadcast();

        console2.log("QuotaGateSponsor:", address(sponsor));
        console2.log("RealFiReceiptVault:", address(vault));
        console2.log("DefaultPolicyId:", policyId);
    }
}
