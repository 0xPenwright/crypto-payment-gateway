import express, { Request, Response } from "express";
import crypto from "node:crypto";
import { z } from "zod";
import { isAddress, getAddress, keccak256, toBytes } from "viem";
import type { GatewayDb } from "./db";

const CreateInvoiceBody = z.object({
  payee:      z.string().refine(isAddress, "invalid EVM address"),
  token:      z.string().refine(isAddress, "invalid EVM address"),
  amount:     z.string().regex(/^\d+$/, "amount must be a decimal string in token base units"),
  ttlSeconds: z.number().int().positive().max(7 * 24 * 3600),
  webhookUrl: z.string().url().optional(),
  metadata:   z.record(z.unknown()).optional(),
});

export function buildServer(db: GatewayDb) {
  const app = express();
  app.use(express.json({ limit: "32kb" }));

  app.get("/healthz", (_req: Request, res: Response) => res.json({ ok: true }));

  /// Create an invoice. The caller is responsible for then submitting an
  /// on-chain `createInvoice(...)` tx (typically via a worker or wallet
  /// signing flow). The on-chain id MUST match the one returned here.
  app.post("/invoices", (req: Request, res: Response) => {
    const parsed = CreateInvoiceBody.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: parsed.error.flatten() });
    }
    const { payee, token, amount, ttlSeconds, webhookUrl, metadata } = parsed.data;

    const now = Math.floor(Date.now() / 1000);
    // Deterministic id from (payee, token, amount, salt) — salt avoids collisions
    // when the same merchant creates identical invoices.
    const salt = crypto.randomBytes(16).toString("hex");
    const id = keccak256(toBytes(`${getAddress(payee)}|${getAddress(token)}|${amount}|${salt}`));

    try {
      db.insert({
        id,
        payee:      getAddress(payee),
        token:      getAddress(token),
        amount,
        ttl:        ttlSeconds,
        createdAt:  now,
        expiresAt:  now + ttlSeconds,
        webhookUrl: webhookUrl ?? null,
        metadata:   metadata ? JSON.stringify(metadata) : null,
      });
    } catch (e: any) {
      return res.status(409).json({ error: "invoice id collision, retry", detail: e.message });
    }

    return res.status(201).json({
      id,
      payee: getAddress(payee),
      token: getAddress(token),
      amount,
      expiresAt: now + ttlSeconds,
      payIntent: {
        contract: "InvoiceVault",
        method:   "pay",
        args:     [id],
      },
    });
  });

  app.get("/invoices/:id", (req: Request, res: Response) => {
    const id = req.params.id;
    if (!/^0x[0-9a-fA-F]{64}$/.test(id)) {
      return res.status(400).json({ error: "invoice id must be a 0x-prefixed 32-byte hex" });
    }
    const inv = db.get(id);
    if (!inv) return res.status(404).json({ error: "not found" });
    return res.json(inv);
  });

  return app;
}
