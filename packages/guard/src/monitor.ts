import {
  decodeFunctionResult,
  encodeFunctionData,
  formatEther,
  formatGwei,
  getAddress,
  parseEther,
  type Address,
} from 'viem';
import {
  ATLANTIC_CONFIG,
  ATLANTIC_CONTRACTS,
  CHALLENGE_SPONSOR_ABI,
  KNOWN_SPONSORS,
  SPONSOR_REGISTRY_ABI,
} from './constants.js';
import { PharosRpcClient } from './rpc.js';

export type PoolHealthStatus = 'HEALTHY' | 'BELOW_WATER_LEVEL' | 'EXIT_PENDING' | 'EMPTY';

export interface SponsorPoolStatus {
  sponsor: Address;
  name?: string;
  role?: string;
  registry: Address;
  blockNumber: bigint;
  lockedBalanceWei: bigint;
  lockedBalancePros: string;
  maxGasPriceWei: bigint;
  maxGasPriceGwei: string;
  pendingWithdrawWei: bigint;
  pendingWithdrawPros: string;
  withdrawReadyBlock: bigint;
  withdrawDelayBlocks: bigint;
  waterLevelThresholdWei: bigint;
  waterLevelThresholdPros: string;
  aboveWaterLevel: boolean;
  health: PoolHealthStatus;
  challengePolicy?: {
    paused: boolean;
    allowedTarget: Address;
    allowedSelector: string;
    maxGasLimitPerTx: bigint;
  };
}

export interface MonitorPoolOptions {
  rpcUrl?: string;
  registryAddress?: Address;
  waterLevelThresholdWei?: bigint;
  name?: string;
  role?: string;
}

export async function monitorSponsorPool(
  sponsorAddress: Address,
  options: MonitorPoolOptions = {}
): Promise<SponsorPoolStatus> {
  const rpc = new PharosRpcClient(options.rpcUrl ?? ATLANTIC_CONFIG.rpcUrl);
  const sponsor = getAddress(sponsorAddress);
  const registry = getAddress(options.registryAddress ?? ATLANTIC_CONTRACTS.sponsorRegistry);
  // Default threshold: 0.5 PROS for generic pool watermark check (configurable per sponsor)
  const waterLevelThresholdWei = options.waterLevelThresholdWei ?? parseEther('0.5');

  const [blockHex, lockedRaw, maxGasRaw, withdrawRaw, delayRaw] = await Promise.all([
    rpc.call<string>('eth_blockNumber', []),
    rpc.call<string>('eth_call', [
      {
        to: registry,
        data: encodeFunctionData({
          abi: SPONSOR_REGISTRY_ABI,
          functionName: 'lockedBalanceOf',
          args: [sponsor],
        }),
      },
      'latest',
    ]),
    rpc.call<string>('eth_call', [
      {
        to: registry,
        data: encodeFunctionData({
          abi: SPONSOR_REGISTRY_ABI,
          functionName: 'maxGasPriceOf',
          args: [sponsor],
        }),
      },
      'latest',
    ]),
    rpc.call<string>('eth_call', [
      {
        to: registry,
        data: encodeFunctionData({
          abi: SPONSOR_REGISTRY_ABI,
          functionName: 'withdrawalOf',
          args: [sponsor],
        }),
      },
      'latest',
    ]),
    rpc.call<string>('eth_call', [
      {
        to: registry,
        data: encodeFunctionData({
          abi: SPONSOR_REGISTRY_ABI,
          functionName: 'getWithdrawDelayBlocks',
          args: [],
        }),
      },
      'latest',
    ]),
  ]);

  const lockedBalanceWei = decodeFunctionResult({
    abi: SPONSOR_REGISTRY_ABI,
    functionName: 'lockedBalanceOf',
    data: lockedRaw as `0x${string}`,
  }) as bigint;

  const maxGasPriceWei = decodeFunctionResult({
    abi: SPONSOR_REGISTRY_ABI,
    functionName: 'maxGasPriceOf',
    data: maxGasRaw as `0x${string}`,
  }) as bigint;

  const [pendingWithdrawWei, withdrawReadyBlock] = decodeFunctionResult({
    abi: SPONSOR_REGISTRY_ABI,
    functionName: 'withdrawalOf',
    data: withdrawRaw as `0x${string}`,
  }) as [bigint, bigint];

  const withdrawDelayBlocks = decodeFunctionResult({
    abi: SPONSOR_REGISTRY_ABI,
    functionName: 'getWithdrawDelayBlocks',
    data: delayRaw as `0x${string}`,
  }) as bigint;

  const aboveWaterLevel = lockedBalanceWei >= waterLevelThresholdWei;
  let health: PoolHealthStatus = 'HEALTHY';
  if (pendingWithdrawWei > 0n) {
    health = 'EXIT_PENDING';
  } else if (lockedBalanceWei === 0n) {
    health = 'EMPTY';
  } else if (!aboveWaterLevel) {
    health = 'BELOW_WATER_LEVEL';
  }

  let challengePolicy: SponsorPoolStatus['challengePolicy'];
  if (sponsor.toLowerCase() === ATLANTIC_CONTRACTS.challengeSponsor.toLowerCase()) {
    try {
      const [pausedRaw, targetRaw, selectorRaw, maxGasLimitRaw] = await Promise.all([
        rpc.call<string>('eth_call', [
          {
            to: sponsor,
            data: encodeFunctionData({ abi: CHALLENGE_SPONSOR_ABI, functionName: 'paused' }),
          },
          'latest',
        ]),
        rpc.call<string>('eth_call', [
          {
            to: sponsor,
            data: encodeFunctionData({ abi: CHALLENGE_SPONSOR_ABI, functionName: 'allowedTarget' }),
          },
          'latest',
        ]),
        rpc.call<string>('eth_call', [
          {
            to: sponsor,
            data: encodeFunctionData({ abi: CHALLENGE_SPONSOR_ABI, functionName: 'allowedSelector' }),
          },
          'latest',
        ]),
        rpc.call<string>('eth_call', [
          {
            to: sponsor,
            data: encodeFunctionData({ abi: CHALLENGE_SPONSOR_ABI, functionName: 'maxGasLimitPerTx' }),
          },
          'latest',
        ]),
      ]);
      challengePolicy = {
        paused: decodeFunctionResult({
          abi: CHALLENGE_SPONSOR_ABI,
          functionName: 'paused',
          data: pausedRaw as `0x${string}`,
        }) as boolean,
        allowedTarget: decodeFunctionResult({
          abi: CHALLENGE_SPONSOR_ABI,
          functionName: 'allowedTarget',
          data: targetRaw as `0x${string}`,
        }) as Address,
        allowedSelector: decodeFunctionResult({
          abi: CHALLENGE_SPONSOR_ABI,
          functionName: 'allowedSelector',
          data: selectorRaw as `0x${string}`,
        }) as string,
        maxGasLimitPerTx: decodeFunctionResult({
          abi: CHALLENGE_SPONSOR_ABI,
          functionName: 'maxGasLimitPerTx',
          data: maxGasLimitRaw as `0x${string}`,
        }) as bigint,
      };
    } catch {
      // optional
    }
  }

  return {
    sponsor,
    name: options.name,
    role: options.role,
    registry,
    blockNumber: BigInt(blockHex),
    lockedBalanceWei,
    lockedBalancePros: formatEther(lockedBalanceWei),
    maxGasPriceWei,
    maxGasPriceGwei: formatGwei(maxGasPriceWei),
    pendingWithdrawWei,
    pendingWithdrawPros: formatEther(pendingWithdrawWei),
    withdrawReadyBlock,
    withdrawDelayBlocks,
    waterLevelThresholdWei,
    waterLevelThresholdPros: formatEther(waterLevelThresholdWei),
    aboveWaterLevel,
    health,
    challengePolicy,
  };
}

export async function monitorAllKnownSponsors(
  options: Omit<MonitorPoolOptions, 'name' | 'role'> = {}
): Promise<SponsorPoolStatus[]> {
  return Promise.all(
    KNOWN_SPONSORS.map((s) =>
      monitorSponsorPool(s.address, {
        ...options,
        name: s.name,
        role: s.role,
      })
    )
  );
}
