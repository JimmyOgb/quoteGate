import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  createPublicClient,
  createWalletClient,
  http,
  encodeFunctionData,
  decodeErrorResult,
  keccak256,
  toHex,
  toFunctionSelector,
  BaseError,
  ContractFunctionRevertedError,
} from "viem";
import { privateKeyToAccount, generatePrivateKey } from "viem/accounts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

function loadEnv() {
  const envPath = path.join(ROOT, ".env");
  const lines = fs.readFileSync(envPath, "utf8").split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq === -1) continue;
    const k = trimmed.slice(0, eq).trim();
    const v = trimmed.slice(eq + 1).trim();
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnv();

const RPC_URL = process.env.PHAROS_RPC_URL || "https://atlantic.dplabs-internal.com";
const EXPLORER_URL = process.env.NEXT_PUBLIC_EXPLORER_URL || "https://atlantic.pharosscan.xyz";
const CHAIN_ID = 688689;

const SPONSOR_ADDRESS = "0x817319F5dA8C69718Bf754a1E10afE57D1259dcb";
const VAULT_ADDRESS = "0x97c065459793BEEf93236e1A08B78394F491D2D5";

const pharosAtlantic = {
  id: CHAIN_ID,
  name: "Pharos Atlantic Testnet",
  nativeCurrency: { name: "PHRS", symbol: "PHRS", decimals: 18 },
  rpcUrls: { default: { http: [RPC_URL] } },
  blockExplorers: { default: { name: "PharosScan", url: EXPLORER_URL } },
};

const sponsorArtifact = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts/out/QuotaGateSponsor.sol/QuotaGateSponsor.json"), "utf8")
);
const vaultArtifact = JSON.parse(
  fs.readFileSync(path.join(ROOT, "contracts/out/RealFiReceiptVault.sol/RealFiReceiptVault.json"), "utf8")
);

const SPONSOR_ABI = sponsorArtifact.abi;
const VAULT_ABI = vaultArtifact.abi;

function normalizePk(pk) {
  return pk.startsWith("0x") ? pk : `0x${pk}`;
}

async function sendWithBuffer(publicClient, walletClient, params) {
  const est = await publicClient.estimateContractGas({
    ...params,
    account: walletClient.account,
  });
  const gasWithBuffer = (est * 120n) / 100n;
  const hash = await walletClient.writeContract({
    ...params,
    gas: gasWithBuffer,
  });
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error(`Transaction ${hash} reverted on-chain`);
  }
  return { hash, receipt, gasEstimated: est.toString(), gasSent: gasWithBuffer.toString() };
}

function extractRevert(err, abi) {
  if (err instanceof BaseError) {
    const revertErr = err.walk((e) => e instanceof ContractFunctionRevertedError);
    if (revertErr instanceof ContractFunctionRevertedError && revertErr.data) {
      return {
        errorName: revertErr.data.errorName,
        args: revertErr.data.args?.map((a) => (typeof a === "bigint" ? a.toString() : a)) ?? [],
        raw: revertErr.raw,
      };
    }
  }
  // Try regex for hex revert data 0x...
  const msg = err?.shortMessage || err?.message || String(err);
  const match = msg.match(/0x[0-9a-fA-F]{8,}/);
  if (match) {
    try {
      const decoded = decodeErrorResult({ abi, data: match[0] });
      return {
        errorName: decoded.errorName,
        args: decoded.args?.map((a) => (typeof a === "bigint" ? a.toString() : a)) ?? [],
        raw: match[0],
      };
    } catch {
      return { errorName: "UnknownRevert", args: [], raw: match[0], message: msg };
    }
  }
  return { errorName: "Revert", args: [], message: msg };
}

async function main() {
  const relayerAccount = privateKeyToAccount(normalizePk(process.env.RELAYER_PRIVATE_KEY));
  const demoUserAccount = privateKeyToAccount(normalizePk(process.env.DEMO_USER_PRIVATE_KEY));
  const sessionPk = generatePrivateKey();
  const sessionAccount = privateKeyToAccount(sessionPk);

  const publicClient = createPublicClient({ chain: pharosAtlantic, transport: http(RPC_URL) });
  const relayerWallet = createWalletClient({ account: relayerAccount, chain: pharosAtlantic, transport: http(RPC_URL) });

  const chainId = await publicClient.getChainId();
  if (chainId !== CHAIN_ID) throw new Error(`Expected chainId ${CHAIN_ID}, got ${chainId}`);

  const demoBalance = await publicClient.getBalance({ address: demoUserAccount.address });
  console.log(`Chain ID: ${chainId}`);
  console.log(`Relayer: ${relayerAccount.address}`);
  console.log(`Demo User (0-gas): ${demoUserAccount.address} | Balance: ${demoBalance.toString()} wei`);
  console.log(`Ephemeral Session Key: ${sessionAccount.address}`);

  if (demoBalance !== 0n) {
    throw new Error(`Demo user balance must be 0, got ${demoBalance}`);
  }

  // Ensure Default Policy #1 exists
  let policyCount = await publicClient.readContract({
    address: SPONSOR_ADDRESS,
    abi: SPONSOR_ABI,
    functionName: "policyCount",
  });

  let createPolicyTx = null;
  if (policyCount === 0n) {
    console.log("Creating Default Policy #1 on-chain...");
    const recSel = toFunctionSelector("recordReceipt(string,bytes32,string)");
    const badgeSel = toFunctionSelector("claimActionBadge(uint256)");
    const res = await sendWithBuffer(publicClient, relayerWallet, {
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "createPolicy",
      args: [3, 900_000n, 3600n, 350_000n, 10_000n, [VAULT_ADDRESS], [[recSel, badgeSel]]],
    });
    createPolicyTx = res.hash;
    console.log(`Default Policy #1 created: ${createPolicyTx}`);
    policyCount = await publicClient.readContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "policyCount",
    });
  }

  const policyId = 1n;
  const domain = {
    name: "QuotaGateSponsor",
    version: "1",
    chainId: BigInt(CHAIN_ID),
    verifyingContract: SPONSOR_ADDRESS,
  };

  // Proof 1: One-time activateSession by 0-gas Demo User
  const block = await publicClient.getBlock({ blockTag: "latest" });
  const now = block.timestamp;
  const expiry = now + 86400n;
  const deadline = now + 1800n;
  const nonce0 = await publicClient.readContract({
    address: SPONSOR_ADDRESS,
    abi: SPONSOR_ABI,
    functionName: "nonces",
    args: [policyId, demoUserAccount.address],
  });

  const activateSig = await demoUserAccount.signTypedData({
    domain,
    types: {
      ActivateSession: [
        { name: "policyId", type: "uint256" },
        { name: "user", type: "address" },
        { name: "sessionKey", type: "address" },
        { name: "expiry", type: "uint64" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "ActivateSession",
    message: {
      policyId,
      user: demoUserAccount.address,
      sessionKey: sessionAccount.address,
      expiry,
      nonce: nonce0,
      deadline,
    },
  });

  const p1 = await sendWithBuffer(publicClient, relayerWallet, {
    address: SPONSOR_ADDRESS,
    abi: SPONSOR_ABI,
    functionName: "activateSession",
    args: [policyId, demoUserAccount.address, sessionAccount.address, expiry, deadline, activateSig],
  });
  console.log(`Proof 1 (activateSession): ${p1.hash}`);

  // Proof 2: 3 consecutive executeSponsored calls signed by sessionKey
  const sponsoredTxs = [];
  const calls = [
    {
      label: "Gasless x402 Signal Receipt #1",
      gasLimit: 250_000n,
      data: encodeFunctionData({
        abi: VAULT_ABI,
        functionName: "recordReceipt",
        args: ["signal-pharos-btc-01", keccak256(toHex("x402-live-proof-1")), "Live Atlantic x402 receipt #1"],
      }),
    },
    {
      label: "Gasless Action Badge Claim",
      gasLimit: 200_000n,
      data: encodeFunctionData({
        abi: VAULT_ABI,
        functionName: "claimActionBadge",
        args: [1n],
      }),
    },
    {
      label: "Gasless x402 Signal Receipt #2",
      gasLimit: 250_000n,
      data: encodeFunctionData({
        abi: VAULT_ABI,
        functionName: "recordReceipt",
        args: ["signal-pharos-eth-02", keccak256(toHex("x402-live-proof-2")), "Live Atlantic x402 receipt #2"],
      }),
    },
  ];

  for (const c of calls) {
    const curNonce = await publicClient.readContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "nonces",
      args: [policyId, demoUserAccount.address],
    });
    const curBlock = await publicClient.getBlock({ blockTag: "latest" });
    const execDeadline = curBlock.timestamp + 1800n;

    const execSig = await sessionAccount.signTypedData({
      domain,
      types: {
        ExecuteSponsored: [
          { name: "policyId", type: "uint256" },
          { name: "user", type: "address" },
          { name: "target", type: "address" },
          { name: "dataHash", type: "bytes32" },
          { name: "gasLimit", type: "uint64" },
          { name: "nonce", type: "uint256" },
          { name: "deadline", type: "uint256" },
        ],
      },
      primaryType: "ExecuteSponsored",
      message: {
        policyId,
        user: demoUserAccount.address,
        target: VAULT_ADDRESS,
        dataHash: keccak256(c.data),
        gasLimit: c.gasLimit,
        nonce: curNonce,
        deadline: execDeadline,
      },
    });

    const res = await sendWithBuffer(publicClient, relayerWallet, {
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "executeSponsored",
      args: [policyId, demoUserAccount.address, VAULT_ADDRESS, c.data, c.gasLimit, execDeadline, execSig],
    });
    console.log(`Proof 2 (${c.label}): ${res.hash}`);
    sponsoredTxs.push({ label: c.label, txHash: res.hash, gasLimit: c.gasLimit.toString(), gasSent: res.gasSent });
  }

  const quotaAfter3 = await publicClient.readContract({
    address: SPONSOR_ADDRESS,
    abi: SPONSOR_ABI,
    functionName: "getQuotaStatus",
    args: [policyId, demoUserAccount.address],
  });
  const actionScore = await publicClient.readContract({
    address: VAULT_ABI ? VAULT_ADDRESS : VAULT_ADDRESS,
    abi: VAULT_ABI,
    functionName: "actionScores",
    args: [demoUserAccount.address],
  });

  console.log(`Quota Status after 3 calls: txUsed=${quotaAfter3[3]}/${quotaAfter3[4]}, gasUsed=${quotaAfter3[5]}/${quotaAfter3[6]}`);
  console.log(`Demo User Action Score on Vault (ERC-2771 _msgSender): ${actionScore}`);

  // Proof 3: 4th executeSponsored call -> TxQuotaExceeded(1, demoUser, 3, 3)
  const nonce4 = await publicClient.readContract({
    address: SPONSOR_ADDRESS,
    abi: SPONSOR_ABI,
    functionName: "nonces",
    args: [policyId, demoUserAccount.address],
  });
  const data4 = encodeFunctionData({
    abi: VAULT_ABI,
    functionName: "claimActionBadge",
    args: [99n],
  });
  const deadline4 = (await publicClient.getBlock({ blockTag: "latest" })).timestamp + 1800n;
  const sig4 = await sessionAccount.signTypedData({
    domain,
    types: {
      ExecuteSponsored: [
        { name: "policyId", type: "uint256" },
        { name: "user", type: "address" },
        { name: "target", type: "address" },
        { name: "dataHash", type: "bytes32" },
        { name: "gasLimit", type: "uint64" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "ExecuteSponsored",
    message: {
      policyId,
      user: demoUserAccount.address,
      target: VAULT_ADDRESS,
      dataHash: keccak256(data4),
      gasLimit: 200_000n,
      nonce: nonce4,
      deadline: deadline4,
    },
  });

  let quotaBreachProof = null;
  try {
    await publicClient.simulateContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "executeSponsored",
      args: [policyId, demoUserAccount.address, VAULT_ADDRESS, data4, 200_000n, deadline4, sig4],
      account: relayerAccount.address,
    });
    throw new Error("Expected TxQuotaExceeded revert, but call succeeded!");
  } catch (err) {
    quotaBreachProof = extractRevert(err, SPONSOR_ABI);
    console.log("Proof 3 (TxQuotaExceeded via live RPC eth_call):", JSON.stringify(quotaBreachProof));
  }

  // Also try forced-gas broadcast for on-chain reverted tx record if node accepts it
  let quotaBreachTxHash = null;
  try {
    const hash = await relayerWallet.writeContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "executeSponsored",
      args: [policyId, demoUserAccount.address, VAULT_ADDRESS, data4, 200_000n, deadline4, sig4],
      gas: 250_000n,
    });
    const r = await publicClient.waitForTransactionReceipt({ hash });
    quotaBreachTxHash = { hash, status: r.status };
    console.log("Proof 3 (On-chain reverted tx):", JSON.stringify(quotaBreachTxHash));
  } catch (err) {
    console.log("Proof 3 forced-gas broadcast rejected by RPC (expected if node simulates before mempool):", err?.shortMessage || err?.message);
  }

  // Proof 4: TargetNotAllowed on restrictedAdminAction()
  const restrictedData = encodeFunctionData({
    abi: VAULT_ABI,
    functionName: "restrictedAdminAction",
    args: [],
  });
  const sigRestricted = await sessionAccount.signTypedData({
    domain,
    types: {
      ExecuteSponsored: [
        { name: "policyId", type: "uint256" },
        { name: "user", type: "address" },
        { name: "target", type: "address" },
        { name: "dataHash", type: "bytes32" },
        { name: "gasLimit", type: "uint64" },
        { name: "nonce", type: "uint256" },
        { name: "deadline", type: "uint256" },
      ],
    },
    primaryType: "ExecuteSponsored",
    message: {
      policyId,
      user: demoUserAccount.address,
      target: VAULT_ADDRESS,
      dataHash: keccak256(restrictedData),
      gasLimit: 150_000n,
      nonce: nonce4,
      deadline: deadline4,
    },
  });

  let targetBreachProof = null;
  try {
    await publicClient.simulateContract({
      address: SPONSOR_ADDRESS,
      abi: SPONSOR_ABI,
      functionName: "executeSponsored",
      args: [policyId, demoUserAccount.address, VAULT_ADDRESS, restrictedData, 150_000n, deadline4, sigRestricted],
      account: relayerAccount.address,
    });
    throw new Error("Expected TargetNotAllowed revert, but call succeeded!");
  } catch (err) {
    targetBreachProof = extractRevert(err, SPONSOR_ABI);
    console.log("Proof 4 (TargetNotAllowed via live RPC eth_call):", JSON.stringify(targetBreachProof));
  }

  const deployments = {
    network: {
      name: "Pharos Atlantic Testnet",
      chainId: CHAIN_ID,
      rpcUrl: RPC_URL,
      explorerUrl: EXPLORER_URL,
    },
    contracts: {
      QuotaGateSponsor: {
        address: SPONSOR_ADDRESS,
        deployTxHash: "0xd5be4df49087ba78ad4261c3ee8ac7a9233ba83d5258d3551dc7a1fade7ff6d9",
        explorerUrl: `${EXPLORER_URL}/address/${SPONSOR_ADDRESS}`,
      },
      RealFiReceiptVault: {
        address: VAULT_ADDRESS,
        deployTxHash: "0x5887278c6e167b05b4b70f39616d9a6d8047a2756a19d13374466c0059a29673",
        explorerUrl: `${EXPLORER_URL}/address/${VAULT_ADDRESS}`,
      },
    },
    defaultPolicyId: "1",
    defaultPolicyTxHash: createPolicyTx,
    relayerAddress: relayerAccount.address,
    proofs: {
      demoUserAddress: demoUserAccount.address,
      demoUserBalanceWei: demoBalance.toString(),
      sessionKeyAddress: sessionAccount.address,
      activateSessionTxHash: p1.hash,
      sponsoredTxs,
      quotaAfter3Calls: {
        txUsed: quotaAfter3[3].toString(),
        txLimit: quotaAfter3[4].toString(),
        gasUsed: quotaAfter3[5].toString(),
        gasLimit: quotaAfter3[6].toString(),
        actionScoreOnVault: actionScore.toString(),
      },
      txQuotaExceededProof: {
        ...quotaBreachProof,
        forcedTx: quotaBreachTxHash,
      },
      targetNotAllowedProof: targetBreachProof,
      timestamp: new Date().toISOString(),
    },
  };

  const outJsonPath = path.join(ROOT, "web/src/lib/deployments.json");
  fs.mkdirSync(path.dirname(outJsonPath), { recursive: true });
  fs.writeFileSync(outJsonPath, JSON.stringify(deployments, null, 2));

  const proofsMd = `# QuotaGate Live On-Chain Proofs (Pharos Atlantic Testnet)

- **Chain:** Pharos Atlantic Testnet (\`688689\`)
- **RPC:** \`${RPC_URL}\`
- **QuotaGateSponsor:** [\`${SPONSOR_ADDRESS}\`](${EXPLORER_URL}/address/${SPONSOR_ADDRESS})
- **RealFiReceiptVault:** [\`${VAULT_ADDRESS}\`](${EXPLORER_URL}/address/${VAULT_ADDRESS})
- **Default Policy ID:** \`1\` (${createPolicyTx ? `[tx](${EXPLORER_URL}/tx/${createPolicyTx})` : "created on-chain"})
- **0-Gas Demo User:** \`${demoUserAccount.address}\` (Balance: \`0 PHRS\`)
- **Ephemeral Session Key:** \`${sessionAccount.address}\`

## Proof 1: One-Time Session Activation (1 EIP-712 Signature)
- **Tx Hash:** [\`${p1.hash}\`](${EXPLORER_URL}/tx/${p1.hash})

## Proof 2: 3 Consecutive Gasless Executions (0 Wallet Popups, 0 User Gas)
${sponsoredTxs.map((t, i) => `${i + 1}. **${t.label}** — [\`${t.txHash}\`](${EXPLORER_URL}/tx/${t.txHash}) (requested gasLimit: \`${t.gasLimit}\`)`).join("\n")}

- **On-Chain Quota After 3 Calls:** \`${quotaAfter3[3]}/${quotaAfter3[4]}\` txs, \`${quotaAfter3[5]}/${quotaAfter3[6]}\` gas
- **ERC-2771 Sender Preservation (\`RealFiReceiptVault.actionScores[demoUser]\`):** \`${actionScore}\`

## Proof 3: On-Chain \`TxQuotaExceeded\` Revert (Call #4)
- **Error:** \`${quotaBreachProof.errorName}(${(quotaBreachProof.args || []).join(", ")})\`
- **Raw Data:** \`${quotaBreachProof.raw || "N/A"}\`
${quotaBreachTxHash ? `- **On-Chain Reverted Tx:** [\`${quotaBreachTxHash.hash}\`](${EXPLORER_URL}/tx/${quotaBreachTxHash.hash}) (status: \`${quotaBreachTxHash.status}\`)` : ""}

## Proof 4: On-Chain \`TargetNotAllowed\` Revert (\`restrictedAdminAction()\`)
- **Error:** \`${targetBreachProof.errorName}(${(targetBreachProof.args || []).join(", ")})\`
- **Raw Data:** \`${targetBreachProof.raw || "N/A"}\`
`;

  fs.writeFileSync(path.join(ROOT, "PROOFS.md"), proofsMd);
  console.log("Saved web/src/lib/deployments.json and PROOFS.md!");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
