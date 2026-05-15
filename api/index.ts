import * as dotenv from "dotenv";
import { openDb } from "./db";
import { buildServer } from "./server";
import { startListener } from "./listener";
import type { Address } from "viem";

dotenv.config();

const PORT = Number(process.env.PORT ?? 3000);
const DB_PATH = process.env.DB_PATH ?? "./gateway.db";
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? "";
const CHAIN = process.env.CHAIN ?? "baseSepolia";
const VAULT_ADDRESS = process.env.VAULT_ADDRESS as Address | undefined;
const FROM_BLOCK = process.env.FROM_BLOCK ?? "latest";

const RPC_URLS: Record<string, string> = {
  baseSepolia: process.env.BASE_SEPOLIA_RPC ?? "https://sepolia.base.org",
  polygon:     process.env.POLYGON_RPC ?? "https://polygon-rpc.com",
  mainnet:     process.env.ETHEREUM_RPC ?? "https://eth.llamarpc.com",
  arbitrum:    process.env.ARBITRUM_RPC ?? "https://arb1.arbitrum.io/rpc",
  base:        process.env.BASE_RPC ?? "https://mainnet.base.org",
  optimism:    process.env.OPTIMISM_RPC ?? "https://mainnet.optimism.io",
};

if (!WEBHOOK_SECRET) {
  console.warn("[boot] WEBHOOK_SECRET is empty — webhooks will use an empty HMAC key (insecure)");
}

const db = openDb(DB_PATH);
const app = buildServer(db);

const server = app.listen(PORT, () => {
  console.log(`[boot] API listening on :${PORT}`);
});

let stopListener: (() => void) | null = null;
if (VAULT_ADDRESS) {
  stopListener = startListener(db, {
    chain:         CHAIN as any,
    rpcUrl:        RPC_URLS[CHAIN] ?? "",
    vaultAddress:  VAULT_ADDRESS,
    fromBlock:     FROM_BLOCK === "latest" ? "latest" : BigInt(FROM_BLOCK),
    webhookSecret: WEBHOOK_SECRET,
  });
  console.log(`[boot] listener watching ${VAULT_ADDRESS} on ${CHAIN}`);
} else {
  console.log("[boot] VAULT_ADDRESS not set — API runs without listener");
}

function shutdown() {
  console.log("\n[shutdown] closing");
  stopListener?.();
  server.close();
  db.close();
  process.exit(0);
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
