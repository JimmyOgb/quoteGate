import { decodeFunctionResult, encodeFunctionData, formatEther, formatGwei, getAddress, parseEther, parseGwei, toHex, } from 'viem';
import { ATLANTIC_CONFIG, ATLANTIC_CONTRACTS, CHALLENGE_DECISIONS, CHALLENGE_SPONSOR_ABI, ISPONSOR_ABI, } from './constants.js';
import { monitorSponsorPool } from './monitor.js';
import { PharosRpcClient } from './rpc.js';
function decodeKnownRevert(errMsg) {
    if (errMsg.includes('0x7c946ed7') || errMsg.toLowerCase().includes('zeroinput')) {
        return 'ZeroInput() [0x7c946ed7]';
    }
    return errMsg.slice(0, 220);
}
export async function preflight0x53(input) {
    const rpc = new PharosRpcClient(input.rpcUrl ?? ATLANTIC_CONFIG.rpcUrl);
    const chainId = BigInt(input.chainId ?? ATLANTIC_CONFIG.chainId);
    const sender = getAddress(input.sender);
    const to = getAddress(input.to);
    const payer = getAddress(input.payer ?? ATLANTIC_CONTRACTS.challengeSponsor);
    const data = (input.data ?? '0x');
    const value = input.value ?? 0n;
    const payerData = (input.payerData ?? '0x');
    const minPoolWatermarkWei = input.minPoolWatermarkWei ?? parseEther('0.5');
    const maxAllowedGasLimit = input.maxAllowedGasLimit ?? 500000n;
    const bufferBps = input.bufferBps ?? 12000n; // +20%
    const bloatMultiplierBps = input.bloatMultiplierBps ?? 25000n; // 2.5x recommendedGas
    const stages = [];
    // Fetch sender activation, gas price, and pool status in parallel
    const [latestNonceHex, pendingNonceHex, balanceHex, gasPriceHex, poolStatus] = await Promise.all([
        rpc.call('eth_getTransactionCount', [sender, 'latest']),
        rpc.call('eth_getTransactionCount', [sender, 'pending']),
        rpc.call('eth_getBalance', [sender, 'latest']),
        rpc.call('eth_gasPrice', []),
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
    const isChallengeSponsor = payer.toLowerCase() === ATLANTIC_CONTRACTS.challengeSponsor.toLowerCase();
    const makeBlockedResult = (reasonCode, blockedAtStage, summary, savedQuotaBurn, gasPlan, policyPreview) => ({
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
        return makeBlockedResult('SENDER_NOT_ACTIVATED', 1, `Blocked: sender ${sender} is not activated on Atlantic Testnet.`, false, {
            estimatedGas: null,
            recommendedGas: 150000n,
            effectiveGasLimit: input.gasLimit ?? 150000n,
            maxFeePerGas,
            maxPriorityFeePerGas,
            upfrontReserveWei: (input.gasLimit ?? 150000n) * maxFeePerGas,
            upfrontReservePros: formatEther((input.gasLimit ?? 150000n) * maxFeePerGas),
            bloatRatio: null,
        }, null);
    }
    if (poolStatus.pendingWithdrawWei > 0n) {
        stages.push({
            stage: 1,
            name: 'Account Activation & Pool Health',
            passed: false,
            reasonCode: 'SPONSOR_EXIT_PENDING',
            detail: `Sponsor ${payer} has a pending registry withdrawal (${poolStatus.pendingWithdrawPros} PROS).`,
        });
        return makeBlockedResult('SPONSOR_EXIT_PENDING', 1, `Blocked: sponsor ${payer} has an active SponsorRegistry exit.`, false, {
            estimatedGas: null,
            recommendedGas: 150000n,
            effectiveGasLimit: input.gasLimit ?? 150000n,
            maxFeePerGas,
            maxPriorityFeePerGas,
            upfrontReserveWei: (input.gasLimit ?? 150000n) * maxFeePerGas,
            upfrontReservePros: formatEther((input.gasLimit ?? 150000n) * maxFeePerGas),
            bloatRatio: null,
        }, null);
    }
    if (!poolStatus.aboveWaterLevel) {
        stages.push({
            stage: 1,
            name: 'Account Activation & Pool Health',
            passed: false,
            reasonCode: 'POOL_BELOW_WATER_LEVEL',
            detail: `Sponsor locked balance ${poolStatus.lockedBalancePros} PROS is below watermark ${poolStatus.waterLevelThresholdPros} PROS.`,
        });
        return makeBlockedResult('POOL_BELOW_WATER_LEVEL', 1, `Blocked: sponsor pool (${poolStatus.lockedBalancePros} PROS) is below watermark (${poolStatus.waterLevelThresholdPros} PROS).`, false, {
            estimatedGas: null,
            recommendedGas: 150000n,
            effectiveGasLimit: input.gasLimit ?? 150000n,
            maxFeePerGas,
            maxPriorityFeePerGas,
            upfrontReserveWei: (input.gasLimit ?? 150000n) * maxFeePerGas,
            upfrontReservePros: formatEther((input.gasLimit ?? 150000n) * maxFeePerGas),
            bloatRatio: null,
        }, null);
    }
    if (poolStatus.maxGasPriceWei > 0n && maxFeePerGas > poolStatus.maxGasPriceWei) {
        stages.push({
            stage: 1,
            name: 'Account Activation & Pool Health',
            passed: false,
            reasonCode: 'GAS_PRICE_EXCEEDS_SPONSOR_CAP',
            detail: `maxFeePerGas (${formatGwei(maxFeePerGas)} gwei) exceeds sponsor cap (${poolStatus.maxGasPriceGwei} gwei).`,
        });
        return makeBlockedResult('GAS_PRICE_EXCEEDS_SPONSOR_CAP', 1, `Blocked: tx maxFeePerGas exceeds sponsor registry cap (${poolStatus.maxGasPriceGwei} gwei).`, false, {
            estimatedGas: null,
            recommendedGas: 150000n,
            effectiveGasLimit: input.gasLimit ?? 150000n,
            maxFeePerGas,
            maxPriorityFeePerGas,
            upfrontReserveWei: (input.gasLimit ?? 150000n) * maxFeePerGas,
            upfrontReservePros: formatEther((input.gasLimit ?? 150000n) * maxFeePerGas),
            bloatRatio: null,
        }, null);
    }
    stages.push({
        stage: 1,
        name: 'Account Activation & Pool Health',
        passed: true,
        detail: `Sender activated (nonce=${latestNonce}). Pool healthy (${poolStatus.lockedBalancePros} PROS locked, cap ${poolStatus.maxGasPriceGwei} gwei).`,
    });
    // --- STAGE 2: Target Revert Simulation (eth_call) ---
    const simGas = input.gasLimit ?? poolStatus.challengePolicy?.maxGasLimitPerTx ?? 200000n;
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
    }
    catch (err) {
        const errMsg = err instanceof Error ? err.message : String(err);
        const decoded = decodeKnownRevert(errMsg);
        stages.push({
            stage: 2,
            name: 'Target Revert Simulation (eth_call)',
            passed: false,
            reasonCode: 'TARGET_REVERT_WILL_BURN_QUOTA',
            detail: `Target call reverted: ${decoded}. Broadcasting 0x53 would still pass willPay and burn quota!`,
        });
        return makeBlockedResult('TARGET_REVERT_WILL_BURN_QUOTA', 2, `Blocked before signing: target reverted with ${decoded}. Saved sponsor quota & gas burn.`, true, {
            estimatedGas: null,
            recommendedGas: 150000n,
            effectiveGasLimit: simGas,
            maxFeePerGas,
            maxPriorityFeePerGas,
            upfrontReserveWei: simGas * maxFeePerGas,
            upfrontReservePros: formatEther(simGas * maxFeePerGas),
            bloatRatio: null,
        }, null);
    }
    // --- STAGE 3: Pharos Upfront gasLimit Sizing Guard ---
    let estimatedGas = null;
    try {
        const estHex = await rpc.call('eth_estimateGas', [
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
    }
    catch {
        // Fallback to plain target eth_estimateGas + 25k willPay overhead if sponsor-aware estimate fails
        try {
            const plainEstHex = await rpc.call('eth_estimateGas', [
                { from: sender, to, data, value: toHex(value) },
                'latest',
            ]);
            estimatedGas = BigInt(plainEstHex) + 25000n;
        }
        catch {
            estimatedGas = null;
        }
    }
    const recommendedGas = estimatedGas
        ? (estimatedGas * bufferBps + 9999n) / 10000n
        : 150000n;
    const effectiveGasLimit = input.gasLimit ?? recommendedGas;
    const upfrontReserveWei = effectiveGasLimit * maxFeePerGas;
    const bloatRatio = estimatedGas && recommendedGas > 0n
        ? Number((effectiveGasLimit * 100n) / recommendedGas) / 100
        : null;
    const gasPlan = {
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
    const bloatCeiling = (recommendedGas * bloatMultiplierBps) / 10000n;
    if (effectiveGasLimit > effectiveCap ||
        (input.gasLimit !== undefined && estimatedGas !== null && effectiveGasLimit > bloatCeiling)) {
        stages.push({
            stage: 3,
            name: 'Pharos Upfront gasLimit Sizing Guard',
            passed: false,
            reasonCode: 'GAS_LIMIT_BLOAT',
            detail: `Requested gasLimit (${effectiveGasLimit}) exceeds safe cap (${effectiveCap}) or >2.5x recommended (${recommendedGas}), locking ${formatEther(upfrontReserveWei)} PROS upfront.`,
        });
        return makeBlockedResult('GAS_LIMIT_BLOAT', 3, `Blocked: gasLimit ${effectiveGasLimit} is bloated (recommended ${recommendedGas}, cap ${effectiveCap}).`, true, gasPlan, null);
    }
    // Check ChallengeSponsor remainingBudgetWei if applicable
    let senderRemainingBudgetWei;
    if (isChallengeSponsor) {
        try {
            const remRaw = await rpc.call('eth_call', [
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
                data: remRaw,
            });
            senderRemainingBudgetWei = budget;
            if (budget === 0n || budget < upfrontReserveWei) {
                stages.push({
                    stage: 3,
                    name: 'Pharos Upfront gasLimit Sizing Guard',
                    passed: false,
                    reasonCode: 'INSUFFICIENT_SENDER_BUDGET',
                    detail: `Sender remainingBudgetWei (${formatEther(budget)} PROS) is insufficient for upfront reserve (${formatEther(upfrontReserveWei)} PROS).`,
                });
                return makeBlockedResult('INSUFFICIENT_SENDER_BUDGET', 3, `Blocked: sender budget (${formatEther(budget)} PROS) < upfront reserve (${formatEther(upfrontReserveWei)} PROS).`, false, gasPlan, {
                    source: 'ChallengeSponsor.checkPayment',
                    approved: false,
                    decisionName: 'InsufficientBudget',
                    reserveWei: upfrontReserveWei,
                    senderRemainingBudgetWei: budget,
                    senderRemainingBudgetPros: formatEther(budget),
                });
            }
        }
        catch {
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
    let policyPreview;
    if (isChallengeSponsor) {
        const raw = await rpc.call('eth_call', [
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
            data: raw,
        });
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
    }
    else {
        try {
            const raw = await rpc.call('eth_call', [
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
                data: raw,
            });
            policyPreview = {
                source: 'ISponsor.willPay',
                approved,
                decisionName: approved ? 'Approved' : 'Declined',
            };
        }
        catch {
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
        return makeBlockedResult('SPONSOR_POLICY_DECLINED', 4, `Blocked: ${policyPreview.source} returned ${policyPreview.decisionName}.`, false, gasPlan, policyPreview);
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
