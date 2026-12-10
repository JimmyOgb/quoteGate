import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { encodeAbiParameters, encodeFunctionData, parseEther, toFunctionSelector, toHex } from 'viem';
import { ATLANTIC_CONTRACTS, REFERENCE_APP_ABI, compute0x53SenderDigest, preflight0x53, rlpUint, sign0x53Transaction, } from '../index.js';
const TEST_KEY = '0x0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';
const ACCOUNT_A = '0xf19C2a0b57c1fe8D6Db8B49BB748EC8dfc79b420';
const ACCOUNT_B = '0x927674743b28ABa55cE842e9d8161BBdd125bA07';
const ACCOUNT_C = '0x0213AF6B94Edc83c6f6d4d7828BdB9dd248fee64';
function startMockRpc() {
    const server = http.createServer((req, res) => {
        let body = '';
        req.on('data', (c) => (body += c));
        req.on('end', () => {
            const { id, method, params } = JSON.parse(body);
            const reply = (result) => {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ jsonrpc: '2.0', id, result }));
            };
            const fail = (message) => {
                res.writeHead(200, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ jsonrpc: '2.0', id, error: { code: -32000, message } }));
            };
            if (method === 'eth_blockNumber')
                return reply('0x20b5000');
            if (method === 'eth_gasPrice')
                return reply(toHex(1000000000n));
            if (method === 'eth_getTransactionCount')
                return reply('0x1');
            if (method === 'eth_getBalance')
                return reply(toHex(parseEther('0.02')));
            if (method === 'eth_estimateGas')
                return reply(toHex(54022n));
            if (method === 'eth_call') {
                const callObj = params[0] || {};
                const to = (callObj.to || '').toLowerCase();
                const data = (callObj.data || '').toLowerCase();
                // SponsorRegistry
                if (to === ATLANTIC_CONTRACTS.sponsorRegistry.toLowerCase()) {
                    const sel = data.slice(0, 10);
                    if (sel === toFunctionSelector('withdrawalOf(address)')) {
                        return reply(encodeAbiParameters([{ type: 'uint256' }, { type: 'uint256' }], [0n, 0n]));
                    }
                    if (sel === toFunctionSelector('maxGasPriceOf(address)')) {
                        return reply(encodeAbiParameters([{ type: 'uint256' }], [20000000000n]));
                    }
                    return reply(encodeAbiParameters([{ type: 'uint256' }], [parseEther('400')]));
                }
                // ReferenceApp
                if (to === ATLANTIC_CONTRACTS.referenceApp.toLowerCase()) {
                    // run(0) -> ZeroInput() 0x7c946ed7
                    if (data.endsWith('0'.repeat(64))) {
                        return fail('execution reverted: custom error 0x7c946ed7 (ZeroInput())');
                    }
                    return reply(encodeAbiParameters([{ type: 'uint256' }], [1n]));
                }
                // ChallengeSponsor
                if (to === ATLANTIC_CONTRACTS.challengeSponsor.toLowerCase()) {
                    const sel = data.slice(0, 10);
                    // remainingBudgetWei(address) -> 0x45459373
                    if (data.includes(ACCOUNT_C.slice(2).toLowerCase())) {
                        return reply(encodeAbiParameters([{ type: 'uint256' }], [0n]));
                    }
                    if (data.length === 74) {
                        return reply(encodeAbiParameters([{ type: 'uint256' }], [parseEther('0.01')]));
                    }
                    // paused() -> false, allowedTarget(), allowedSelector(), maxGasLimitPerTx()
                    if (data.length === 10) {
                        if (sel === '0x5c975abb')
                            return reply(encodeAbiParameters([{ type: 'bool' }], [false]));
                        if (sel === '0x805121aa')
                            return reply(encodeAbiParameters([{ type: 'uint64' }], [500000n]));
                        return reply(encodeAbiParameters([{ type: 'uint256' }], [500000n]));
                    }
                    // checkPayment -> (0 = Approved, reserveWei, remainingWei)
                    return reply(encodeAbiParameters([{ type: 'uint8' }, { type: 'uint256' }, { type: 'uint256' }], [0, parseEther('0.000065'), parseEther('0.01')]));
                }
            }
            return reply('0x');
        });
    });
    return new Promise((resolve) => {
        server.listen(0, '127.0.0.1', () => {
            const addr = server.address();
            resolve({
                url: `http://127.0.0.1:${addr.port}`,
                close: () => new Promise((r) => server.close(() => r())),
            });
        });
    });
}
test('rlpUint encodes 0 as 0x and strips leading zeros', () => {
    assert.equal(rlpUint(0n), '0x');
    assert.equal(rlpUint(1n), '0x01');
    assert.equal(rlpUint(0x00ffn), '0xff');
    assert.equal(rlpUint(256n), '0x0100');
});
test('sign0x53Transaction produces canonical 0x53 envelope', async () => {
    const data = encodeFunctionData({
        abi: REFERENCE_APP_ABI,
        functionName: 'run',
        args: [1n],
    });
    const tx = {
        chainId: 688689,
        nonce: 0,
        maxPriorityFeePerGas: 0n,
        maxFeePerGas: 1000000000n,
        gasLimit: 80000n,
        to: ATLANTIC_CONTRACTS.referenceApp,
        value: 0n,
        data,
        payer: ATLANTIC_CONTRACTS.challengeSponsor,
        payerData: '0x',
    };
    const digest = compute0x53SenderDigest(tx);
    assert.equal(digest.length, 66);
    const signed = await sign0x53Transaction(TEST_KEY, tx);
    assert.ok(signed.raw.startsWith('0x53'));
    assert.equal(signed.hash.length, 66);
    assert.equal(signed.payer.toLowerCase(), ATLANTIC_CONTRACTS.challengeSponsor.toLowerCase());
});
test('preflight0x53 4-stage guard enforces all rules deterministically', async (t) => {
    const mock = await startMockRpc();
    t.after(() => mock.close());
    const run0 = encodeFunctionData({
        abi: REFERENCE_APP_ABI,
        functionName: 'run',
        args: [0n],
    });
    const run1 = encodeFunctionData({
        abi: REFERENCE_APP_ABI,
        functionName: 'run',
        args: [1n],
    });
    // 1. Stage 2 block on target revert (ZeroInput)
    const revertRes = await preflight0x53({
        rpcUrl: mock.url,
        sender: ACCOUNT_A,
        to: ATLANTIC_CONTRACTS.referenceApp,
        data: run0,
        payer: ATLANTIC_CONTRACTS.challengeSponsor,
    });
    assert.equal(revertRes.verdict, 'BLOCK');
    assert.equal(revertRes.reasonCode, 'TARGET_REVERT_WILL_BURN_QUOTA');
    assert.equal(revertRes.blockedAtStage, 2);
    assert.equal(revertRes.savedQuotaBurn, true);
    // 2. Stage 3 block on bloated gasLimit
    const bloatRes = await preflight0x53({
        rpcUrl: mock.url,
        sender: ACCOUNT_A,
        to: ATLANTIC_CONTRACTS.referenceApp,
        data: run1,
        payer: ATLANTIC_CONTRACTS.challengeSponsor,
        gasLimit: 900000n,
    });
    assert.equal(bloatRes.verdict, 'BLOCK');
    assert.equal(bloatRes.reasonCode, 'GAS_LIMIT_BLOAT');
    assert.equal(bloatRes.blockedAtStage, 3);
    // 3. Stage 3 block on zero-budget Account C
    const cRes = await preflight0x53({
        rpcUrl: mock.url,
        sender: ACCOUNT_C,
        to: ATLANTIC_CONTRACTS.referenceApp,
        data: run1,
        payer: ATLANTIC_CONTRACTS.challengeSponsor,
    });
    assert.equal(cRes.verdict, 'BLOCK');
    assert.equal(cRes.reasonCode, 'INSUFFICIENT_SENDER_BUDGET');
    // 4. Clean ALLOW on Account B
    const allowRes = await preflight0x53({
        rpcUrl: mock.url,
        sender: ACCOUNT_B,
        to: ATLANTIC_CONTRACTS.referenceApp,
        data: run1,
        payer: ATLANTIC_CONTRACTS.challengeSponsor,
    });
    assert.equal(allowRes.verdict, 'ALLOW');
    assert.equal(allowRes.reasonCode, 'OK');
    assert.equal(allowRes.stages.length, 4);
    assert.ok(allowRes.stages.every((s) => s.passed));
});
