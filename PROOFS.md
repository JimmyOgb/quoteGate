# QuotaGate Live On-Chain Proofs (Pharos Atlantic Testnet)

- **Chain:** Pharos Atlantic Testnet (`688689`)
- **RPC:** `https://atlantic.dplabs-internal.com`
- **QuotaGateSponsor:** [`0x817319F5dA8C69718Bf754a1E10afE57D1259dcb`](https://atlantic.pharosscan.xyz/address/0x817319F5dA8C69718Bf754a1E10afE57D1259dcb)
- **RealFiReceiptVault:** [`0x97c065459793BEEf93236e1A08B78394F491D2D5`](https://atlantic.pharosscan.xyz/address/0x97c065459793BEEf93236e1A08B78394F491D2D5)
- **Default Policy ID:** `1` ([tx](https://atlantic.pharosscan.xyz/tx/0x41041902064db07b41e77c991461dfbca69fd29b3d3ac9b1b82a5093be81f437))
- **0-Gas Demo User:** `0xa17BF867ae49D80fA133D6C8A85fF31F65d6ea2c` (Balance: `0 PHRS`)
- **Ephemeral Session Key:** `0x0ADE885f384f382c78fa29439285c54F5a53D83e`

## Proof 1: One-Time Session Activation (1 EIP-712 Signature)
- **Tx Hash:** [`0xaff0642fffce930232301ee784a193e565a8892b151e67316d6773468a18f13d`](https://atlantic.pharosscan.xyz/tx/0xaff0642fffce930232301ee784a193e565a8892b151e67316d6773468a18f13d)

## Proof 2: 3 Consecutive Gasless Executions (0 Wallet Popups, 0 User Gas)
1. **Gasless x402 Signal Receipt #1** — [`0x22fb753afc9f65f80d1978d86dffa132d4d53b4360d5e4d497f383214e188691`](https://atlantic.pharosscan.xyz/tx/0x22fb753afc9f65f80d1978d86dffa132d4d53b4360d5e4d497f383214e188691) (requested gasLimit: `250000`)
2. **Gasless Action Badge Claim** — [`0x54d31329cda38cd56a29dbd30c80b0c6603bcfbeb97fea557aa6fae0e32f1852`](https://atlantic.pharosscan.xyz/tx/0x54d31329cda38cd56a29dbd30c80b0c6603bcfbeb97fea557aa6fae0e32f1852) (requested gasLimit: `200000`)
3. **Gasless x402 Signal Receipt #2** — [`0x2184946aa8e28bf0746dd0781d7b315ce8df72150214461ff04cb54c02311fd0`](https://atlantic.pharosscan.xyz/tx/0x2184946aa8e28bf0746dd0781d7b315ce8df72150214461ff04cb54c02311fd0) (requested gasLimit: `250000`)

- **On-Chain Quota After 3 Calls:** `3/3` txs, `700000/900000` gas
- **ERC-2771 Sender Preservation (`RealFiReceiptVault.actionScores[demoUser]`):** `10`

## Proof 3: On-Chain `TxQuotaExceeded` Revert (Call #4)
- **Error:** `TxQuotaExceeded(1, 0xa17BF867ae49D80fA133D6C8A85fF31F65d6ea2c, 3, 3)`
- **Raw Data:** `0x181c030f0000000000000000000000000000000000000000000000000000000000000001000000000000000000000000a17bf867ae49d80fa133d6c8a85ff31f65d6ea2c00000000000000000000000000000000000000000000000000000000000000030000000000000000000000000000000000000000000000000000000000000003`
- **On-Chain Reverted Tx:** [`0xfd6886bcbcba1d235feabedf3729891c443f2f5e68fa5d92e82121f30ab78913`](https://atlantic.pharosscan.xyz/tx/0xfd6886bcbcba1d235feabedf3729891c443f2f5e68fa5d92e82121f30ab78913) (status: `reverted`)

## Proof 4: On-Chain `TargetNotAllowed` Revert (`restrictedAdminAction()`)
- **Error:** `TargetNotAllowed(1, 0x97c065459793BEEf93236e1A08B78394F491D2D5, 0xb7c7329d)`
- **Raw Data:** `0xe496878b000000000000000000000000000000000000000000000000000000000000000100000000000000000000000097c065459793beef93236e1a08b78394f491d2d5b7c7329d00000000000000000000000000000000000000000000000000000000`
