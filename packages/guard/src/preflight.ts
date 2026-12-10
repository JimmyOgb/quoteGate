import {
  decodeFunctionResult,
  encodeFunctionData,
  formatEther,
  formatGwei,
  getAddress,
  parseEther,
  parseGwei,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import {
  ATLANTIC_CONFIG,
  ATLANTIC_CONTRACTS,
  CHALLENGE_DECISIONS,
  CHALLENGE_SPONSOR_ABI,
  ISPONSOR_ABI,
} from './constants.js';
import { monitorSponsorPool, type SponsorPoolStatus } from './monitor.js';
import { PharosRpcClient } from './rpc.js';

export type PreflightVerdict = 'ALLOW' | 'BLOCK';

export type PreflightReasonCode =
  | 'OK'
  | 'SENDER_NOT_ACTIVATED'
  | 'POOL_BELOW_WATER_LEVEL'
  | 'SPONSOR_EXIT_PENDING'
  | 'GAS_PRICE_EXCEEDS_SPONSOR_CAP'
  | 'TARGET_REVERT_WILL_BURN_QUOTA'
  | 'GAS_LIMIT_BLOAT'
  | 'INSUFFICIENT_SENDER_BUDGET'
  | 'SPONSOR_POLICY_DECLINED';

export interface Preflight0x53Input {
  sender: Address;
  to: Address;
  data?: Hex;
  value?: bigint;
  payer?: Address;
  payerData?: Hex;
  /** Optional explicit gasLimit to validate against bloated limits */
  gasLimit?: bigint;
  /** Optional explicit maxFeePerGas (defaults to network gasPrice / 1 gwei floor) */
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
  /** Optional nonce override (defaults to pending nonce) */
  nonce?: bigint;
  /** Guardrails */
  rpcUrl?: string;
  chainId?: number;
  registryAddress?: Address;
  minPoolWatermarkWei?: bigint;
  maxAllowedGasLimit?: bigint;
  /** Flag gasLimit > recommendedGas * bloatMultiplier (default 2.5x) */
  bloatMultiplierBps?: bigint;
  bufferBps?: bigint;
}

export interface PreflightStageResult {
  stage: number;
  name: string;
  passed: boolean;
  reasonCode?: PreflightReasonCode;
  detail: string;
}

export interface Preflight0x53Result {
  verdict: PreflightVerdict;
  reasonCode: PreflightReasonCode;
  blockedAtStage: number | null;
  summary: string;
  savedQuotaBurn: boolean;
  sender: Address;
  to: Address;
  payer: Address;
  nonce: bigint;
  stages: PreflightStageResult[];
  gasPlan: {
    estimatedGas: bigint | null;
    recommendedGas: bigint;
    effectiveGasLimit: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    upfrontReserveWei: bigint;
    upfrontReservePros: string;
    bloatRatio: number | null;
  };
  poolStatus: SponsorPoolStatus;
  policyPreview: {
    source: 'ChallengeSponsor.checkPayment' | 'ISponsor.willPay';
    approved: boolean;
    decisionName: string;
    reserveWei?: bigint;
    senderRemainingBudgetWei?: bigint;
    senderRemainingBudgetPros?: string;
  } | null;
}

function decodeKnownRevert(errMsg: string): string {
  if (errMsg.includes('0x7c946ed7') || errMsg.toLowerCase().includes('zeroinput')) {
    return 'ZeroInput() [0x7c946ed7]';
  }
  return errMsg.slice(0, 220);
}

export async function preflight0x53(input: Preflight0x53Input): Promise<Preflight0x53Result> {
  const rpc = new PharosRpcClient(input.rpcUrl ?? ATLANTIC_CONFIG.rpcUrl);
  const chainId = BigInt(input.chainId ?? ATLANTIC_CONFIG.chainId);
  const sender = getAddress(input.sender);
  const to = getAddress(input.to);
  const payer = getAddress(input.payer ?? ATLANTIC_CONTRACTS.challengeSponsor);
  const data = (input.data ?? '0x') as Hex;
  const value = input.value ?? 0n;
  const payerData = (input.payerData ?? '0x') as Hex;

  const minPoolWatermarkWei = input.minPoolWatermarkWei ?? parseEther('0.5');
  const maxAllowedGasLimit = input.maxAllowedGasLimit ?? 500_000n;
  const bufferBps = input.bufferBps ?? 12_000n; // +20%
  const bloatMultiplierBps = input.bloatMultiplierBps ?? 25_000n; // 2.5x recommendedGas

  const stages: PreflightStageResult[] = [];

  // Fetch sender activation, gas price, and pool status in parallel
  const [latestNonceHex, pendingNonceHex, balanceHex, gasPriceHex, poolStatus] = await Promise.all([
    rpc.call<string>('eth_getTransactionCount', [sender, 'latest']),
    rpc.call<string>('eth_getTransactionCount', [sender, 'pending']),
    rpc.call<string>('eth_getBalance', [sender, 'latest']),
    rpc.call<string>('eth_gasPrice', []),
    monitorSponsorPool(payer, {
      rpcUrl: input.rpcUrl,
      registryAddress: input.registryAddress,
      waterLevelThresholdWei: minPoolWatermarkWei,
    }),
  ]);

  const latestNonce = BigInt(latestNonceHex);
  const nonce = input.nonce ?? BigInt(pendingNonceHex);
  const senderBalanceWei = BigInt(balanceHex);
  const networkGasPrice = BigInt(gasPriceHex);
  const maxPriorityFeePerGas = input.maxPriorityFeePerGas ?? 0n;
  const defaultMaxFee = parseGwei('1') >= networkGasPrice ? parseGwei('1') : networkGasPrice;
  const maxFeePerGas = input.maxFeePerGas ?? defaultMaxFee;

  const isChallengeSponsor =
    payer.toLowerCase() === ATLANTIC_CONTRACTS.challengeSponsor.toLowerCase();

  const makeBlockedResult = (
    reasonCode: PreflightReasonCode,
    blockedAtStage: number,
    summary: string,
    savedQuotaBurn: boolean,
    gasPlan: Preflight0x53Result['gasPlan'],
    policyPreview: Preflight0x53Result['policyPreview']
  ): Preflight0x53Result => ({
    verdict: 'BLOCK',
    reasonCode,
    blockedAtStage,
    summary,
    savedQuotaBurn,
    sender,
    to,
    payer,
    nonce,
    stages,
    gasPlan,
    poolStatus,
    policyPreview,
  });

  // --- STAGE 1: Account Activation & Sponsor Pool Health ---
  const activated = latestNonce > 0n || senderBalanceWei > 0n;
  if (!activated) {
    stages.push({
      stage: 1,
      name: 'Account Activation & Pool Health',
      passed: false,
      reasonCode: 'SENDER_NOT_ACTIVATED',
      detail: `Sender ${sender} has 0 nonce and 0 PROS balance (unactivated on Pharos v0.19.0).`,
    });
    return makeBlockedResult(
      'SENDER_NOT_ACTIVATED',
      1,
      `Blocked: sender ${sender} is not activated on Atlantic Testnet.`,
      false,
      {
        estimatedGas: null,
        recommendedGas: 150_000n,
        effectiveGasLimit: input.gasLimit ?? 150_000n,
        maxFeePerGas,
        maxPriorityFeePerGas,
        upfrontReserveWei: (input.gasLimit ?? 150_000n) * maxFeePerGas,
        upfrontReservePros: formatEther((input.gasLimit ?? 150_000n) * maxFeePerGas),
        bloatRatio: null,
      },
      null
    );
  }

  if (poolStatus.pendingWithdrawWei > 0n) {
    stages.push({
      stage: 1,
      name: 'Account Activation & Pool Health',
      passed: false,
      reasonCode: 'SPONSOR_EXIT_PENDING',
      detail: `Sponsor ${payer} has a pending registry withdrawal (${poolStatus.pendingWithdrawPros} PROS).`,
    });
    return makeBlockedResult(
      'SPONSOR_EXIT_PENDING',
      1,
      `Blocked: sponsor ${payer} has an active SponsorRegistry exit.`,
      false,
      {
        estimatedGas: null,
        recommendedGas: 150_000n,
        effectiveGasLimit: input.gasLimit ?? 150_000n,
        maxFeePerGas,
        maxPriorityFeePerGas,
        upfrontReserveWei: (input.gasLimit ?? 150_000n) * maxFeePerGas,
        upfrontReservePros: formatEther((input.gasLimit ?? 150_000n) * maxFeePerGas),
        bloatRatio: null,
      },
      null
    );
  }

  if (!poolStatus.aboveWaterLevel) {
    stages.push({
      stage: 1,
      name: 'Account Activation & Pool Health',
      passed: false,
      reasonCode: 'POOL_BELOW_WATER_LEVEL',
      detail: `Sponsor locked balance ${poolStatus.lockedBalancePros} PROS is below watermark ${poolStatus.waterLevelThresholdPros} PROS.`,
    });
    return makeBlockedResult(
      'POOL_BELOW_WATER_LEVEL',
      1,
      `Blocked: sponsor pool (${poolStatus.lockedBalancePros} PROS) is below watermark (${poolStatus.waterLevelThresholdPros} PROS).`,
      false,
      {
        estimatedGas: null,
        recommendedGas: 150_000n,
        effectiveGasLimit: input.gasLimit ?? 150_000n,
        maxFeePerGas,
        maxPriorityFeePerGas,
        upfrontReserveWei: (input.gasLimit ?? 150_000n) * maxFeePerGas,
        upfrontReservePros: formatEther((input.gasLimit ?? 150_000n) * maxFeePerGas),
        bloatRatio: null,
      },
      null
    );
  }

  if (poolStatus.maxGasPriceWei > 0n && maxFeePerGas > poolStatus.maxGasPriceWei) {
    stages.push({
      stage: 1,
      name: 'Account Activation & Pool Health',
      passed: false,
      reasonCode: 'GAS_PRICE_EXCEEDS_SPONSOR_CAP',
      detail: `maxFeePerGas (${formatGwei(maxFeePerGas)} gwei) exceeds sponsor cap (${poolStatus.maxGasPriceGwei} gwei).`,
    });
    return makeBlockedResult(
      'GAS_PRICE_EXCEEDS_SPONSOR_CAP',
      1,
      `Blocked: tx maxFeePerGas exceeds sponsor registry cap (${poolStatus.maxGasPriceGwei} gwei).`,
      false,
      {
        estimatedGas: null,
        recommendedGas: 150_000n,
        effectiveGasLimit: input.gasLimit ?? 150_000n,
        maxFeePerGas,
        maxPriorityFeePerGas,
        upfrontReserveWei: (input.gasLimit ?? 150_000n) * maxFeePerGas,
        upfrontReservePros: formatEther((input.gasLimit ?? 150_000n) * maxFeePerGas),
        bloatRatio: null,
      },
      null
    );
  }

  stages.push({
    stage: 1,
    name: 'Account Activation & Pool Health',
    passed: true,
    detail: `Sender activated (nonce=${latestNonce}). Pool healthy (${poolStatus.lockedBalancePros} PROS locked, cap ${poolStatus.maxGasPriceGwei} gwei).`,
  });

  // --- STAGE 2: Target Revert Simulation (eth_call) ---
  const simGas = input.gasLimit ?? poolStatus.challengePolicy?.maxGasLimitPerTx ?? 200_000n;
  try {
    await rpc.call('eth_call', [
      {
        from: sender,
        to,
        data,
        value: toHex(value),
        gas: toHex(simGas),
      },
      'latest',
    ]);
    stages.push({
      stage: 2,
      name: 'Target Revert Simulation (eth_call)',
      passed: true,
      detail: `Target call ${to} (${data.slice(0, 10)}) succeeded in preflight eth_call.`,
    });
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    const decoded = decodeKnownRevert(errMsg);
    stages.push({
      stage: 2,
      name: 'Target Revert Simulation (eth_call)',
      passed: false,
      reasonCode: 'TARGET_REVERT_WILL_BURN_QUOTA',
      detail: `Target call reverted: ${decoded}. Broadcasting 0x53 would still pass willPay and burn quota!`,
    });
    return makeBlockedResult(
      'TARGET_REVERT_WILL_BURN_QUOTA',
      2,
      `Blocked before signing: target reverted with ${decoded}. Saved sponsor quota & gas burn.`,
      true,
      {
        estimatedGas: null,
        recommendedGas: 150_000n,
        effectiveGasLimit: simGas,
        maxFeePerGas,
        maxPriorityFeePerGas,
        upfrontReserveWei: simGas * maxFeePerGas,
        upfrontReservePros: formatEther(simGas * maxFeePerGas),
        bloatRatio: null,
      },
      null
    );
  }

  // --- STAGE 3: Pharos Upfront gasLimit Sizing Guard ---
  let estimatedGas: bigint | null = null;
  try {
    const estHex = await rpc.call<string>('eth_estimateGas', [
      {
        from: sender,
        to,
        data,
        value: toHex(value),
        maxFeePerGas: toHex(maxFeePerGas),
        maxPriorityFeePerGas: toHex(maxPriorityFeePerGas),
        payer,
        payerData,
        ...(poolStatus.challengePolicy?.maxGasLimitPerTx
          ? { gas: toHex(poolStatus.challengePolicy.maxGasLimitPerTx) }
          : {}),
      },
      'latest',
    ]);
    estimatedGas = BigInt(estHex);
  } catch {
    // Fallback to plain target eth_estimateGas + 25k willPay overhead if sponsor-aware estimate fails
    try {
      const plainEstHex = await rpc.call<string>('eth_estimateGas', [
        { from: sender, to, data, value: toHex(value) },
        'latest',
      ]);
      estimatedGas = BigInt(plainEstHex) + 25_000n;
    } catch {
      estimatedGas = null;
    }
  }

  const recommendedGas = estimatedGas
    ? (estimatedGas * bufferBps + 9_999n) / 10_000n
    : 150_000n;
  const effectiveGasLimit = input.gasLimit ?? recommendedGas;
  const upfrontReserveWei = effectiveGasLimit * maxFeePerGas;
  const bloatRatio =
    estimatedGas && recommendedGas > 0n
      ? Number((effectiveGasLimit * 100n) / recommendedGas) / 100
      : null;

  const gasPlan: Preflight0x53Result['gasPlan'] = {
    estimatedGas,
    recommendedGas,
    effectiveGasLimit,
    maxFeePerGas,
    maxPriorityFeePerGas,
    upfrontReserveWei,
    upfrontReservePros: formatEther(upfrontReserveWei),
    bloatRatio,
  };

  const sponsorCap = poolStatus.challengePolicy?.maxGasLimitPerTx ?? maxAllowedGasLimit;
  const effectiveCap = sponsorCap < maxAllowedGasLimit ? sponsorCap : maxAllowedGasLimit;
  const bloatCeiling = (recommendedGas * bloatMultiplierBps) / 10_000n;

  if (
    effectiveGasLimit > effectiveCap ||
    (input.gasLimit !== undefined && estimatedGas !== null && effectiveGasLimit > bloatCeiling)
  ) {
    stages.push({
      stage: 3,
      name: 'Pharos Upfront gasLimit Sizing Guard',
      passed: false,
      reasonCode: 'GAS_LIMIT_BLOAT',
      detail: `Requested gasLimit (${effectiveGasLimit}) exceeds safe cap (${effectiveCap}) or >2.5x recommended (${recommendedGas}), locking ${formatEther(upfrontReserveWei)} PROS upfront.`,
    });
    return makeBlockedResult(
      'GAS_LIMIT_BLOAT',
      3,
      `Blocked: gasLimit ${effectiveGasLimit} is bloated (recommended ${recommendedGas}, cap ${effectiveCap}).`,
      true,
      gasPlan,
      null
    );
  }

  // Check ChallengeSponsor remainingBudgetWei if applicable
  let senderRemainingBudgetWei: bigint | undefined;
  if (isChallengeSponsor) {
    try {
      const remRaw = await rpc.call<string>('eth_call', [
        {
          to: payer,
          data: encodeFunctionData({
            abi: CHALLENGE_SPONSOR_ABI,
            functionName: 'remainingBudgetWei',
            args: [sender],
          }),
        },
        'latest',
      ]);
      const budget = decodeFunctionResult({
        abi: CHALLENGE_SPONSOR_ABI,
        functionName: 'remainingBudgetWei',
        data: remRaw as `0x${string}`,
      }) as bigint;
      senderRemainingBudgetWei = budget;
      if (budget === 0n || budget < upfrontReserveWei) {
        stages.push({
          stage: 3,
          name: 'Pharos Upfront gasLimit Sizing Guard',
          passed: false,
          reasonCode: 'INSUFFICIENT_SENDER_BUDGET',
          detail: `Sender remainingBudgetWei (${formatEther(budget)} PROS) is insufficient for upfront reserve (${formatEther(upfrontReserveWei)} PROS).`,
        });
        return makeBlockedResult(
          'INSUFFICIENT_SENDER_BUDGET',
          3,
          `Blocked: sender budget (${formatEther(budget)} PROS) < upfront reserve (${formatEther(upfrontReserveWei)} PROS).`,
          false,
          gasPlan,
          {
            source: 'ChallengeSponsor.checkPayment',
            approved: false,
            decisionName: 'InsufficientBudget',
            reserveWei: upfrontReserveWei,
            senderRemainingBudgetWei: budget,
            senderRemainingBudgetPros: formatEther(budget),
          }
        );
      }
    } catch {
      // continue to Stage 4
    }
  }

  stages.push({
    stage: 3,
    name: 'Pharos Upfront gasLimit Sizing Guard',
    passed: true,
    detail: `Sized gasLimit=${effectiveGasLimit} (est=${estimatedGas ?? 'fallback'}, +20% rec=${recommendedGas}, upfront=${formatEther(upfrontReserveWei)} PROS).`,
  });

  // --- STAGE 4: Policy Preview (checkPayment / willPay) ---
  const ctx = {
    chainId,
    sender,
    nonce,
    gasLimit: effectiveGasLimit,
    maxFeePerGas,
    effectivePriorityFeePerGas: maxPriorityFeePerGas,
    calls: [{ to, value, data }],
    payerData,
  };

  let policyPreview: NonNullable<Preflight0x53Result['policyPreview']>;
  if (isChallengeSponsor) {
    const raw = await rpc.call<string>('eth_call', [
      {
        to: payer,
        data: encodeFunctionData({
          abi: CHALLENGE_SPONSOR_ABI,
          functionName: 'checkPayment',
          args: [ctx],
        }),
      },
      'latest',
    ]);
    const [decisionIdx, reserveWei, remainingWei] = decodeFunctionResult({
      abi: CHALLENGE_SPONSOR_ABI,
      functionName: 'checkPayment',
      data: raw as `0x${string}`,
    }) as [number, bigint, bigint];
    const decisionName = CHALLENGE_DECISIONS[Number(decisionIdx)] ?? `Unknown(${decisionIdx})`;
    const approved = Number(decisionIdx) === 0;
    policyPreview = {
      source: 'ChallengeSponsor.checkPayment',
      approved,
      decisionName,
      reserveWei,
      senderRemainingBudgetWei: remainingWei,
      senderRemainingBudgetPros: formatEther(remainingWei),
    };
  } else {
    try {
      const raw = await rpc.call<string>('eth_call', [
        {
          from: sender,
          to: payer,
          data: encodeFunctionData({
            abi: ISPONSOR_ABI,
            functionName: 'willPay',
            args: [ctx],
          }),
        },
        'latest',
      ]);
      const approved = decodeFunctionResult({
        abi: ISPONSOR_ABI,
        functionName: 'willPay',
        data: raw as `0x${string}`,
      }) as boolean;
      policyPreview = {
        source: 'ISponsor.willPay',
        approved,
        decisionName: approved ? 'Approved' : 'Declined',
      };
    } catch {
      policyPreview = {
        source: 'ISponsor.willPay',
        approved: false,
        decisionName: 'WillPayReverted',
      };
    }
  }

  if (!policyPreview.approved) {
    stages.push({
      stage: 4,
      name: 'Sponsor Policy Preview (willPay / checkPayment)',
      passed: false,
      reasonCode: 'SPONSOR_POLICY_DECLINED',
      detail: `Sponsor ${payer} declined context via ${policyPreview.source}: ${policyPreview.decisionName}.`,
    });
    return makeBlockedResult(
      'SPONSOR_POLICY_DECLINED',
      4,
      `Blocked: ${policyPreview.source} returned ${policyPreview.decisionName}.`,
      false,
      gasPlan,
      policyPreview
    );
  }

  stages.push({
    stage: 4,
    name: 'Sponsor Policy Preview (willPay / checkPayment)',
    passed: true,
    detail: `${policyPreview.source} returned ${policyPreview.decisionName}.`,
  });

  return {
    verdict: 'ALLOW',
    reasonCode: 'OK',
    blockedAtStage: null,
    summary: `ALLOW: All 4 preflight stages passed. Safe to sign & broadcast 0x53 (gasLimit=${effectiveGasLimit}, upfront=${formatEther(upfrontReserveWei)} PROS).`,
    savedQuotaBurn: false,
    sender,
    to,
    payer,
    nonce,
    stages,
    gasPlan,
    poolStatus,
    policyPreview,
  };
}
