import {
  decodeAbiParameters,
  formatEther,
  formatGwei,
  getAddress,
  toHex,
  type Address,
  type Hex,
} from 'viem';
import {
  ATLANTIC_CONFIG,
  TOPIC_QUOTA_RESERVED,
  TOPIC_QUOTA_SPONSORED,
  TOPIC_TARGETED_SPONSORED,
} from './constants.js';
import { PharosRpcClient } from './rpc.js';

export type ReceiptClassification =
  | 'APPROVED_SUCCESS'
  | 'APPROVED_TARGET_REVERT_QUOTA_BURNED'
  | 'SPONSOR_DECLINED_SENDER_PAID'
  | 'REJECTED_BEFORE_INCLUSION'
  | 'SELF_PAID_STANDARD_TX'
  | 'SELF_PAID_REVERTED_TX'
  | 'UNRESOLVED';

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

function decodeLogs(logs: any[] = []): DecodedSponsorLog[] {
  const out: DecodedSponsorLog[] = [];
  for (const log of logs) {
    const topic0 = (log.topics?.[0] || '').toLowerCase();
    if (topic0 === TOPIC_QUOTA_RESERVED.toLowerCase()) {
      const sender = log.topics?.[1] ? getAddress(`0x${log.topics[1].slice(-40)}`) : null;
      const nonce = log.topics?.[2] ? BigInt(log.topics[2]) : undefined;
      const [reservedWei, remainingWei] = decodeAbiParameters(
        [{ type: 'uint256' }, { type: 'uint256' }],
        log.data as Hex
      );
      out.push({
        kind: 'QUOTA_RESERVED',
        payer: getAddress(log.address),
        sender,
        nonce,
        reservedWei,
        reservedPros: formatEther(reservedWei),
        remainingWei,
        remainingPros: formatEther(remainingWei),
      });
    } else if (topic0 === TOPIC_QUOTA_SPONSORED.toLowerCase()) {
      const sender = log.topics?.[1] ? getAddress(`0x${log.topics[1].slice(-40)}`) : null;
      const [, reservedWei, remainingWei] = decodeAbiParameters(
        [{ type: 'uint256' }, { type: 'uint256' }, { type: 'uint256' }],
        log.data as Hex
      );
      out.push({
        kind: 'QUOTA_SPONSORED',
        payer: getAddress(log.address),
        sender,
        reservedWei,
        reservedPros: formatEther(reservedWei),
        remainingWei,
        remainingPros: formatEther(remainingWei),
      });
    } else if (topic0 === TOPIC_TARGETED_SPONSORED.toLowerCase()) {
      const sender = log.topics?.[1] ? getAddress(`0x${log.topics[1].slice(-40)}`) : null;
      const target = log.topics?.[2] ? getAddress(`0x${log.topics[2].slice(-40)}`) : null;
      out.push({
        kind: 'TARGETED_SPONSORED',
        payer: getAddress(log.address),
        sender,
        target,
      });
    }
  }
  return out;
}

export async function inspect0x53Receipt(
  txHash: Hex,
  options: Inspect0x53Options = {}
): Promise<Inspect0x53Result> {
  const rpc = new PharosRpcClient(options.rpcUrl ?? ATLANTIC_CONFIG.rpcUrl);
  const explorerUrl = `${options.explorerUrl ?? ATLANTIC_CONFIG.explorerUrl}/tx/${txHash}`;

  const [tx, receipt] = await Promise.all([
    rpc.call<any>('eth_getTransactionByHash', [txHash]),
    rpc.call<any>('eth_getTransactionReceipt', [txHash]),
  ]);

  if (!receipt) {
    return {
      found: false,
      txHash,
      explorerUrl,
      classification: 'REJECTED_BEFORE_INCLUSION',
      blockNumber: null,
      type: tx?.type ?? null,
      status: 'NOT_INCLUDED',
      sender: tx?.from ? getAddress(tx.from) : null,
      to: tx?.to ? getAddress(tx.to) : null,
      payer: tx?.payer ? getAddress(tx.payer) : null,
      gasLimit: tx?.gas ? BigInt(tx.gas) : null,
      gasUsed: null,
      effectiveGasPriceGwei: null,
      actualGasFeeWei: null,
      actualGasFeePros: null,
      upfrontBudgetWei: null,
      upfrontBudgetPros: null,
      senderDeltaWei: null,
      senderDeltaPros: null,
      senderDeltaSource: 'not_included',
      feeBearer: 'None (rejected before inclusion)',
      quotaReservedLogFound: false,
      sponsorLogs: [],
      explanation:
        options.rpcRejectionReason ??
        'Transaction receipt not found (rejected by RPC before inclusion or pending).',
    };
  }

  const blockNumber = BigInt(receipt.blockNumber);
  const gasUsed = BigInt(receipt.gasUsed);
  const effectiveGasPrice = BigInt(receipt.effectiveGasPrice || tx?.gasPrice || '0x0');
  const actualGasFeeWei = gasUsed * effectiveGasPrice;
  const gasLimit = tx?.gas ? BigInt(tx.gas) : null;
  const maxFeePerGas = tx?.maxFeePerGas ? BigInt(tx.maxFeePerGas) : effectiveGasPrice;
  const upfrontBudgetWei = gasLimit !== null ? gasLimit * maxFeePerGas : null;

  const txType = (receipt.type || tx?.type || '0x0').toLowerCase();
  const is0x53 = txType === '0x53';
  const statusSuccess = BigInt(receipt.status) === 1n;
  const sender = getAddress(receipt.from);
  const to = receipt.to ? getAddress(receipt.to) : null;
  const payerRaw = receipt.payer || tx?.payer || null;
  const payer = payerRaw ? getAddress(payerRaw) : null;

  // Layer 2: Pre/Post block sender balance delta
  let senderDeltaWei: bigint | null = null;
  let senderDeltaSource = 'unavailable';
  if (
    options.senderBalanceBeforeWei !== undefined &&
    options.senderBalanceAfterWei !== undefined
  ) {
    senderDeltaWei = options.senderBalanceAfterWei - options.senderBalanceBeforeWei;
    senderDeltaSource = 'pre_post_snapshot';
  } else if (blockNumber > 0n) {
    try {
      const [balBefore, balAfter] = await Promise.all([
        rpc.call<string>('eth_getBalance', [sender, toHex(blockNumber - 1n)]),
        rpc.call<string>('eth_getBalance', [sender, toHex(blockNumber)]),
      ]);
      senderDeltaWei = BigInt(balAfter) - BigInt(balBefore);
      senderDeltaSource = 'adjacent_block_state';
    } catch {
      senderDeltaSource = 'pruned_historical_state';
    }
  }

  // Layer 3: Sponsor logs (QuotaReserved / QuotaSponsored / TargetedSponsored)
  const payerLogs = (receipt.logs || []).filter(
    (l: any) => payer && l.address?.toLowerCase() === payer.toLowerCase()
  );
  const sponsorLogs = decodeLogs(payerLogs);
  const quotaReservedLogFound = sponsorLogs.some(
    (l) => l.kind === 'QUOTA_RESERVED' || l.kind === 'QUOTA_SPONSORED' || l.kind === 'TARGETED_SPONSORED'
  );

  let feeBearer = 'Unconfirmed';
  if (senderDeltaWei !== null) {
    if (senderDeltaWei === 0n && is0x53 && payer) {
      feeBearer = `Payer (${payer}) via SponsorRegistry`;
    } else if (senderDeltaWei === -actualGasFeeWei) {
      feeBearer = `Sender (${sender})`;
    } else if (senderDeltaWei === 0n) {
      feeBearer = 'No sender charge observed';
    } else {
      feeBearer = `Mixed sender delta (${formatEther(senderDeltaWei)} PROS)`;
    }
  } else if (!is0x53) {
    feeBearer = `Sender (${sender})`;
  } else if (quotaReservedLogFound && payer) {
    feeBearer = `Payer (${payer}) [inferred from sponsor log]`;
  }

  let classification: ReceiptClassification = 'UNRESOLVED';
  let explanation = '';

  if (!is0x53) {
    classification = statusSuccess ? 'SELF_PAID_STANDARD_TX' : 'SELF_PAID_REVERTED_TX';
    explanation = 'Standard non-0x53 transaction paid directly by sender.';
  } else if (statusSuccess) {
    classification = 'APPROVED_SUCCESS';
    explanation = `0x53 sponsored tx succeeded (status 0x1). Payer ${payer} settled ${formatEther(actualGasFeeWei)} PROS; sender PHRS delta = 0.`;
  } else if (quotaReservedLogFound || senderDeltaWei === 0n) {
    classification = 'APPROVED_TARGET_REVERT_QUOTA_BURNED';
    explanation = `Sponsor approved willPay (QuotaReserved emitted), but target call reverted (status 0x0). Payer still paid ${formatEther(actualGasFeeWei)} PROS and sender quota was burned.`;
  } else if (senderDeltaWei === -actualGasFeeWei || (!quotaReservedLogFound && senderDeltaWei !== 0n)) {
    classification = 'SPONSOR_DECLINED_SENDER_PAID';
    explanation = `Sponsor declined willPay (no QuotaReserved log). Tx included with status 0x0; sender ${sender} paid ${formatEther(actualGasFeeWei)} PROS gas.`;
  } else {
    explanation = '0x53 tx reverted; historical sender balance delta unavailable to disambiguate.';
  }

  return {
    found: true,
    txHash,
    explorerUrl,
    classification,
    blockNumber,
    type: txType,
    status: statusSuccess ? 'SUCCESS (0x1)' : 'REVERTED (0x0)',
    sender,
    to,
    payer,
    gasLimit,
    gasUsed,
    effectiveGasPriceGwei: formatGwei(effectiveGasPrice),
    actualGasFeeWei,
    actualGasFeePros: formatEther(actualGasFeeWei),
    upfrontBudgetWei,
    upfrontBudgetPros: upfrontBudgetWei !== null ? formatEther(upfrontBudgetWei) : null,
    senderDeltaWei,
    senderDeltaPros: senderDeltaWei !== null ? formatEther(senderDeltaWei) : null,
    senderDeltaSource,
    feeBearer,
    quotaReservedLogFound,
    sponsorLogs,
    explanation,
  };
}
