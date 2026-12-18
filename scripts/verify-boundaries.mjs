import fs from 'node:fs';
import path from 'node:path';
import {
  decodeFunctionResult,
  encodeFunctionData,
  formatEther,
  getAddress,
  parseAbi,
  toHex,
} from 'viem';
import { privateKeyToAccount } from 'viem/accounts';
import {
  ATLANTIC_CONFIG,
  ATLANTIC_CONTRACTS,
  PharosRpcClient,
  REFERENCE_APP_ABI,
  inspect0x53Receipt,
  monitorAllKnownSponsors,
  preflight0x53,
  serializeJson,
  sign0x53Transaction,
} from '../packages/guard/dist/index.js';

const FAUCET_ABI = parseAbi([
  'function allowanceOf(address user) view returns (uint256 remainingWei, uint256 periodId)',
]);
const CHALLENGE_ABI = parseAbi([
  'function remainingBudgetWei(address account) view returns (uint256)',
  'function granted(address account) view returns (bool)',
]);

function loadEnv(filePath) {
  const raw = fs.readFileSync(filePath, 'utf8');
  const out = {};
  for (const line of raw.split(/\r?\n/)) {
    const t = line.trim();
    if (!t || t.startsWith('#')) continue;
    const i = t.indexOf('=');
    if (i > 0) out[t.slice(0, i).trim()] = t.slice(i + 1).trim();
  }
  return out;
}

async function captureAccountSnapshot(rpc, address, blockTag = 'latest') {
  const addr = getAddress(address);
  const [balHex, nonceHex, csRemRaw, csGrantedRaw, faucetRaw] = await Promise.all([
    rpc.call('eth_getBalance', [addr, blockTag]),
    rpc.call('eth_getTransactionCount', [addr, blockTag]),
    rpc.call('eth_call', [
      {
        to: ATLANTIC_CONTRACTS.challengeSponsor,
        data: encodeFunctionData({
          abi: CHALLENGE_ABI,
          functionName: 'remainingBudgetWei',
          args: [addr],
        }),
      },
      blockTag,
    ]),
    rpc.call('eth_call', [
      {
        to: ATLANTIC_CONTRACTS.challengeSponsor,
        data: encodeFunctionData({
          abi: CHALLENGE_ABI,
          functionName: 'granted',
          args: [addr],
        }),
      },
      blockTag,
    ]),
    rpc.call('eth_call', [
      {
        to: ATLANTIC_CONTRACTS.faucetSponsor,
        data: encodeFunctionData({
          abi: FAUCET_ABI,
          functionName: 'allowanceOf',
          args: [addr],
        }),
      },
      blockTag,
    ]),
  ]);

  const csRemainingWei = decodeFunctionResult({
    abi: CHALLENGE_ABI,
    functionName: 'remainingBudgetWei',
    data: csRemRaw,
  });
  const csGranted = decodeFunctionResult({
    abi: CHALLENGE_ABI,
    functionName: 'granted',
    data: csGrantedRaw,
  });
  const [faucetRemainingWei, faucetPeriodId] = decodeFunctionResult({
    abi: FAUCET_ABI,
    functionName: 'allowanceOf',
    data: faucetRaw,
  });

  return {
    address: addr,
    balanceWei: BigInt(balHex),
    balancePros: formatEther(BigInt(balHex)),
    nonce: BigInt(nonceHex),
    challengeSponsorGranted: csGranted,
    challengeSponsorRemainingWei: csRemainingWei,
    challengeSponsorRemainingPros: formatEther(csRemainingWei),
    faucetSponsorRemainingWei: faucetRemainingWei,
    faucetSponsorRemainingPros: formatEther(faucetRemainingWei),
    faucetPeriodId,
  };
}

async function waitForReceipt(rpc, txHash, timeoutMs = 90_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const receipt = await rpc.call('eth_getTransactionReceipt', [txHash]);
    if (receipt) return receipt;
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for receipt: ${txHash}`);
}

async function broadcast0x53(rpc, privateKey, txParams) {
  const signed = await sign0x53Transaction(privateKey, txParams);
  const hash = await rpc.call('eth_sendRawTransaction', [signed.raw]);
  const receipt = await waitForReceipt(rpc, hash);
  return { hash, receipt };
}

async function main() {
  const envPath = path.resolve(process.cwd(), 'cohort_109.env');
  const env = loadEnv(envPath);
  const normalizeKey = (k) => (k.startsWith('0x') ? k : `0x${k}`);

  const keyA = normalizeKey(env.PRIVATE_KEY_A);
  const keyB = normalizeKey(env.PRIVATE_KEY_B);
  const keyC = normalizeKey(env.PRIVATE_KEY_C);

  const addrA = privateKeyToAccount(keyA).address;
  const addrB = privateKeyToAccount(keyB).address;
  const addrC = privateKeyToAccount(keyC).address;

  const rpc = new PharosRpcClient(ATLANTIC_CONFIG.rpcUrl);

  // 1. Initial Snapshots
  const startBlock = BigInt(await rpc.call('eth_blockNumber', []));
  const startTag = toHex(startBlock);
  const [snapA0, snapB0, snapC0, pools0] = await Promise.all([
    captureAccountSnapshot(rpc, addrA, startTag),
    captureAccountSnapshot(rpc, addrB, startTag),
    captureAccountSnapshot(rpc, addrC, startTag),
    monitorAllKnownSponsors(),
  ]);

  console.log(`Initial snapshot at block ${startBlock}:`);
  console.log(`  A (${addrA}): ${snapA0.balancePros} PROS | CS=${snapA0.challengeSponsorRemainingPros} | Faucet=${snapA0.faucetSponsorRemainingPros}`);
  console.log(`  B (${addrB}): ${snapB0.balancePros} PROS | CS=${snapB0.challengeSponsorRemainingPros} | Faucet=${snapB0.faucetSponsorRemainingPros}`);
  console.log(`  C (${addrC}): ${snapC0.balancePros} PROS | CS=${snapC0.challengeSponsorRemainingPros} | Faucet=${snapC0.faucetSponsorRemainingPros}`);

  const run1Data = encodeFunctionData({
    abi: REFERENCE_APP_ABI,
    functionName: 'run',
    args: [1n],
  });
  const run0Data = encodeFunctionData({
    abi: REFERENCE_APP_ABI,
    functionName: 'run',
    args: [0n],
  });
  const gasPrice = BigInt(await rpc.call('eth_gasPrice', []));
  const maxFeePerGas = gasPrice > 1_000_000_000n ? gasPrice : 1_000_000_000n;

  // 2. Boundary 1: Account C Unauthorized / Zero-Budget Decline on ChallengeSponsor
  console.log('\n--- Boundary 1: Account C Unauthorized Probe (ChallengeSponsor) ---');
  const preflightC = await preflight0x53({
    sender: addrC,
    to: ATLANTIC_CONTRACTS.referenceApp,
    data: run1Data,
    payer: ATLANTIC_CONTRACTS.challengeSponsor,
  });
  console.log(`Preflight C: ${preflightC.verdict} (${preflightC.reasonCode})`);

  const cBefore = await captureAccountSnapshot(rpc, addrC);
  const { hash: txHashC } = await broadcast0x53(rpc, keyC, {
    chainId: ATLANTIC_CONFIG.chainId,
    nonce: cBefore.nonce,
    maxPriorityFeePerGas: 0n,
    maxFeePerGas,
    gasLimit: 95_000n,
    to: ATLANTIC_CONTRACTS.referenceApp,
    value: 0n,
    data: run1Data,
    payer: ATLANTIC_CONTRACTS.challengeSponsor,
    payerData: '0x',
  });
  const cAfter = await captureAccountSnapshot(rpc, addrC);
  const forensicsC = await inspect0x53Receipt(txHashC, {
    senderBalanceBeforeWei: cBefore.balanceWei,
    senderBalanceAfterWei: cAfter.balanceWei,
  });
  console.log(`Tx C: ${txHashC} -> ${forensicsC.classification} | senderDelta=${forensicsC.senderDeltaPros} PROS`);

  // Preflight Bloat & Disallowed Target checks for Account A
  const preflightBloat = await preflight0x53({
    sender: addrA,
    to: ATLANTIC_CONTRACTS.referenceApp,
    data: run1Data,
    payer: ATLANTIC_CONTRACTS.challengeSponsor,
    gasLimit: 900_000n,
  });
  console.log(`Preflight Bloat: ${preflightBloat.verdict} (${preflightBloat.reasonCode})`);

  // 3. Boundary 2: Account A Revert Burn Prevention (Preflight BLOCK vs --override-preflight On-Chain)
  console.log('\n--- Boundary 2: Account A Revert Burn Prevention (ChallengeSponsor) ---');
  const preflightARevert = await preflight0x53({
    sender: addrA,
    to: ATLANTIC_CONTRACTS.referenceApp,
    data: run0Data,
    payer: ATLANTIC_CONTRACTS.challengeSponsor,
  });
  console.log(`Preflight A run(0): ${preflightARevert.verdict} (${preflightARevert.reasonCode})`);

  const aBefore = await captureAccountSnapshot(rpc, addrA);
  const { hash: txHashA } = await broadcast0x53(rpc, keyA, {
    chainId: ATLANTIC_CONFIG.chainId,
    nonce: aBefore.nonce,
    maxPriorityFeePerGas: 0n,
    maxFeePerGas,
    gasLimit: 110_000n,
    to: ATLANTIC_CONTRACTS.referenceApp,
    value: 0n,
    data: run0Data,
    payer: ATLANTIC_CONTRACTS.challengeSponsor,
    payerData: '0x',
  });
  const aAfter = await captureAccountSnapshot(rpc, addrA);
  const forensicsA = await inspect0x53Receipt(txHashA, {
    senderBalanceBeforeWei: aBefore.balanceWei,
    senderBalanceAfterWei: aAfter.balanceWei,
  });
  console.log(`Tx A (--override-preflight): ${txHashA} -> ${forensicsA.classification} | senderDelta=${forensicsA.senderDeltaPros} PROS | challengeDelta=${formatEther(aAfter.challengeSponsorRemainingWei - aBefore.challengeSponsorRemainingWei)} PROS`);

  // 4. Mandatory Account B Control Transaction (Clean ALLOW + On-Chain Success)
  console.log('\n--- Mandatory Account B Control Tx (ChallengeSponsor) ---');
  const preflightB = await preflight0x53({
    sender: addrB,
    to: ATLANTIC_CONTRACTS.referenceApp,
    data: run1Data,
    payer: ATLANTIC_CONTRACTS.challengeSponsor,
  });
  console.log(`Preflight B run(1): ${preflightB.verdict} (${preflightB.reasonCode})`);
  if (preflightB.verdict !== 'ALLOW') {
    throw new Error(`Account B preflight unexpectedly blocked: ${preflightB.summary}`);
  }

  const bBefore = await captureAccountSnapshot(rpc, addrB);
  const { hash: txHashB } = await broadcast0x53(rpc, keyB, {
    chainId: ATLANTIC_CONFIG.chainId,
    nonce: bBefore.nonce,
    maxPriorityFeePerGas: 0n,
    maxFeePerGas,
    gasLimit: preflightB.gasPlan.effectiveGasLimit,
    to: ATLANTIC_CONTRACTS.referenceApp,
    value: 0n,
    data: run1Data,
    payer: ATLANTIC_CONTRACTS.challengeSponsor,
    payerData: '0x',
  });
  const bAfter = await captureAccountSnapshot(rpc, addrB);
  const forensicsB = await inspect0x53Receipt(txHashB, {
    senderBalanceBeforeWei: bBefore.balanceWei,
    senderBalanceAfterWei: bAfter.balanceWei,
  });
  console.log(`Tx B (Control): ${txHashB} -> ${forensicsB.classification} | senderDelta=${forensicsB.senderDeltaPros} PROS | challengeDelta=${formatEther(bAfter.challengeSponsorRemainingWei - bBefore.challengeSponsorRemainingWei)} PROS`);

  // 5. Final Snapshots
  const endBlock = BigInt(await rpc.call('eth_blockNumber', []));
  const endTag = toHex(endBlock);
  const [snapA1, snapB1, snapC1, pools1] = await Promise.all([
    captureAccountSnapshot(rpc, addrA, endTag),
    captureAccountSnapshot(rpc, addrB, endTag),
    captureAccountSnapshot(rpc, addrC, endTag),
    monitorAllKnownSponsors(),
  ]);

  const evidence = {
    generatedAt: new Date().toISOString(),
    network: ATLANTIC_CONFIG,
    contracts: ATLANTIC_CONTRACTS,
    initialSnapshot: {
      blockNumber: startBlock,
      accounts: { A: snapA0, B: snapB0, C: snapC0 },
      pools: pools0,
    },
    finalSnapshot: {
      blockNumber: endBlock,
      accounts: { A: snapA1, B: snapB1, C: snapC1 },
      pools: pools1,
    },
    boundaries: {
      boundary1_accountC_decline: {
        preflight: preflightC,
        before: cBefore,
        after: cAfter,
        forensics: forensicsC,
      },
      boundary1_gasBloat_preflight: preflightBloat,
      boundary2_accountA_revertBurn: {
        preflight: preflightARevert,
        before: aBefore,
        after: aAfter,
        forensics: forensicsA,
        challengeQuotaDeltaWei: aAfter.challengeSponsorRemainingWei - aBefore.challengeSponsorRemainingWei,
      },
      control_accountB_success: {
        preflight: preflightB,
        before: bBefore,
        after: bAfter,
        forensics: forensicsB,
        challengeQuotaDeltaWei: bAfter.challengeSponsorRemainingWei - bBefore.challengeSponsorRemainingWei,
      },
    },
  };

  fs.mkdirSync(path.resolve(process.cwd(), 'evidence'), { recursive: true });
  const outPath = path.resolve(process.cwd(), 'evidence/boundary-verification.json');
  fs.writeFileSync(outPath, serializeJson(evidence));
  console.log(`\nSaved clean evidence (zero secrets) to ${outPath}`);
}

main().catch((err) => {
  console.error('Verification failed:', err);
  process.exit(1);
});
