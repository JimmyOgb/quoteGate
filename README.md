# QuotaGate

**Reusable on-chain gas sponsorship policy engine and SDK on Pharos Atlantic Testnet: activate once, run gasless afterwards, with Solidity-enforced quota and selector guards.**

| Resource | Link / Value |
| --- | --- |
| **Live Web App** | [`https://quotagate-nu.vercel.app`](https://quotagate-nu.vercel.app) ([`/`](https://quotagate-nu.vercel.app/) · [`/app`](https://quotagate-nu.vercel.app/app) · [`/proof`](https://quotagate-nu.vercel.app/proof)) |
| **Live API Health** | [`https://quotagate-nu.vercel.app/api/health`](https://quotagate-nu.vercel.app/api/health) |
| **GitHub Repository** | [`https://github.com/JimmyOgb/quoteGate`](https://github.com/JimmyOgb/quoteGate) |
| **Network** | Pharos Atlantic Testnet (`Chain ID: 688689` · RPC `https://atlantic.dplabs-internal.com`) |
| **QuotaGateSponsor** | [`0x817319F5dA8C69718Bf754a1E10afE57D1259dcb`](https://atlantic.pharosscan.xyz/address/0x817319F5dA8C69718Bf754a1E10afE57D1259dcb) *(Verified)* |
| **RealFiReceiptVault** | [`0x97c065459793BEEf93236e1A08B78394F491D2D5`](https://atlantic.pharosscan.xyz/address/0x97c065459793BEEf93236e1A08B78394F491D2D5) *(Verified)* |

---

## 1. Challenge Requirements Coverage Matrix

Mapped directly against the official **Build Gasless on Pharos: Developer Challenge** brief:

| Challenge Requirement | How QuotaGate Solves It | Live Proof / Code Link |
| --- | --- | --- |
| **"Activate once, run gasless after"** | User signs one EIP-712 `ActivateSession` message to bind an ephemeral session key (`activateSession`), then executes `N` gasless calls via `executeSponsored` with 0 wallet popups and 0 PHRS balance. | [`QuotaGateSponsor.sol`](contracts/src/QuotaGateSponsor.sol) · [Activation Tx `0xaff064...18f13d`](https://atlantic.pharosscan.xyz/tx/0xaff0642fffce930232301ee784a193e565a8892b151e67316d6773468a18f13d) |
| **Target & Selector Allowlists** | Policies enforce `allowedTargets[policyId][target]` and `allowedSelectors[policyId][target][selector]`, reverting unauthorized calls with `TargetNotAllowed`. | [`QuotaGateSponsor.sol`](contracts/src/QuotaGateSponsor.sol) · [`web/src/lib/deployments.json`](web/src/lib/deployments.json) |
| **Per-Call Gas Caps & Rate Limits** | Enforces `maxGasPerTx` (`GasLimitTooHigh`), `maxTxPerEpoch` (`TxQuotaExceeded`), `maxGasPerEpoch` (`GasQuotaExceeded`), and `globalTxCap` (`GlobalCapExceeded`) in Solidity. | [`QuotaGateSponsor.sol`](contracts/src/QuotaGateSponsor.sol) · [Breach Revert `0xfd6886...ab78913`](https://atlantic.pharosscan.xyz/tx/0xfd6886bcbcba1d235feabedf3729891c443f2f5e68fa5d92e82121f30ab78913) |
| **Original Sender Preservation** | Appends the 20-byte user address via ERC-2771 trailing calldata so target contracts attribute state (`actionScores`, `receipts`) to `_msgSender()` (`user`), not the relayer. | [`RealFiReceiptVault.sol`](contracts/src/RealFiReceiptVault.sol) · [Exec Tx `0x54d313...2f1852`](https://atlantic.pharosscan.xyz/tx/0x54d31329cda38cd56a29dbd30c80b0c6603bcfbeb97fea557aa6fae0e32f1852) |
| **Preflight Guard & Diagnostics (SDK / API)** | Relayer pre-simulates calls, adds a `+20%` gas buffer on `estimateContractGas`, decodes Solidity custom errors (`decodeSponsorError`), and supports `bypassPreflight: true` for on-chain revert verification. | [`web/src/lib/contracts.ts`](web/src/lib/contracts.ts) · [`web/src/app/api/relay/execute/route.ts`](web/src/app/api/relay/execute/route.ts) · [`packages/sdk/src/index.ts`](packages/sdk/src/index.ts) |
| **Minimal Gasless App & Agent Loop** | Zero-wallet `/app` workspace with preloaded 0-PHRS ephemeral session, x402 `402 → 200` settlement loop, live Quota Meter, and adversarial breach buttons. | [`https://quotagate-nu.vercel.app/app`](https://quotagate-nu.vercel.app/app) · [`web/src/app/api/x402/signal/route.ts`](web/src/app/api/x402/signal/route.ts) |
| **Boundary Verification & Reproducibility** | Automated Foundry suite (`12/12` passing, 256 fuzz runs), live RPC proof script, and wallet-free `/proof` verifier checking live transaction receipts. | [`contracts/test/QuotaGate.t.sol`](contracts/test/QuotaGate.t.sol) · [`scripts/prove-live.mjs`](scripts/prove-live.mjs) · [`https://quotagate-nu.vercel.app/proof`](https://quotagate-nu.vercel.app/proof) |
| **Zero-Secret Hygiene** | `.env` and key files blocked by `.gitignore` and `.vercelignore`; `/api/health` exposes only public RPC/relayer status and balance. | [`.gitignore`](.gitignore) · [`.vercelignore`](.vercelignore) · [`.env.example`](.env.example) |

---

## 2. 30-Second Judge Verification Guide (Zero Wallet Needed)

Open [`https://quotagate-nu.vercel.app`](https://quotagate-nu.vercel.app) in any browser—no wallet extension or testnet faucet tokens required:

1. **Overview ([`/`](https://quotagate-nu.vercel.app/)):**
   - Inspect the **Live Chain Readout** card pulling real-time `QuotaGateSponsor` & `RealFiReceiptVault` state (`Total Sponsored`, `Vault Receipts`, `Relayer` balance, and `Policy #1 Guardrails` limits) directly from Pharos Atlantic Testnet.
   - Review the **Off-Chain vs On-Chain** comparison strip and the **`01 → 04` Mechanism Walkthrough** cards with clickable PharosScan links.
2. **Live Workspace ([`/app`](https://quotagate-nu.vercel.app/app)):**
   - The page auto-initializes a **0-Gas Ephemeral Session** (`0 PHRS` balance). *(Optional: click `Connect External Wallet` or switch to `Policy Builder & SDK` to deploy your own policy.)*
   - Click **`1. Activate Once (0-Gas User)`** → signs 1 EIP-712 message and broadcasts via `/api/relay/activate`.
   - Click **`2. Record x402 Signal Receipt`** → triggers an HTTP `402 Payment Required` challenge on `/api/x402/signal`, signs with the ephemeral session key (0 popups), and settles on-chain (`200 OK`).
   - Click **`3. Claim Action Badge (Gasless)`** → increments `Vault Score` (+10) and updates the live **On-Chain Quota Meter** (`txUsed / 3`, `gasUsed / 900,000`).
   - Click the two adversarial **"Try to Break It"** buttons:
     - **`Trigger Quota Breach`** → fills any remaining calls and fires call #4 with `bypassPreflight: true`, capturing the decoded on-chain `TxQuotaExceeded` revert.
     - **`Call Restricted Function`** → calls `restrictedAdminAction()` (`0xb7c7329d`) with `bypassPreflight: true`, capturing the decoded on-chain `TargetNotAllowed` revert.
3. **Proof Verifier ([`/proof`](https://quotagate-nu.vercel.app/proof)):**
   - Wallet-free, read-only verifier that queries live Atlantic Testnet RPC (`getTransactionReceipt`, `getQuotaStatus`, `actionScores`, and `/api/health`) and marks each proof `verified`, `live`, or `reverted-as-expected`.

---

## 3. Verified On-Chain Proof Ledger (Atlantic Testnet)

All proofs below are recorded in [`web/src/lib/deployments.json`](web/src/lib/deployments.json) and [`PROOFS.md`](PROOFS.md) for 0-wei demo user `0xa17BF867ae49D80fA133D6C8A85fF31F65d6ea2c` (`0 PHRS` balance) under Policy `#1`:

| Step | Action / Guardrail | Outcome | PharosScan Explorer Link |
| --- | --- | --- | --- |
| **Deploy** | `QuotaGateSponsor` deployment | Verified on Blockscout | [`0xd5be4d...7ff6d9`](https://atlantic.pharosscan.xyz/tx/0xd5be4df49087ba78ad4261c3ee8ac7a9233ba83d5258d3551dc7a1fade7ff6d9) |
| **Deploy** | `RealFiReceiptVault` deployment | Verified on Blockscout | [`0x588727...a29673`](https://atlantic.pharosscan.xyz/tx/0x5887278c6e167b05b4b70f39616d9a6d8047a2756a19d13374466c0059a29673) |
| **Policy #1** | `createPolicy(3 tx/hr, 900k gas/hr, 350k/tx)` | Policy `#1` created | [`0x410419...81f437`](https://atlantic.pharosscan.xyz/tx/0x41041902064db07b41e77c991461dfbca69fd29b3d3ac9b1b82a5093be81f437) |
| **Activate** | `activateSession` (1 EIP-712 sig, 0 user gas) | Session bound on-chain | [`0xaff064...18f13d`](https://atlantic.pharosscan.xyz/tx/0xaff0642fffce930232301ee784a193e565a8892b151e67316d6773468a18f13d) |
| **Exec 1/3** | Gasless x402 Signal Receipt #1 (`250,000` gasLimit) | `success` (`1/3` tx) | [`0x22fb75...188691`](https://atlantic.pharosscan.xyz/tx/0x22fb753afc9f65f80d1978d86dffa132d4d53b4360d5e4d497f383214e188691) |
| **Exec 2/3** | Gasless Action Badge Claim (`200,000` gasLimit) | `success` (`2/3` tx, Score `10`) | [`0x54d313...2f1852`](https://atlantic.pharosscan.xyz/tx/0x54d31329cda38cd56a29dbd30c80b0c6603bcfbeb97fea557aa6fae0e32f1852) |
| **Exec 3/3** | Gasless x402 Signal Receipt #2 (`250,000` gasLimit) | `success` (`3/3` tx, `700k/900k` gas) | [`0x218494...311fd0`](https://atlantic.pharosscan.xyz/tx/0x2184946aa8e28bf0746dd0781d7b315ce8df72150214461ff04cb54c02311fd0) |
| **Breach #4** | Call #4 past 3-tx cap (`TxQuotaExceeded`) | `reverted` on-chain | [`0xfd6886...ab78913`](https://atlantic.pharosscan.xyz/tx/0xfd6886bcbcba1d235feabedf3729891c443f2f5e68fa5d92e82121f30ab78913) |
| **Selector** | `restrictedAdminAction()` (`0xb7c7329d`) | `TargetNotAllowed` blocked | Decoded ABI proof in [`PROOFS.md`](PROOFS.md) |

**Foundry Verification:** `forge test -vvv` in `contracts/` passes **12 / 12 tests** (including `testFuzz_GasLimitAccounting` with 256 fuzz runs, replay protection, epoch rollover, `TxQuotaExceeded`, `GasQuotaExceeded`, `GasLimitTooHigh`, `TargetNotAllowed`, `SessionExpired`, `PolicyPaused`, and `GlobalCapExceeded`).

---

## 4. Architecture & Pharos-Specific Engineering

### Execution Flow
1. **One-Time Activation:** A 0-PHRS user (or AI agent) signs one EIP-712 `ActivateSession(policyId, user, sessionKey, expiry, nonce, deadline)` message. The relayer submits `QuotaGateSponsor.activateSession(...)` to bind the ephemeral `sessionKey` on-chain.
2. **Gasless Execution:** Subsequent calls are signed locally by the `sessionKey` (`ExecuteSponsored(policyId, user, target, dataHash, gasLimit, nonce, deadline)`) and submitted to `/api/relay/execute` or `/api/x402/signal` with zero wallet popups.
3. **Solidity Guardrails (Checks-Effects-Interactions):** Before forwarding any call, `QuotaGateSponsor.executeSponsored` verifies the policy is unpaused, session is active and unexpired, `target` and 4-byte `selector` are allowlisted, `gasLimit <= maxGasPerTx`, and user epoch `txCount` / `gasUsed` + `globalTxCap` are within bounds—updating state before calling the target.

### Key Engineering Decisions
- **Original Sender Preservation (ERC-2771):** `QuotaGateSponsor` appends the 20-byte `user` address to the target calldata (`abi.encodePacked(data, user)`). Target contracts such as [`RealFiReceiptVault`](contracts/src/RealFiReceiptVault.sol) read `_msgSender()` so on-chain receipts and scores belong to the 0-gas user, not the relayer.
- **Pharos `gas_limit` Fee Model:** Because Pharos charges transaction fees upfront based on `gas_limit` at inclusion time (and EVM `gasleft()` refunds do not reduce the charge), `QuotaGateSponsor` accounts user epoch gas budgets against the requested `gasLimit` parameter and enforces `maxGasPerTx`. Relayer routes (`/api/relay/activate`, `/api/relay/execute`, `/api/x402/signal`) apply a **+20% safety buffer** on `estimateContractGas()`.
- **HTTP `402` x402 Gasless Settlement:** Calling `GET /api/x402/signal` without a payment header returns `402 Payment Required` with a base64 `PAYMENT-REQUIRED` challenge. Retrying with a `PAYMENT-SIGNATURE` header containing the session-signed `ExecuteSponsored` payload settles a `recordReceipt(...)` transaction on-chain and returns `200 OK` with a `PAYMENT-RESPONSE` receipt header.

---

## 5. Integrate QuotaGate in Your Own Pharos dApp

### A. Link Your Target Contract (Solidity)
Trust `QuotaGateSponsor` (`0x817319F5dA8C69718Bf754a1E10afE57D1259dcb`) and extract the 20-byte trailing sender via `_msgSender()`:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract MyPharosApp {
    address public constant QUOTAGATE_SPONSOR = 0x817319F5dA8C69718Bf754a1E10afE57D1259dcb;

    function _msgSender() internal view returns (address sender) {
        if (msg.sender == QUOTAGATE_SPONSOR && msg.data.length >= 20) {
            assembly {
                sender := shr(96, calldataload(sub(calldatasize(), 20)))
            }
        } else {
            sender = msg.sender;
        }
    }

    function doGaslessAction() external {
        address user = _msgSender();
        // Attribute state to `user` even when sponsored by QuotaGate
    }
}
```

### B. Register Your Sponsorship Policy
Deploy a policy using the **Policy Builder & SDK** tab on [`/app`](https://quotagate-nu.vercel.app/app) or via `cast`:

```bash
cast send 0x817319F5dA8C69718Bf754a1E10afE57D1259dcb \
  "createPolicy(uint32,uint64,uint64,uint64,uint256,address[],bytes4[][])" \
  5 1500000 3600 350000 50000 \
  "[0xYourTargetContract]" "[[0xYourSelector]]" \
  --rpc-url https://atlantic.dplabs-internal.com \
  --private-key $PRIVATE_KEY
```

### C. Integrate `@quotagate/sdk` (TypeScript)
Build the workspace SDK (`npm --workspace packages/sdk run build`) and use `QuotaGateClient` from [`packages/sdk/src/index.ts`](packages/sdk/src/index.ts):

```ts
import { QuotaGateClient } from "@quotagate/sdk";
import { encodeFunctionData } from "viem";

const client = new QuotaGateClient({
  sponsorAddress: "0x817319F5dA8C69718Bf754a1E10afE57D1259dcb",
  relayerBaseUrl: "https://quotagate-nu.vercel.app",
});

// 1. One-time activation (1 EIP-712 sig, 0 user gas)
await client.activateOnce({
  walletClient,
  policyId: 1n,
  durationSeconds: 86400,
});

// 2. Run gasless afterwards (0 wallet popups)
const { txHash, quota } = await client.executeGasless({
  policyId: 1n,
  target: "0x97c065459793BEEf93236e1A08B78394F491D2D5",
  data: encodedCalldata,
  gasLimit: 250_000n,
});

// 3. Query live on-chain quota status
const status = await client.getQuotaStatus(1n, userAddress);
```

### D. Connect Pharos AI Agents (`SKILL.md`)
Drop [`packages/sdk/SKILL.md`](packages/sdk/SKILL.md) into your AI agent skill directory so autonomous agents automatically follow Pharos's `gas_limit` + `+20%` buffer rules, activate once per session, and stay bounded by on-chain `TxQuotaExceeded` and `TargetNotAllowed` guards.

### E. Live Relayer & x402 API Reference

Base URL: `https://quotagate-nu.vercel.app`

| Endpoint | Method | Purpose |
| --- | --- | --- |
| `/api/health` | `GET` | Live Atlantic RPC block number, chain ID, and relayer balance |
| `/api/relay/activate` | `POST` | Broadcasts `QuotaGateSponsor.activateSession(...)` with `+20%` gas buffer |
| `/api/relay/execute` | `POST` | Broadcasts `executeSponsored(...)` (supports `bypassPreflight: true` for revert proofs) |
| `/api/x402/signal` | `GET` | Returns HTTP `402` challenge (`PAYMENT-REQUIRED`), or settles on-chain with `PAYMENT-SIGNATURE` → `200` |

```bash
# Check live RPC & relayer status
curl -s https://quotagate-nu.vercel.app/api/health

# Trigger HTTP 402 x402 challenge
curl -i https://quotagate-nu.vercel.app/api/x402/signal
```

---

## 6. Run Locally, Test & Reproduce Live Proofs

### Prerequisites
- **Foundry** (`forge`, `cast`)
- **Node.js** `>= 20` & `npm`

### Commands

```bash
# 1. Install workspace dependencies
npm install

# 2. Run Foundry unit & fuzz tests (12/12)
cd contracts && forge test -vvv

# 3. Build @quotagate/sdk
npm --workspace packages/sdk run build

# 4. Reproduce live 0-gas proofs on Pharos Atlantic Testnet
# (Requires RELAYER_PRIVATE_KEY in .env funded with Atlantic PHRS)
node scripts/prove-live.mjs

# 5. Run the Next.js web app & relayer locally
cd web && npm run dev
```

### Environment Variables (`.env.example`)

| Variable | Description |
| --- | --- |
| `RELAYER_PRIVATE_KEY` | Funded Pharos Atlantic Testnet key used by `/api/relay/*` and `/api/x402/signal` (never commit) |
| `PRIVATE_KEY` | Deployer key for Foundry scripts / fallback relayer key (never commit) |
| `DEMO_USER_PRIVATE_KEY` | Optional key for `scripts/prove-live.mjs` (0-PHRS demo user) |
| `PHAROS_RPC_URL` | `https://atlantic.dplabs-internal.com` |
| `NEXT_PUBLIC_PHAROS_RPC_URL` | `https://atlantic.dplabs-internal.com` |
| `NEXT_PUBLIC_PHAROS_CHAIN_ID` | `688689` |
| `NEXT_PUBLIC_EXPLORER_URL` | `https://atlantic.pharosscan.xyz` |

---

## 7. Repository Structure & Security Notes

```text
QuoteGate/
├── contracts/
│   ├── src/
│   │   ├── QuotaGateSponsor.sol      # Core EIP-712 policy & quota engine
│   │   └── RealFiReceiptVault.sol    # ERC-2771 target contract + restrictedAdminAction()
│   └── test/QuotaGate.t.sol          # 12 Foundry unit & fuzz tests
├── packages/sdk/
│   ├── src/index.ts                  # @quotagate/sdk (QuotaGateClient)
│   └── SKILL.md                      # AI agent integration skill
├── scripts/
│   └── prove-live.mjs                # End-to-end live Atlantic proof script
├── web/
│   └── src/app/
│       ├── page.tsx                  # / (Overview & live chain readout)
│       ├── app/page.tsx              # /app (0-gas workspace + Policy Builder & SDK)
│       ├── proof/page.tsx            # /proof (Wallet-free live receipt verifier)
│       └── api/                      # /api/health, /api/relay/*, /api/x402/signal
├── PROOFS.md                         # Raw on-chain proof hashes & error payloads
└── .env.example                      # Environment template (secrets excluded via .gitignore)
```

### Security Highlights
- **Checks-Effects-Interactions:** `QuotaGateSponsor.executeSponsored` uses OpenZeppelin `ReentrancyGuard` and updates `nonces`, `usage`, and `totalSponsoredTxs` before executing the external target call.
- **Replay & Signature Protection:** EIP-712 domain separation (`QuotaGateSponsor` v1, chain `688689`), per-policy/user nonces, and `deadline` expiry checks on both activation and execution.
- **Hard Guardrails:** Per-tx `maxGasPerTx` ceiling, per-epoch tx/gas limits, `globalTxCap`, and owner-controlled `pausePolicy` circuit breaker.
- **Secret Hygiene:** `.env` and `.env.*` are excluded in [`.gitignore`](.gitignore) and [`.vercelignore`](.vercelignore); no private keys are committed or exposed in API responses.
