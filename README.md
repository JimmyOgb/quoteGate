# QuotaGate — Pharos `0x53` Preflight Guard, Receipt Forensics & Pool Monitor

**Track:** Track 2 — Preflight Guard / Diagnostics / Pool Monitor (`@quotagate/guard` SDK, `quotagate` CLI & Live Web Console)  
**Network:** Pharos Atlantic Testnet (`v0.19.0`, Chain ID `688689`)  
**Live Console:** [https://quotagate-nu.vercel.app](https://quotagate-nu.vercel.app)  
**Submission Proof Ledger:** [SUBMISSION_PROOF.md](./SUBMISSION_PROOF.md)

---

## Why QuotaGate Guard?

On Pharos Atlantic (`v0.19.0`), sponsored transactions (type `0x53`) execute `ISponsor.willPay(PaymentContext)` **before** the target call:
1. If `willPay` approves and the target contract later reverts (e.g. `ReferenceApp.run(0)` → `ZeroInput()`), **`willPay` state writes persist** — sender quota and payer gas are still burned!
2. Quota sponsors reserve `gasLimit * maxFeePerGas` upfront inside `willPay`. Over-padded `gasLimit` silently wastes sender quota even when `gasUsed` is small.
3. `willPay` declines do not drop the transaction — the transaction lands with `status = 0x0`, consumes the sender's nonce, and **charges the sender** for gas.

**`@quotagate/guard`** stops these failures before signing and attributes every on-chain `0x53` receipt across 3 independent layers.

---

## Core Engines (`packages/guard`)

1. **4-Stage `0x53` Preflight Guard (`preflight0x53`)**
   - **Stage 1:** Sender activation & `SponsorRegistry` pool health (`lockedBalanceOf`, `maxGasPriceOf`, `withdrawalOf`)
   - **Stage 2:** Target revert simulation (`eth_call`) — catches application reverts (`TARGET_REVERT_WILL_BURN_QUOTA`) before signing
   - **Stage 3:** Pharos upfront `gasLimit` sizing (`ceil(eth_estimateGas * 1.20)`), bloat detection (`GAS_LIMIT_BLOAT`), and sender budget check (`INSUFFICIENT_SENDER_BUDGET`)
   - **Stage 4:** Sponsor policy preview (`ChallengeSponsor.checkPayment` / `ISponsor.willPay`)
2. **3-Layer `0x53` Receipt Forensics (`inspect0x53Receipt`)**
   - Reconciles receipt `type` (`0x53`) & `status`, pre/post block sender PROS balance deltas, and sponsor logs (`QuotaReserved` / `QuotaSponsored` / `TargetedSponsored`) into:
     - `APPROVED_SUCCESS`
     - `APPROVED_TARGET_REVERT_QUOTA_BURNED`
     - `SPONSOR_DECLINED_SENDER_PAID`
     - `REJECTED_BEFORE_INCLUSION`
3. **Live `SponsorRegistry` Pool Monitor (`monitorSponsorPool` / `monitorAllKnownSponsors`)**
   - Reads live locked PROS, `maxGasPrice`, pending exits, and water-level health for `ChallengeSponsor`, `TargetedSponsor`, and `FaucetSponsor`.

---

## Quickstart & Reproducible Commands

```bash
# Install & build @quotagate/guard
npm install
npm run build --workspace=@quotagate/guard

# Run deterministic unit tests
npm test --workspace=@quotagate/guard

# Monitor live SponsorRegistry pools on Atlantic Testnet
node packages/guard/dist/cli.js monitor all

# Run 4-Stage Preflight Guard (ReferenceApp.run(0) -> BLOCK vs run(1) -> ALLOW)
node packages/guard/dist/cli.js preflight --sender 0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420 --payer 0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356 --run 0
node packages/guard/dist/cli.js preflight --sender 0x927674743b28ABa55cE842e9d8161BBdd125bA07 --payer 0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356 --run 1

# Inspect any 0x53 transaction with 3-Layer Forensics
node packages/guard/dist/cli.js inspect 0xedaa7eaf60e432ef0c235016a1f20912b65d394e33d88f36e48229e793c91a3d

# Reproduce full A/B/C boundary verification (requires cohort_109.env, git-ignored)
node scripts/verify-boundaries.mjs
```

---

## Monorepo Layout

- `packages/guard/` — Track 2 `@quotagate/guard` TypeScript SDK, `quotagate` CLI, canonical `0x53` RLP signer, and deterministic unit tests
- `web/` — Next.js 15 live web console (`/`, `/app`, `/proof`) with zero-wallet RPC diagnostics
- `scripts/verify-boundaries.mjs` — Reproducible A/B/C boundary & fee-attribution verifier
- `evidence/boundary-verification.json` — Clean JSON evidence (zero secrets)
- `SUBMISSION_PROOF.md` — Full initial/final snapshots, explorer links, and 3-layer fee-attribution table
