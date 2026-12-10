export class RpcError extends Error {
    code;
    data;
    constructor(message, code, data) {
        super(message);
        this.name = 'RpcError';
        this.code = code;
        this.data = data;
    }
}
export class PharosRpcClient {
    url;
    nextId = 1;
    constructor(url) {
        this.url = url;
    }
    async call(method, params = []) {
        let lastErr;
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const res = await fetch(this.url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        jsonrpc: '2.0',
                        id: this.nextId++,
                        method,
                        params,
                    }),
                });
                if (!res.ok) {
                    throw new RpcError(`HTTP ${res.status} ${res.statusText} calling ${method}`);
                }
                const json = (await res.json());
                if (json.error) {
                    throw new RpcError(json.error.message || `RPC error calling ${method}`, json.error.code, json.error.data);
                }
                return json.result;
            }
            catch (err) {
                if (err instanceof RpcError)
                    throw err;
                lastErr = err;
                if (attempt < 2) {
                    await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
                }
            }
        }
        throw lastErr;
    }
}
