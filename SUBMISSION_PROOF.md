# QuotaGate — Track 2 Submission Proof (Pharos Atlantic Testnet `v0.19.0`)

**Track:** Track 2 — Preflight Guard, 3-Layer Receipt Forensics & `SponsorRegistry` Pool Monitor (`@quotagate/guard` SDK, `quotagate` CLI & Live Web Console)  
**Network:** Pharos Atlantic Testnet (`v0.19.0`, Chain ID `688689`, RPC `https://atlantic.dplabs-internal.com`)  
**Evidence JSON (zero secrets):** [evidence/boundary-verification.json](file:///C:/Users/NO%20GO%20NO/QuoteGate/evidence/boundary-verification.json)

---

## 1. Initial & Final Account / Quota Snapshots

- **Initial Snapshot Block:** `34298077`
- **Final Snapshot Block:** `34298106`
- **Contracts Inspected:**
  - `SponsorRegistry`: `0x6971878d08a820dcd2ac83a879752788ade4f6c5`
  - `ChallengeSponsor`: `0xfa219F1493D5ee63cEbC266327E40F0A299D431B` (`409.998561455 PROS` locked, `20 gwei` cap)
  - `FaucetSponsor`: `0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356` (`999.982040459 PROS` locked, `20 gwei` cap)
  - `TargetedSponsor`: `0x78e4F60a08118F57b63f063bAC296cC38a4adA66` (`999.99996395 PROS` locked, `20 gwei` cap)
  - `ReferenceApp`: `0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983`

| Account | Address | Initial Native PROS | Final Native PROS | Native Delta | Initial Faucet Quota | Final Faucet Quota | Faucet Quota Delta |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Account A** | `0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420` | `0.019979` | `0.019979` | `0 PROS` | `0.01 PROS` | `0.00989 PROS` | `-0.00011 PROS` |
| **Account B** | `0x927674743b28ABa55cE842e9d8161BBdd125bA07` | `0.019979` | `0.019979` | `0 PROS` | `0.01 PROS` | `0.009908569 PROS` | `-0.000091431 PROS` |
| **Account C** | `0x0213AF6B94Edc83c6f6d4d7828BdB9dd248fee64` | `0.019979` | `0.019950388` | `-0.000028612 PROS` | `0.01 PROS` | `0.01 PROS` | `0 PROS` |

*(Note: `ChallengeSponsor` had `granted = false` and `remainingBudgetWei = 0` for A, B, and C at block `34298077`, which `preflight0x53` detected at Stage 3 before any broadcast.)*

---

## 2. Reproducible Commands

```bash
# 1. Build & run deterministic unit tests for @quotagate/guard
npm run build --workspace=@quotagate/guard
npm test --workspace=@quotagate/guard

# 2. Monitor live SponsorRegistry pools
node packages/guard/dist/cli.js monitor all

# 3. Run 4-Stage Preflight Guard on ReferenceApp.run(0) vs run(1)
node packages/guard/dist/cli.js preflight --sender 0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420 --payer 0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356 --run 0
node packages/guard/dist/cli.js preflight --sender 0x927674743b28ABa55cE842e9d8161BBdd125bA07 --payer 0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356 --run 1

# 4. Inspect any 0x53 transaction with 3-Layer Forensics
node packages/guard/dist/cli.js inspect 0xedaa7eaf60e432ef0c235016a1f20912b65d394e33d88f36e48229e793c91a3d

# 5. Reproduce full A / B / C boundary verification (requires cohort_109.env)
node scripts/verify-boundaries.mjs
```

---

## 3. Confirmed On-Chain Boundary Proofs & 3-Layer Fee-Attribution Table

| Boundary / Test | Account | Payer | Tx Hash & Explorer | Type | Status | Sponsor Log | `gasUsed * effGasPrice` | Sender Native Delta | Quota / Budget Delta | 3-Layer Classification |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Boundary 1: Zero-Budget / Unauthorized Probe** | **C** | `ChallengeSponsor` | [`0x225944c7...44f55c`](https://atlantic.pharosscan.xyz/tx/0x225944c7bd967b4465e5a4bd9f50d72f70ad3c90f20fc6c205d4ac30ac44f55c) (Block `34298082`) | `0x53` | `0x0` (Revert) | `false` (no approval log) | `28,612 * 1 gwei` (`0.000028612 PROS`) | `-0.000028612 PROS` (Sender paid) | `0 PROS` (A & B untouched) | `SPONSOR_DECLINED_SENDER_PAID` |
| **Boundary 1b: Bloated `gasLimit` Preflight** | **A** | `FaucetSponsor` | Blocked off-chain by `preflight0x53` (`gasLimit = 900,000`) | — | Blocked at Stage 3 | — | `0 PROS` saved | `0 PROS` | `0 PROS` saved | `BLOCK (GAS_LIMIT_BLOAT)` |
| **Boundary 2: Revert Burn Prevention (`run(0)`)** | **A** | `FaucetSponsor` | Preflight: `BLOCK (TARGET_REVERT_WILL_BURN_QUOTA: ZeroInput())`<br>Override Tx: [`0xfa28fa93...88f43`](https://atlantic.pharosscan.xyz/tx/0xfa28fa9371aaf1ef6df018d08c82854deea3ffd5cc38b428f6beb2271a988f43) (Block `34298093`) | `0x53` | `0x0` (Target Revert) | `true` (`QUOTA_SPONSORED`) | `59,222 * 1 gwei` (`0.000059222 PROS`) | `0 PROS` (Sponsor paid) | `-0.00011 PROS` (`110,000 * 1 gwei` upfront burned!) | `APPROVED_TARGET_REVERT_QUOTA_BURNED` |
| **Mandatory Control Tx (`run(1)`)** | **B** | `FaucetSponsor` | Preflight: `ALLOW (OK)`<br>Tx: [`0xedaa7eaf...c91a3d`](https://atlantic.pharosscan.xyz/tx/0xedaa7eaf60e432ef0c235016a1f20912b65d394e33d88f36e48229e793c91a3d) (Block `34298102`) | `0x53` | `0x1` (Success) | `true` (`QUOTA_SPONSORED`) | `59,255 * 1 gwei` (`0.000059255 PROS`) | `0 PROS` (Sponsor paid) | `-0.000091431 PROS` (`91,431 * 1 gwei` reserved) | `APPROVED_SUCCESS` |

### Key Takeaways Proven On-Chain
1. **Why Stage 2 (`eth_call`) Matters:** On Pharos `0x53`, `willPay` runs *before* the target call and persists its state/log when it returns `true`. In Tx [`0xfa28fa93...`](https://atlantic.pharosscan.xyz/tx/0xfa28fa9371aaf1ef6df018d08c82854deea3ffd5cc38b428f6beb2271a988f43), `ReferenceApp.run(0)` reverted with `ZeroInput()`, yet Account A's `FaucetSponsor` quota was still debited by `0.00011 PROS` and the sponsor paid `0.000059222 PROS` in gas. `preflight0x53` blocks this **before signing** (`TARGET_REVERT_WILL_BURN_QUOTA`).
2. **Why Stage 3 (`+20%` `gasLimit` Sizing) Matters:** `FaucetSponsor` deducted `gasLimit * maxFeePerGas` (`110,000 * 1 gwei = 0.00011 PROS` for Tx A vs `91,431 * 1 gwei = 0.000091431 PROS` for Tx B) upfront, even though `gasUsed` was ~59,255. Tight `+20%` sizing prevents silent quota waste.
3. **Why Account B Remains Unaffected:** Account B's clean control tx [`0xedaa7eaf...`](https://atlantic.pharosscan.xyz/tx/0xedaa7eaf60e432ef0c235016a1f20912b65d394e33d88f36e48229e793c91a3d) passed all 4 preflight stages (`ALLOW`) and executed on-chain with `status = 0x1` and `0 PROS` deducted from Account B.
