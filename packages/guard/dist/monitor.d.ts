import { type Address } from 'viem';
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
export declare function monitorSponsorPool(sponsorAddress: Address, options?: MonitorPoolOptions): Promise<SponsorPoolStatus>;
export declare function monitorAllKnownSponsors(options?: Omit<MonitorPoolOptions, 'name' | 'role'>): Promise<SponsorPoolStatus[]>;
