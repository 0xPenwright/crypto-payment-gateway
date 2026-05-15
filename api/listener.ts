import { createPublicClient, http, parseAbi, type Address } from "viem";
import { baseSepolia, polygon, mainnet, arbitrum, base, optimism } from "viem/chains";
import type { GatewayDb } from "./db";
import { fireWebhook } from "./webhook";

const CHAINS = { baseSepolia, polygon, mainnet, arbitrum, base, optimism } as const;
type ChainName = keyof typeof CHAINS;

const VAULT_ABI = parseAbi([
  "event Paid(bytes32 indexed id, address indexed payer, address indexed payee, address token, uint256 amount)",
]);

export interface ListenerConfig {
  chain:        ChainName;
  rpcUrl:       string;
  vaultAddress: Address;
  fromBlock:    bigint | "latest";
  webhookSecret: string;
}

export function startListener(db: GatewayDb, cfg: ListenerConfig) {
  const chain = CHAINS[cfg.chain];
  if (!chain) throw new Error(`unsupported chain: ${cfg.chain}`);

  const client = createPublicClient({ chain, transport: http(cfg.rpcUrl) });

  const unwatch = client.watchContractEvent({
    address:   cfg.vaultAddress,
    abi:       VAULT_ABI,
    eventName: "Paid",
    poll:      true,
    onLogs: async (logs) => {
      for (const log of logs) {
        await handlePaid(db, log, cfg.webhookSecret);
      }
    },
    onError: (err) => {
      console.error("[listener] watchContractEvent error:", err.message);
    },
  });

  // Periodic sweep of expired invoices.
  const sweep = setInterval(() => {
    const r = db.expireOverdue();
    if (r.changes > 0) console.log(`[listener] expired ${r.changes} overdue invoices`);
  }, 60_000);

  return () => {
    unwatch();
    clearInterval(sweep);
  };
}

type PaidLog = {
  args: {
    id?: `0x${string}`;
    payer?: Address;
    payee?: Address;
    token?: Address;
    amount?: bigint;
  };
  transactionHash: `0x${string}` | null;
};

async function handlePaid(db: GatewayDb, log: PaidLog, webhookSecret: string) {
  const id = log.args.id;
  if (!id) return;

  const inv = db.get(id);
  if (!inv) {
    // Paid event seen for an invoice this gateway didn't create. Skip silently —
    // someone may have created it directly on-chain.
    console.log(`[listener] Paid for unknown invoice ${id} — skipping`);
    return;
  }
  if (inv.status === "paid") return;

  const txHash = log.transactionHash ?? "";
  const result = db.markPaid(id, txHash, Math.floor(Date.now() / 1000));
  if (result.changes === 0) return;

  console.log(`[listener] invoice ${id} → paid in tx ${txHash}`);

  const updated = db.get(id)!;
  if (updated.webhookUrl) {
    const code = await fireWebhook(updated, webhookSecret);
    db.markWebhookFired(id, code);
    console.log(`[listener] webhook for ${id} → ${code}`);
  }
}
