import { keccak256, parseAbi, toHex } from 'viem';
export const ATLANTIC_CONFIG = {
    name: 'Pharos Atlantic Testnet',
    version: 'v0.19.0',
    chainId: 688689,
    nativeSymbol: 'PROS',
    rpcUrl: 'https://atlantic.dplabs-internal.com',
    explorerUrl: 'https://atlantic.pharosscan.xyz',
};
export const ATLANTIC_CONTRACTS = {
    sponsorRegistry: '0x6971878d08a820dcd2ac83a879752788ade4f6c5',
    challengeSponsor: '0xfa219F1493D5ee63cEbC266327E40F0A299D431B',
    targetedSponsor: '0x78e4F60a08118F57b63f063bAC296cC38a4adA66',
    faucetSponsor: '0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356',
    referenceApp: '0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983',
};
export const KNOWN_SPONSORS = [
    {
        name: 'ChallengeSponsor',
        address: ATLANTIC_CONTRACTS.challengeSponsor,
        role: 'Per-sender upfront quota & target/selector policy',
    },
    {
        name: 'TargetedSponsor',
        address: ATLANTIC_CONTRACTS.targetedSponsor,
        role: 'Allowlisted target contract sponsor',
    },
    {
        name: 'FaucetSponsor',
        address: ATLANTIC_CONTRACTS.faucetSponsor,
        role: 'Small per-sender daily allowance sponsor',
    },
];
export const WILLPAY_SELECTOR = '0x1e0cf379';
export const TX_TYPE_0X53 = 0x53;
// Event topic0 hashes
export const TOPIC_QUOTA_RESERVED = keccak256(toHex('QuotaReserved(address,uint64,uint256,uint256)'));
export const TOPIC_QUOTA_SPONSORED = '0x7aeb3a6fc5527c1e9210b99d13a68b8456610b8d2d24aa64cf8ae060a911f372';
export const TOPIC_TARGETED_SPONSORED = '0xb0cea34ae7776e233b4853d167b84e1b3c2cf280c406f3686b704fe85a9cf47b';
export const CHALLENGE_DECISIONS = [
    'Approved',
    'Paused',
    'WrongChain',
    'SenderMismatch',
    'NotSingleCall',
    'WrongTarget',
    'NonZeroValue',
    'WrongSelector',
    'GasLimitTooHigh',
    'InsufficientBudget',
];
export const SPONSOR_REGISTRY_ABI = parseAbi([
    'function lockedBalanceOf(address sponsor) view returns (uint256)',
    'function maxGasPriceOf(address sponsor) view returns (uint256)',
    'function withdrawalOf(address sponsor) view returns (uint256 amount, uint256 readyBlock)',
    'function getWithdrawDelayBlocks() view returns (uint256)',
]);
export const ISPONSOR_ABI = parseAbi([
    'function willPay((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) returns (bool)',
]);
export const CHALLENGE_SPONSOR_ABI = parseAbi([
    'function remainingBudgetWei(address account) view returns (uint256)',
    'function granted(address account) view returns (bool)',
    'function paused() view returns (bool)',
    'function allowedTarget() view returns (address)',
    'function allowedSelector() view returns (bytes4)',
    'function maxGasLimitPerTx() view returns (uint64)',
    'function checkPayment((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 effectivePriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) view returns (uint8 decision, uint256 reserveWei, uint256 remainingWei)',
]);
export const REFERENCE_APP_ABI = parseAbi([
    'error ZeroInput()',
    'function run(uint256 input) external pure returns (uint256)',
    'function ping() external pure returns (bool)',
]);
