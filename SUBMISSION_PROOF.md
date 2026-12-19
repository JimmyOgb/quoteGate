# QuotaGate — Track 2 Submission Proof (Pharos Atlantic Testnet `v0.19.0`)

**Track:** Track 2 — Preflight Guard, 3-Layer Receipt Forensics & `SponsorRegistry` Pool Monitor (`@quotagate/guard` SDK, `quotagate` CLI & Live Web Console)  
**Network:** Pharos Atlantic Testnet (`v0.19.0`, Chain ID `688689`, RPC `https://atlantic.dplabs-internal.com`)  
**Evidence JSON (zero secrets):** [evidence/boundary-verification.json](./evidence/boundary-verification.json)

---

## 1. Initial & Final Account / `ChallengeSponsor` Quota Snapshots

- **Initial Snapshot Block:** `34904183`
- **Final Snapshot Block:** `34904264`
- **Contracts Verified:**
  - `SponsorRegistry`: `0x6971878d08a820dcd2ac83a879752788ade4f6c5`
  - `ChallengeSponsor`: `0xfa219F1493D5ee63cEbC266327E40F0A299D431B` (`20 gwei` cap)
  - `TargetedSponsor`: `0x78e4F60a08118F57b63f063bAC296cC38a4adA66` (`20 gwei` cap)
  - `FaucetSponsor`: `0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356` (`20 gwei` cap)
  - `ReferenceApp`: `0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983`

| Account | Address | Initial Native PROS (Block `34904183`) | Final Native PROS (Block `34904264`) | Native Delta | Initial `ChallengeSponsor.remainingBudgetWei` (Block `34904183`) | Final `ChallengeSponsor.remainingBudgetWei` (Block `34904264`) | `ChallengeSponsor` Delta |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Account A** | `0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420` | `0.019979` | `0.019979` | `0 PROS` | `20000000000000000` wei (`0.02 PROS`, `granted=true`) | `18900000000000000` wei (`0.0189 PROS`) | `-0.0011 PROS` |
| **Account B** | `0x927674743b28ABa55cE842e9d8161BBdd125bA07` | `0.019979` | `0.019979` | `0 PROS` | `10000000000000000` wei (`0.01 PROS`, `granted=true`) | `9465230000000000` wei (`0.00946523 PROS`) | `-0.00053477 PROS` |
| **Account C** | `0x0213AF6B94Edc83c6f6d4d7828BdB9dd248fee64` | `0.019950388` | `0.019921776` | `-0.000028612 PROS` | `0` wei (`granted=false`) | `0` wei | `0 PROS` |

---

## 2. Reproducible Commands

```bash
# 1. Install, build & run deterministic unit tests for @quotagate/guard
npm install
npm run build --workspace=@quotagate/guard
npm test --workspace=@quotagate/guard

# 2. Monitor live SponsorRegistry pools
node packages/guard/dist/cli.js monitor all

# 3. Run 4-Stage Preflight Guard on ChallengeSponsor (ReferenceApp.run(0) vs run(1))
node packages/guard/dist/cli.js preflight --sender 0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420 --payer 0xfa219F1493D5ee63cEbC266327E40F0A299D431B --run 0
node packages/guard/dist/cli.js preflight --sender 0x927674743b28ABa55cE842e9d8161BBdd125bA07 --payer 0xfa219F1493D5ee63cEbC266327E40F0A299D431B --run 1

# 4. Inspect Account B Control Tx with 3-Layer Forensics
node packages/guard/dist/cli.js inspect 0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241

# 5. Reproduce full A / B / C boundary verification (requires cohort_109.env, git-ignored)
node scripts/verify-boundaries.mjs
```

---

## 3. Confirmed On-Chain `ChallengeSponsor` Boundary Proofs & 3-Layer Fee-Attribution Table

| Boundary / Test | Account | Payer | Tx Hash & Explorer | Type | Status | `QuotaReserved` Log | `gasUsed * effGasPrice` | Sender Native Delta | `ChallengeSponsor` Budget Delta | 3-Layer Classification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Boundary 1: Unauthorized / Zero-Budget Probe** | **C** | `ChallengeSponsor` | [`0xa5b60c94...460570`](https://atlantic.pharosscan.xyz/tx/0xa5b60c946fe4b32eda556d0e9e66a36a4900421235287a247e46d785a9460570) (Block `34904198`) | `0x53` | `0x0` (Reverted) | `false` (no approval log) | `28,612 * 1 gwei` (`0.000028612 PROS`) | `-0.000028612 PROS` (Sender paid) | `0 PROS` (A & B untouched) | `SPONSOR_DECLINED_SENDER_PAID` |
| **Boundary 1b: Bloated `gasLimit` Preflight** | **A** | `ChallengeSponsor` | Blocked off-chain by `preflight0x53` (`gasLimit = 900,000`, recommended `53,477`, cap `300,000`) | — | Blocked at Stage 3 | — | `0 PROS` saved | `0 PROS` | `0 PROS` saved (`0.009 PROS` upfront reserve prevented) | `BLOCK (GAS_LIMIT_BLOAT)` |
| **Boundary 2: Revert Burn Prevention (`run(0)`)** | **A** | `ChallengeSponsor` | Preflight: `BLOCK (TARGET_REVERT_WILL_BURN_QUOTA: ZeroInput())`<br>Override Tx: [`0x1d520616...8b6d4b`](https://atlantic.pharosscan.xyz/tx/0x1d52061616571da6debc5e40dbef752b3317ac6bd475edcc626562f4d68b6d4b) (Block `34904238`) | `0x53` | `0x0` (Target Revert) | `true` (`QUOTA_RESERVED`) | `34,233 * 1 gwei` (`0.000034233 PROS`) | `0 PROS` (Sponsor paid) | `-0.0011 PROS` (`110,000 * 10 gwei` upfront burned!) | `APPROVED_TARGET_REVERT_QUOTA_BURNED` |
| **Mandatory Control Tx (`run(1)`)** | **B** | `ChallengeSponsor` | Preflight: `ALLOW (OK)`<br>Tx: [`0x58fba7b1...0b1241`](https://atlantic.pharosscan.xyz/tx/0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241) (Block `34904259`) | `0x53` | `0x1` (Success) | `true` (`QUOTA_RESERVED`) | `34,266 * 1 gwei` (`0.000034266 PROS`) | `0 PROS` (Sponsor paid) | `-0.00053477 PROS` (`53,477 * 10 gwei` reserved) | `APPROVED_SUCCESS` |

### Key Takeaways Proven On-Chain
1. **Why Stage 2 (`eth_call`) Matters:** On Pharos `0x53`, `ISponsor.willPay` runs *before* the target call and persists its state/log when it returns `true`. In Tx [`0x1d520616...8b6d4b`](https://atlantic.pharosscan.xyz/tx/0x1d52061616571da6debc5e40dbef752b3317ac6bd475edcc626562f4d68b6d4b), `ReferenceApp.run(0)` reverted with `ZeroInput()`, yet Account A's `ChallengeSponsor` budget was still debited by `0.0011 PROS` and the sponsor paid `0.000034233 PROS` in gas. `preflight0x53` blocks this **before signing** (`TARGET_REVERT_WILL_BURN_QUOTA`).
2. **Why Stage 3 (`+20%` `gasLimit` Sizing) Matters:** `ChallengeSponsor` deducted `gasLimit * maxFeePerGas` (`110,000 * 10 gwei = 0.0011 PROS` for Tx A vs `53,477 * 10 gwei = 0.00053477 PROS` for Tx B) upfront, even though `gasUsed` was `34,266` (`0.000034266 PROS`). Tight `+20%` sizing prevents silent quota waste.
3. **Why Account B Remains Unaffected (Isolation):** Account B's clean control tx [`0x58fba7b1...0b1241`](https://atlantic.pharosscan.xyz/tx/0x58fba7b179f8f8ad8999bc696bc01f0b8e74e95aa47980001905417a450b1241) passed all 4 preflight stages (`ALLOW`) and executed on-chain with `status = 0x1` and `0 PROS` deducted from Account B's native balance.

> [!IMPORTANT]
> **Expected Atlantic `v0.19.0` protocol behavior — not contract vulnerabilities.** Account A's target revert still burning `ChallengeSponsor` quota (`willPay` state persists when the target call reverts) and Account C's declined `0x53` tx landing with `status = 0x0` and charging the **sender** for gas are both documented, expected behaviors of the Pharos Atlantic `v0.19.0` sponsored-transaction protocol. They are not bugs in `ChallengeSponsor`, `SponsorRegistry`, or `ReferenceApp`. QuotaGate's job is to make these behaviors visible and avoidable: Stage 2 blocks doomed calls before signing, and the 3-layer forensics attributes who paid after inclusion.

---

## 4. What `@quotagate/guard` Adds Beyond the Starter Kit

The starter kit supplies the deployed `SponsorRegistry`, sponsors, and `ReferenceApp`. QuotaGate adds new code on top:

1. **Reusable 4-stage preflight SDK** (`packages/guard/src/preflight.ts`, `preflight0x53`): pool health → target revert `eth_call` → `+20%` `gasLimit` sizing & budget check → sponsor policy preview, all before signing.
2. **Machine-readable reason codes**: `SENDER_NOT_ACTIVATED`, `POOL_BELOW_WATER_LEVEL`, `SPONSOR_EXIT_PENDING`, `GAS_PRICE_EXCEEDS_SPONSOR_CAP`, `TARGET_REVERT_WILL_BURN_QUOTA`, `GAS_LIMIT_BLOAT`, `INSUFFICIENT_SENDER_BUDGET`, `SPONSOR_POLICY_DECLINED`, plus receipt classifications (`APPROVED_SUCCESS`, `APPROVED_TARGET_REVERT_QUOTA_BURNED`, `SPONSOR_DECLINED_SENDER_PAID`, `REJECTED_BEFORE_INCLUSION`) from `inspect0x53Receipt`.
3. **`SponsorRegistry` pool monitor** (`packages/guard/src/monitor.ts`, `monitorSponsorPool` / `monitorAllKnownSponsors`): locked PROS, `maxGasPrice`, pending withdrawal exits, and water-level health.
4. **Wallet-free live web console** ([quotagate-nu.vercel.app](https://quotagate-nu.vercel.app) `/app`, `/proof`) backed by `/api/guard/preflight`, `/api/guard/inspect`, and `/api/guard/monitor`, so no wallet or keys are needed to evaluate it.
5. **`quotagate` CLI** (`monitor`, `preflight`, `inspect`) and a canonical `0x53` RLP signer (`sign0x53Transaction`) with deterministic unit tests.
