import { type Address, type Hex } from 'viem';
export type ReceiptClassification = 'APPROVED_SUCCESS' | 'APPROVED_TARGET_REVERT_QUOTA_BURNED' | 'SPONSOR_DECLINED_SENDER_PAID' | 'REJECTED_BEFORE_INCLUSION' | 'SELF_PAID_STANDARD_TX' | 'SELF_PAID_REVERTED_TX' | 'UNRESOLVED';
export interface DecodedSponsorLog {
    kind: 'QUOTA_RESERVED' | 'QUOTA_SPONSORED' | 'TARGETED_SPONSORED';
    payer: Address;
    sender: Address | null;
    reservedWei?: bigint;
    reservedPros?: string;
    remainingWei?: bigint;
    remainingPros?: string;
    nonce?: bigint;
    target?: Address | null;
}
export interface Inspect0x53Result {
    found: boolean;
    txHash: Hex;
    explorerUrl: string;
    classification: ReceiptClassification;
    blockNumber: bigint | null;
    type: string | null;
    status: 'SUCCESS (0x1)' | 'REVERTED (0x0)' | 'NOT_INCLUDED';
    sender: Address | null;
    to: Address | null;
    payer: Address | null;
    gasLimit: bigint | null;
    gasUsed: bigint | null;
    effectiveGasPriceGwei: string | null;
    actualGasFeeWei: bigint | null;
    actualGasFeePros: string | null;
    upfrontBudgetWei: bigint | null;
    upfrontBudgetPros: string | null;
    senderDeltaWei: bigint | null;
    senderDeltaPros: string | null;
    senderDeltaSource: string;
    feeBearer: string;
    quotaReservedLogFound: boolean;
    sponsorLogs: DecodedSponsorLog[];
    explanation: string;
}
export interface Inspect0x53Options {
    rpcUrl?: string;
    explorerUrl?: string;
    senderBalanceBeforeWei?: bigint;
    senderBalanceAfterWei?: bigint;
    rpcRejectionReason?: string;
}
export declare function inspect0x53Receipt(txHash: Hex, options?: Inspect0x53Options): Promise<Inspect0x53Result>;
