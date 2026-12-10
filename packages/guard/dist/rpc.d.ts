export declare class RpcError extends Error {
    code?: number;
    data?: unknown;
    constructor(message: string, code?: number, data?: unknown);
}
export declare class PharosRpcClient {
    readonly url: string;
    private nextId;
    constructor(url: string);
    call<T = any>(method: string, params?: unknown[]): Promise<T>;
}
