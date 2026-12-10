import { concat, getAddress, keccak256, toHex, toRlp, } from 'viem';
import { privateKeyToAccount, sign } from 'viem/accounts';
import { TX_TYPE_0X53 } from './constants.js';
/**
 * Minimal RLP integer encoding required by Pharos 0x53:
 * 0 -> '0x', non-zero -> even-length big-endian hex with no leading zero bytes.
 */
export function rlpUint(value) {
    const n = BigInt(value);
    if (n < 0n) {
        throw new Error(`Negative value cannot be RLP-encoded: ${value.toString()}`);
    }
    if (n === 0n)
        return '0x';
    let hex = n.toString(16);
    if (hex.length % 2 !== 0)
        hex = '0' + hex;
    return `0x${hex}`;
}
function rlpAddress(address) {
    if (!address)
        return '0x';
    return getAddress(address).toLowerCase();
}
function rlpAccessList(list = []) {
    return list.map(({ address, storageKeys = [] }) => [
        rlpAddress(address),
        storageKeys.map((k) => {
            const clean = k.replace(/^0x/, '').padStart(64, '0');
            return `0x${clean}`;
        }),
    ]);
}
export function compute0x53SenderDigest(tx) {
    const payload = toRlp([
        rlpUint(tx.chainId),
        rlpUint(tx.nonce),
        rlpUint(tx.maxPriorityFeePerGas),
        rlpUint(tx.maxFeePerGas),
        rlpUint(tx.gasLimit),
        rlpAddress(tx.to),
        rlpUint(tx.value ?? 0n),
        tx.data ?? '0x',
        rlpAccessList(tx.accessList),
        rlpAddress(tx.payer),
        tx.payerData ?? '0x',
    ]);
    return keccak256(concat([toHex(TX_TYPE_0X53, { size: 1 }), payload]));
}
/**
 * Signs a Pharos type 0x53 sponsored transaction for a contract payer.
 * Strips leading zeros from r/s scalars and uses yParity (0 or 1) to prevent TX_DECODE_FAILED.
 */
export async function sign0x53Transaction(privateKey, tx) {
    const payer = getAddress(tx.payer);
    if (payer === '0x0000000000000000000000000000000000000000') {
        throw new Error('payer must not be the zero address');
    }
    const normalizedKey = (privateKey.startsWith('0x') ? privateKey : `0x${privateKey}`);
    const account = privateKeyToAccount(normalizedKey);
    const payerData = (tx.payerData ?? '0x');
    const digest = compute0x53SenderDigest({ ...tx, payer, payerData });
    const sig = await sign({
        hash: digest,
        privateKey: normalizedKey,
    });
    const yParity = sig.yParity ?? (sig.v === 28n ? 1 : 0);
    const envelopeRlp = toRlp([
        rlpUint(tx.chainId),
        rlpUint(tx.nonce),
        rlpUint(tx.maxPriorityFeePerGas),
        rlpUint(tx.maxFeePerGas),
        rlpUint(tx.gasLimit),
        rlpAddress(tx.to),
        rlpUint(tx.value ?? 0n),
        tx.data ?? '0x',
        rlpAccessList(tx.accessList),
        rlpAddress(payer),
        payerData,
        rlpUint(yParity),
        rlpUint(sig.r),
        rlpUint(sig.s),
    ]);
    const raw = concat([toHex(TX_TYPE_0X53, { size: 1 }), envelopeRlp]);
    return {
        raw,
        hash: keccak256(raw),
        sender: account.address,
        payer,
        payerData,
        digest,
    };
}
