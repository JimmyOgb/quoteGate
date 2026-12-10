import { type Address, type Hex } from 'viem';
export interface AccessListItem {
    address: Address;
    storageKeys?: Hex[];
}
export interface SponsoredTx0x53Params {
    chainId: bigint | number;
    nonce: bigint | number;
    maxPriorityFeePerGas: bigint | number;
    maxFeePerGas: bigint | number;
    gasLimit: bigint | number;
    to: Address | null;
    value?: bigint | number;
    data?: Hex;
    accessList?: AccessListItem[];
    payer: Address;
    payerData?: Hex;
}
export interface Signed0x53Result {
    raw: Hex;
    hash: Hex;
    sender: Address;
    payer: Address;
    payerData: Hex;
    digest: Hex;
}
/**
 * Minimal RLP integer encoding required by Pharos 0x53:
 * 0 -> '0x', non-zero -> even-length big-endian hex with no leading zero bytes.
 */
export declare function rlpUint(value: bigint | number | Hex): Hex;
export declare function compute0x53SenderDigest(tx: SponsoredTx0x53Params): Hex;
/**
 * Signs a Pharos type 0x53 sponsored transaction for a contract payer.
 * Strips leading zeros from r/s scalars and uses yParity (0 or 1) to prevent TX_DECODE_FAILED.
 */
export declare function sign0x53Transaction(privateKey: Hex, tx: SponsoredTx0x53Params): Promise<Signed0x53Result>;
