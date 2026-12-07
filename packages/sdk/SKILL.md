---
name: quotagate-pharos
description: Integrate QuotaGate reusable gasless sponsorship policies on Pharos Atlantic Testnet (Chain ID 688689). Activate once with EIP-712, then execute gasless transactions with per-user epoch tx & gasLimit quota protection.
---

# QuotaGate Pharos Skill

Use this skill when an AI agent or dApp needs **gasless, quota-protected on-chain execution** on Pharos Atlantic Testnet (`688689`).

## Deployed Contracts (Pharos Atlantic Testnet)
- **Chain ID:** `688689`
- **RPC:** `https://atlantic.dplabs-internal.com`
- **Explorer:** `https://atlantic.pharosscan.xyz`
- **QuotaGateSponsor:** `0x817319F5dA8C69718Bf754a1E10afE57D1259dcb`
- **RealFiReceiptVault:** `0x97c065459793BEEf93236e1A08B78394F491D2D5`
- **Default Policy ID:** `1` (`maxTxPerEpoch = 3`, `maxGasPerEpoch = 900000`, `maxGasPerTx = 350000`, `epochDuration = 3600s`)

## Pharos Gas Model Rule
Pharos charges transaction fees upfront based on `gas_limit` at inclusion time. Therefore:
1. `QuotaGateSponsor` accounts user gas quotas against the requested `gasLimit` parameter.
2. Relayers MUST add a **+20% buffer** on `estimateGas()` before broadcasting.

## SDK Quickstart (`@quotagate/sdk`)

```ts
import { QuotaGateClient } from "@quotagate/sdk";
import { encodeFunctionData } from "viem";

const client = new QuotaGateClient({
  sponsorAddress: "0x817319F5dA8C69718Bf754a1E10afE57D1259dcb",
  relayerBaseUrl: "https://your-quotagate-host",
});

// 1. Activate once (1 EIP-712 signature from 0-gas user)
await client.activateOnce({
  walletClient,
  policyId: 1n,
  durationSeconds: 86400,
});

// 2. Run gasless afterwards (0 wallet popups, 0 user gas)
const { txHash, quota } = await client.executeGasless({
  policyId: 1n,
  target: "0x97c065459793BEEf93236e1A08B78394F491D2D5",
  data: encodedCalldata,
  gasLimit: 250_000n,
});
```

## On-Chain Error Codes (Custom Solidity Errors)
- `TxQuotaExceeded(policyId, user, used, limit)`
- `GasQuotaExceeded(policyId, user, used, requested, limit)`
- `TargetNotAllowed(policyId, target, selector)`
- `GasLimitTooHigh(policyId, requested, maxAllowed)`
- `SessionNotActive(policyId, user)` / `SessionExpired(policyId, user, expiry)`
- `PolicyPaused(policyId)` / `GlobalCapExceeded(policyId, used, cap)`
