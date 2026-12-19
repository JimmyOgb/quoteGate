# QuotaGate — Pharos `0x53` Preflight Guard, Receipt Forensics & Pool Monitor

**Pre-execution revert guard, 3-layer fee-attribution forensics, and `SponsorRegistry` water-level monitoring for Pharos type `0x53` sponsored transactions.**

| Field | Value |
| :--- | :--- |
| **Track** | Track 2 — Preflight Guard / Monitor (`@quotagate/guard` SDK, `quotagate` CLI & Live Web Console) |
| **Live Web Console** | [https://quotagate-nu.vercel.app](https://quotagate-nu.vercel.app) (`/app`, `/proof`) |
| **Network** | Pharos Atlantic Testnet (`v0.19.0`, Chain ID `688689`, RPC `https://atlantic.dplabs-internal.com`) |
| **Verified Control Tx (`ChallengeSponsor`)** | [`0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241`](https://atlantic.pharosscan.xyz/tx/0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241) (Block `34904259`) |
| **Submission Proof & Evidence** | [SUBMISSION_PROOF.md](./SUBMISSION_PROOF.md) · [evidence/boundary-verification.json](./evidence/boundary-verification.json) |

---

## 1. Why We Built QuotaGate

On Pharos Atlantic (`v0.19.0`), sponsored transactions (type `0x53`) invoke `ISponsor.willPay(PaymentContext)` **before** executing the target contract call:

1. **Target Reverts Still Burn Quota & Payer Gas:** If `willPay` approves and writes quota state, and the target call later reverts (e.g., `ReferenceApp.run(0)` → `ZeroInput()`), `willPay` state mutations persist. The sender's sponsor budget is debited and the sponsor still pays gas for a failed tx.
2. **Upfront `gasLimit * maxFeePerGas` Locking:** Quota sponsors like `ChallengeSponsor` reserve `gasLimit * maxFeePerGas` upfront inside `willPay`. Over-padded `gasLimit` silently drains sender quota even when actual `gasUsed` is small.
3. **Opaque Failed-Tx Fee Attribution:** When `willPay` declines, the `0x53` transaction is not dropped — it lands on-chain with `status = 0x0`, increments the sender's nonce, and charges the **sender** for gas instead of the sponsor. Standard explorers only show `status: 0x0` without distinguishing `SPONSOR_DECLINED_SENDER_PAID` from `APPROVED_TARGET_REVERT_QUOTA_BURNED`.

**`@quotagate/guard`** eliminates blind `0x53` quota burn before signing and attributes every landed `0x53` receipt across 3 independent on-chain layers.

---

## 2. How It Works

### 4-Stage `preflight0x53` Guard
1. **Stage 1 — `SponsorRegistry` Pool Health:** Reads `lockedBalanceOf`, `maxGasPriceOf`, and `withdrawalOf` on `0x6971878d08a820dcd2ac83a879752788ade4f6c5` to verify the sponsor is funded, within gas price cap, and not exiting.
2. **Stage 2 — Target Revert Simulation (`eth_call`):** Simulates the target call before signing. Blocks application reverts (e.g., `TARGET_REVERT_WILL_BURN_QUOTA: ZeroInput()`) so `willPay` never burns quota on a doomed call.
3. **Stage 3 — Pharos Upfront `gasLimit` Sizing & Budget Check:** Computes `ceil(eth_estimateGas * 1.20)`, flags bloated gas limits (`GAS_LIMIT_BLOAT`), and checks `ChallengeSponsor.remainingBudgetWei` (`INSUFFICIENT_SENDER_BUDGET`).
4. **Stage 4 — Sponsor Policy Preview:** Calls `ChallengeSponsor.checkPayment` / `ISponsor.willPay` via `eth_call` to confirm approval before RLP signing.

### 3-Layer `inspect0x53Receipt` Forensics
Reconciles (1) receipt `type` (`0x53`) & `status`, (2) pre/post block sender PROS balance deltas, and (3) sponsor logs (`QuotaReserved` / `QuotaSponsored` / `TargetedSponsored`) into four deterministic classifications:
- `APPROVED_SUCCESS`
- `APPROVED_TARGET_REVERT_QUOTA_BURNED`
- `SPONSOR_DECLINED_SENDER_PAID`
- `REJECTED_BEFORE_INCLUSION`

### `monitorSponsorPool` / `monitorAllKnownSponsors`
Queries live `SponsorRegistry` locked PROS, `maxGasPrice`, and pending withdrawal exits for `ChallengeSponsor`, `TargetedSponsor`, and `FaucetSponsor`.

### Architecture

```mermaid
flowchart LR
  Caller["dApp / CLI / Web Console"] --> Guard["4-Stage preflight0x53 (packages/guard)"]
  Guard -->|"Stage 1 & 3"| Registry["SponsorRegistry & ChallengeSponsor (eth_call)"]
  Guard -->|"Stage 2"| Target["Target Contract e.g. ReferenceApp (eth_call)"]
  Guard -->|"ALLOW"| Signer["0x53 RLP Signer (sign0x53Transaction)"]
  Signer -->|"eth_sendRawTransaction"| Pharos["Pharos Atlantic v0.19.0 (Chain 688689)"]
  Pharos -->|"Receipt + Logs + Balance Delta"| Forensics["3-Layer inspect0x53Receipt"]
```

### SDK (TypeScript) & CLI Snippets

```ts
import {
  ATLANTIC_CONTRACTS,
  preflight0x53,
  inspect0x53Receipt,
  monitorAllKnownSponsors,
} from '@quotagate/guard';
import { encodeFunctionData } from 'viem';
import { REFERENCE_APP_ABI } from '@quotagate/guard';

const preflight = await preflight0x53({
  sender: '0x927674743b28ABa55cE842e9d8161BBdd125bA07',
  to: ATLANTIC_CONTRACTS.referenceApp,
  payer: ATLANTIC_CONTRACTS.challengeSponsor,
  data: encodeFunctionData({ abi: REFERENCE_APP_ABI, functionName: 'run', args: [1n] }),
});

const forensics = await inspect0x53Receipt(
  '0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241'
);
const pools = await monitorAllKnownSponsors();
```

```bash
# CLI usage (after `npm run build --workspace=@quotagate/guard`)
node packages/guard/dist/cli.js monitor all
node packages/guard/dist/cli.js preflight --sender 0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420 --payer 0xfa219F1493D5ee63cEbC266327E40F0A299D431B --run 0
node packages/guard/dist/cli.js inspect 0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241
```

---

## 3. Confirmed `ChallengeSponsor` Proof Table & Fee-Attribution Summary

All live proofs below were executed against **`ChallengeSponsor`** (`0xfa219F1493D5ee63cEbC266327E40F0A299D431B`) and **`ReferenceApp`** (`0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983`) on Pharos Atlantic Testnet (`688689`) between blocks `34904183` and `34904264`:

| Boundary | Account | Explorer Link & Block | Status / Log | Sender Native Delta | `ChallengeSponsor` Budget Delta | 3-Layer Classification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Boundary 1: Unauthorized / Zero-Budget Probe** | **C** | [`0xa5b60c94...460570`](https://atlantic.pharosscan.xyz/tx/0xa5b60c946fe4b32eda556d0e9e66a36a4900421235287a247e46d785a9460570) (`34904198`) | `0x0` · `QuotaReserved=false` | `-0.000028612 PROS` (Sender paid) | `0 PROS` (A & B untouched) | `SPONSOR_DECLINED_SENDER_PAID` |
| **Boundary 1b: Bloated `gasLimit` (`900,000`)** | **A** | Blocked off-chain at Stage 3 | Recommended `53,477` (cap `300,000`) | `0 PROS` | `0 PROS` (`0.009 PROS` reserve saved) | `BLOCK (GAS_LIMIT_BLOAT)` |
| **Boundary 2: Revert Burn (`run(0)`)** | **A** | [`0x1d520616...8b6d4b`](https://atlantic.pharosscan.xyz/tx/0x1d52061616571da6debc5e40dbef752b3317ac6bd475edcc626562f4d68b6d4b) (`34904238`) | `0x0` · `QuotaReserved=true` | `0 PROS` (Sponsor paid `0.000034233`) | `-0.0011 PROS` (`110,000 * 10 gwei` burned) | `APPROVED_TARGET_REVERT_QUOTA_BURNED` |
| **Mandatory Control Tx (`run(1)`)** | **B** | [`0x58fba7b1...0b1241`](https://atlantic.pharosscan.xyz/tx/0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241) (`34904259`) | `0x1` · `QuotaReserved=true` | `0 PROS` (Sponsor paid `0.000034266`) | `-0.00053477 PROS` (`53,477 * 10 gwei` reserved) | `APPROVED_SUCCESS` |

**`ChallengeSponsor.remainingBudgetWei` snapshots:** Initial @ Block `34904183` → A `20000000000000000`, B `10000000000000000`, C `0`. Final @ Block `34904264` → A `18900000000000000`, B `9465230000000000`, C `0`. Full table in [SUBMISSION_PROOF.md](./SUBMISSION_PROOF.md).

> [!IMPORTANT]
> **Expected Atlantic `v0.19.0` protocol behavior, not contract vulnerabilities.** Account A's reverted `run(0)` still burning quota, and Account C's declined `0x53` tx landing with `status = 0x0` and charging the sender gas, are both expected Pharos Atlantic `v0.19.0` sponsored-tx behavior. They are not bugs in `ChallengeSponsor`, `SponsorRegistry`, or `ReferenceApp`. QuotaGate makes them visible (forensics) and avoidable (preflight).

### What `@quotagate/guard` Adds Beyond the Starter Kit
- **Reusable 4-stage preflight SDK** (`preflight0x53`) that runs before signing.
- **Machine-readable reason codes** (`TARGET_REVERT_WILL_BURN_QUOTA`, `GAS_LIMIT_BLOAT`, `INSUFFICIENT_SENDER_BUDGET`, `SPONSOR_POLICY_DECLINED`, …) and 3-layer receipt classifications.
- **`SponsorRegistry` pool monitor** (`monitorSponsorPool` / `monitorAllKnownSponsors`).
- **Wallet-free live web console** (`/app`, `/proof`) plus the `quotagate` CLI and a canonical `0x53` RLP signer.

---

## 4. 60-Second Judge Quick-Check & Reproduction Commands

### No-Wallet Web Console Check
1. Open [https://quotagate-nu.vercel.app/proof](https://quotagate-nu.vercel.app/proof) and click **Verify Live on Atlantic RPC** on any `ChallengeSponsor` proof card.
2. Open [https://quotagate-nu.vercel.app/app](https://quotagate-nu.vercel.app/app) and run the one-click **Account A `run(0)` → BLOCK (`TARGET_REVERT_WILL_BURN_QUOTA`)** and **Account B `run(1)` → ALLOW** scenarios.

### Local Reproduction Commands (Zero Config Required)

```bash
# 1. Install dependencies & build @quotagate/guard
npm install
npm run build --workspace=@quotagate/guard

# 2. Run deterministic unit tests (0 network dependencies)
npm test --workspace=@quotagate/guard

# 3. Inspect the live Account B ChallengeSponsor control tx via CLI
node packages/guard/dist/cli.js inspect 0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241

# 4. Reproduce full A / B / C boundary verification (requires git-ignored cohort_109.env)
node scripts/verify-boundaries.mjs
```

---

## 5. Monorepo Layout

- `packages/guard/` — `@quotagate/guard` TypeScript SDK, `quotagate` CLI, canonical `0x53` RLP signer (`sign0x53Transaction`), and deterministic unit tests
- `web/` — Next.js 15 live web console (`/`, `/app`, `/proof`) and `/api/guard/*` RPC diagnostic endpoints
- `scripts/verify-boundaries.mjs` — Reproducible A/B/C boundary & fee-attribution verifier
- `evidence/boundary-verification.json` — Clean JSON evidence snapshot (zero secrets)
- `SUBMISSION_PROOF.md` — Complete initial/final snapshots, explorer links, and 3-layer fee-attribution table
