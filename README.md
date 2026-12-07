# QuotaGate

**Activate once, run gasless afterwards.**  
A reusable, quota-protected gasless sponsorship policy engine and developer SDK built on **Pharos Atlantic Testnet** (`Chain ID: 688689`).

---

## Verified Live Contracts (Pharos Atlantic Testnet)

| Contract | Address | Explorer |
| --- | --- | --- |
| **QuotaGateSponsor** | `0x817319F5dA8C69718Bf754a1E10afE57D1259dcb` | [PharosScan](https://atlantic.pharosscan.xyz/address/0x817319F5dA8C69718Bf754a1E10afE57D1259dcb) |
| **RealFiReceiptVault** | `0x97c065459793BEEf93236e1A08B78394F491D2D5` | [PharosScan](https://atlantic.pharosscan.xyz/address/0x97c065459793BEEf93236e1A08B78394F491D2D5) |

- **RPC:** `https://atlantic.dplabs-internal.com`
- **Default Policy ID:** `1` (`maxTxPerEpoch = 3`, `maxGasPerEpoch = 900,000`, `maxGasPerTx = 350,000`, `epochDuration = 3600s`, `globalTxCap = 10,000`)
- **Blockscout Verification:** Both contracts verified (`Pass - Verified`).

---

## Live On-Chain Proofs (0-Gas Demo User: `0xa17BF867ae49D80fA133D6C8A85fF31F65d6ea2c`, Balance: `0 PHRS`)

| Proof | Action | Result / Explorer Link |
| --- | --- | --- |
| **Default Policy #1** | `createPolicy(...)` | [`0x410419...81f437`](https://atlantic.pharosscan.xyz/tx/0x41041902064db07b41e77c991461dfbca69fd29b3d3ac9b1b82a5093be81f437) |
| **Proof 1** | `activateSession` (1 EIP-712 sig) | [`0xaff064...18f13d`](https://atlantic.pharosscan.xyz/tx/0xaff0642fffce930232301ee784a193e565a8892b151e67316d6773468a18f13d) |
| **Proof 2.1** | Gasless `recordReceipt` (#1) | [`0x22fb75...188691`](https://atlantic.pharosscan.xyz/tx/0x22fb753afc9f65f80d1978d86dffa132d4d53b4360d5e4d497f383214e188691) |
| **Proof 2.2** | Gasless `claimActionBadge` (#2) | [`0x54d313...2f1852`](https://atlantic.pharosscan.xyz/tx/0x54d31329cda38cd56a29dbd30c80b0c6603bcfbeb97fea557aa6fae0e32f1852) |
| **Proof 2.3** | Gasless `recordReceipt` (#3) | [`0x218494...311fd0`](https://atlantic.pharosscan.xyz/tx/0x2184946aa8e28bf0746dd0781d7b315ce8df72150214461ff04cb54c02311fd0) |
| **Proof 3** | Call #4 → `TxQuotaExceeded(1, demoUser, 3, 3)` | [`0xfd6886...ab78913`](https://atlantic.pharosscan.xyz/tx/0xfd6886bcbcba1d235feabedf3729891c443f2f5e68fa5d92e82121f30ab78913) (`reverted`) |
| **Proof 4** | `restrictedAdminAction()` → `TargetNotAllowed` | Decoded selector `0xb7c7329d` blocked on-chain |

See [PROOFS.md](./PROOFS.md) and [web/src/lib/deployments.json](./web/src/lib/deployments.json) for full raw outputs.

---

## Architecture

```
0-Gas User / AI Agent
   │
   ├─(1) 1x EIP-712 ActivateSession sig ──► POST /api/relay/activate ──► QuotaGateSponsor.activateSession()
   │                                                                           (binds ephemeral sessionKey)
   └─(2) N gasless calls (0 popups) ──────► POST /api/relay/execute  ──► QuotaGateSponsor.executeSponsored()
         or GET /api/x402/signal            (+20% gasLimit buffer)            ├─ checks policy, session, selector
         (HTTP 402 -> PAYMENT-SIGNATURE)                                       ├─ deducts gasLimit & txCount
                                                                               └─ ERC-2771 call ──► Target Contract
                                                                                    (preserves _msgSender() == user)
```

### Engineered for Pharos's Gas Model
Pharos charges transaction fees upfront based on `gas_limit` at inclusion time, and EVM gas refunds do not reduce that charge.
- **On-chain accounting:** `QuotaGateSponsor` deducts user epoch gas budgets against the requested `gasLimit` (not `gasleft()` deltas) and enforces a hard `maxGasPerTx` ceiling.
- **Relayer buffering:** Every relayer broadcast adds a **+20% buffer** on `estimateContractGas()` before submission.

---

## Quickstart

### 1. Run Foundry Tests
```bash
cd contracts
forge test -vvv
```

### 2. Re-run Live On-Chain Proof Suite
```bash
node scripts/prove-live.mjs
```

### 3. Run the Developer Console & Live Relayer
```bash
cd web
npm run dev
```
Open `http://localhost:3000` for:
- `/` — Overview & Live Policy Builder
- `/playground` — 0-Gas Ephemeral Wallet, Activate Once, x402 Signal Receipt & Quota Meter
- `/proofs` — Pre-verified proof ledger & interactive live quota-attack buttons
