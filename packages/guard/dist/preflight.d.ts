import { type Address, type Hex } from 'viem';
import { type SponsorPoolStatus } from './monitor.js';
export type PreflightVerdict = 'ALLOW' | 'BLOCK';
export type PreflightReasonCode = 'OK' | 'SENDER_NOT_ACTIVATED' | 'POOL_BELOW_WATER_LEVEL' | 'SPONSOR_EXIT_PENDING' | 'GAS_PRICE_EXCEEDS_SPONSOR_CAP' | 'TARGET_REVERT_WILL_BURN_QUOTA' | 'GAS_LIMIT_BLOAT' | 'INSUFFICIENT_SENDER_BUDGET' | 'SPONSOR_POLICY_DECLINED';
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
export declare function preflight0x53(input: Preflight0x53Input): Promise<Preflight0x53Result>;
