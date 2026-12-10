#!/usr/bin/env node
import { encodeFunctionData } from 'viem';
import { ATLANTIC_CONTRACTS, KNOWN_SPONSORS, REFERENCE_APP_ABI, inspect0x53Receipt, monitorAllKnownSponsors, monitorSponsorPool, preflight0x53, serializeJson, } from './index.js';
function getFlag(args, name) {
    const idx = args.indexOf(name);
    if (idx === -1 || idx + 1 >= args.length)
        return undefined;
    return args[idx + 1];
}
function hasFlag(args, name) {
    return args.includes(name);
}
function printHelp() {
    console.log(`
QuotaGate Guard CLI (@quotagate/guard) — Pharos Atlantic 0x53 Preflight, Forensics & Pool Monitor

Usage:
  quotagate preflight --sender <addr> --to <addr> [--data <hex> | --run <n>] [--payer <addr>] [--gas-limit <n>] [--json]
  quotagate inspect <txHash> [--json]
  quotagate monitor [sponsorAddress | all | challenge | targeted | faucet] [--json]
  `);
}
async function main() {
    const args = process.argv.slice(2);
    const cmd = args[0];
    const jsonMode = hasFlag(args, '--json');
    if (!cmd || cmd === '--help' || cmd === '-h') {
        printHelp();
        process.exit(0);
    }
    if (cmd === 'preflight') {
        const sender = getFlag(args, '--sender');
        const to = (getFlag(args, '--to') ?? ATLANTIC_CONTRACTS.referenceApp);
        const payer = (getFlag(args, '--payer') ?? ATLANTIC_CONTRACTS.challengeSponsor);
        const runArg = getFlag(args, '--run');
        let data = getFlag(args, '--data');
        if (!data && runArg !== undefined) {
            data = encodeFunctionData({
                abi: REFERENCE_APP_ABI,
                functionName: 'run',
                args: [BigInt(runArg)],
            });
        }
        if (!sender) {
            console.error('Missing --sender <address>');
            process.exit(1);
        }
        const gasLimitStr = getFlag(args, '--gas-limit');
        const result = await preflight0x53({
            sender,
            to,
            payer,
            data: data ?? '0x',
            gasLimit: gasLimitStr ? BigInt(gasLimitStr) : undefined,
        });
        if (jsonMode) {
            console.log(serializeJson(result));
        }
        else {
            console.log(`[${result.verdict}] (${result.reasonCode}) ${result.summary}`);
            for (const s of result.stages) {
                console.log(`  Stage ${s.stage} [${s.passed ? 'PASS' : 'FAIL'}] ${s.name}: ${s.detail}`);
            }
            console.log(`  Gas Plan: est=${result.gasPlan.estimatedGas ?? 'n/a'} | rec=${result.gasPlan.recommendedGas} | effective=${result.gasPlan.effectiveGasLimit} | upfront=${result.gasPlan.upfrontReservePros} PROS`);
        }
        process.exit(result.verdict === 'ALLOW' ? 0 : 2);
    }
    if (cmd === 'inspect') {
        const txHash = args[1];
        if (!txHash || !txHash.startsWith('0x')) {
            console.error('Usage: quotagate inspect <txHash> [--json]');
            process.exit(1);
        }
        const result = await inspect0x53Receipt(txHash);
        if (jsonMode) {
            console.log(serializeJson(result));
        }
        else {
            console.log(`Tx: ${result.txHash}`);
            console.log(`Classification: ${result.classification}`);
            console.log(`Type: ${result.type} | Status: ${result.status} | Block: ${result.blockNumber}`);
            console.log(`Sender: ${result.sender} | Payer: ${result.payer}`);
            console.log(`Gas Used: ${result.gasUsed} @ ${result.effectiveGasPriceGwei} gwei = ${result.actualGasFeePros} PROS`);
            console.log(`Sender Balance Delta: ${result.senderDeltaPros ?? 'n/a'} PROS (${result.senderDeltaSource})`);
            console.log(`Fee Bearer: ${result.feeBearer}`);
            console.log(`QuotaReserved Log: ${result.quotaReservedLogFound}`);
            console.log(`Explanation: ${result.explanation}`);
            console.log(`Explorer: ${result.explorerUrl}`);
        }
        return;
    }
    if (cmd === 'monitor') {
        const target = (args[1] && !args[1].startsWith('--') ? args[1] : 'all').toLowerCase();
        if (target === 'all') {
            const pools = await monitorAllKnownSponsors();
            if (jsonMode) {
                console.log(serializeJson(pools));
            }
            else {
                for (const p of pools) {
                    console.log(`[${p.health}] ${p.name} (${p.sponsor}) | Locked: ${p.lockedBalancePros} PROS | MaxGasPrice: ${p.maxGasPriceGwei} gwei | Block: ${p.blockNumber}`);
                }
            }
            return;
        }
        const alias = KNOWN_SPONSORS.find((s) => s.name.toLowerCase().startsWith(target));
        const addr = (alias ? alias.address : target);
        const pool = await monitorSponsorPool(addr, { name: alias?.name, role: alias?.role });
        if (jsonMode) {
            console.log(serializeJson(pool));
        }
        else {
            console.log(`[${pool.health}] ${pool.name ?? pool.sponsor} | Locked: ${pool.lockedBalancePros} PROS | MaxGasPrice: ${pool.maxGasPriceGwei} gwei | PendingExit: ${pool.pendingWithdrawPros} PROS`);
        }
        return;
    }
    console.error(`Unknown command: ${cmd}`);
    printHelp();
    process.exit(1);
}
main().catch((err) => {
    console.error('Error:', err instanceof Error ? err.message : err);
    process.exit(1);
});
