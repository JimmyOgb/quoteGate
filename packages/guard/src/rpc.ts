export class RpcError extends Error {
  code?: number;
  data?: unknown;
  constructor(message: string, code?: number, data?: unknown) {
    super(message);
    this.name = 'RpcError';
    this.code = code;
    this.data = data;
  }
}

export class PharosRpcClient {
  readonly url: string;
  private nextId = 1;

  constructor(url: string) {
    this.url = url;
  }

  async call<T = any>(method: string, params: unknown[] = []): Promise<T> {
    let lastErr: unknown;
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

        const json = (await res.json()) as {
          result?: T;
          error?: { code?: number; message?: string; data?: unknown };
        };

        if (json.error) {
          throw new RpcError(
            json.error.message || `RPC error calling ${method}`,
            json.error.code,
            json.error.data
          );
        }

        return json.result as T;
      } catch (err) {
        if (err instanceof RpcError) throw err;
        lastErr = err;
        if (attempt < 2) {
          await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
        }
      }
    }
    throw lastErr;
  }
}
