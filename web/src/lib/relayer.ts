import fs from "node:fs";
import path from "node:path";
import { createWalletClient, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { PHAROS_ATLANTIC, PHAROS_RPC_URL } from "./contracts";

function readRelayerKey(): Hex {
  let pk = process.env.RELAYER_PRIVATE_KEY || process.env.PRIVATE_KEY;
  if (!pk) {
    const candidates = [
      path.resolve(process.cwd(), ".env"),
      path.resolve(process.cwd(), "../.env"),
    ];
    for (const p of candidates) {
      if (fs.existsSync(p)) {
        const lines = fs.readFileSync(p, "utf8").split(/\r?\n/);
        for (const line of lines) {
          const m = line.match(/^(RELAYER_PRIVATE_KEY|PRIVATE_KEY)=(.+)$/);
          if (m) {
            pk = m[2].trim();
            break;
          }
        }
      }
      if (pk) break;
    }
  }
  if (!pk) {
    throw new Error("RELAYER_PRIVATE_KEY is not configured in environment");
  }
  return (pk.startsWith("0x") ? pk : `0x${pk}`) as Hex;
}

export function getRelayerWalletClient() {
  const account = privateKeyToAccount(readRelayerKey());
  return createWalletClient({
    account,
    chain: PHAROS_ATLANTIC,
    transport: http(PHAROS_RPC_URL),
  });
}
