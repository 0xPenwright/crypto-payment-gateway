import Database from "better-sqlite3";

export type InvoiceStatus = "created" | "paid" | "expired";

export interface InvoiceRow {
  id: string;
  payee: string;
  token: string;
  amount: string;
  ttl: number;
  createdAt: number;
  expiresAt: number;
  status: InvoiceStatus;
  webhookUrl: string | null;
  metadata: string | null;
  paidTxHash: string | null;
  paidAt: number | null;
  webhookFiredAt: number | null;
  webhookStatusCode: number | null;
}

export function openDb(path: string) {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  db.exec(`
    CREATE TABLE IF NOT EXISTS invoices (
      id                  TEXT PRIMARY KEY,
      payee               TEXT NOT NULL,
      token               TEXT NOT NULL,
      amount              TEXT NOT NULL,
      ttl                 INTEGER NOT NULL,
      created_at          INTEGER NOT NULL,
      expires_at          INTEGER NOT NULL,
      status              TEXT NOT NULL CHECK (status IN ('created','paid','expired')),
      webhook_url         TEXT,
      metadata            TEXT,
      paid_tx_hash        TEXT,
      paid_at             INTEGER,
      webhook_fired_at    INTEGER,
      webhook_status_code INTEGER
    );
    CREATE INDEX IF NOT EXISTS idx_invoices_status ON invoices (status);
    CREATE INDEX IF NOT EXISTS idx_invoices_expires_at ON invoices (expires_at);
  `);

  const stmts = {
    insert: db.prepare(`
      INSERT INTO invoices (id, payee, token, amount, ttl, created_at, expires_at, status, webhook_url, metadata)
      VALUES (@id, @payee, @token, @amount, @ttl, @createdAt, @expiresAt, 'created', @webhookUrl, @metadata)
    `),
    get: db.prepare(`SELECT * FROM invoices WHERE id = ?`),
    markPaid: db.prepare(`
      UPDATE invoices
         SET status = 'paid', paid_tx_hash = @txHash, paid_at = @paidAt
       WHERE id = @id AND status = 'created'
    `),
    markWebhookFired: db.prepare(`
      UPDATE invoices SET webhook_fired_at = @ts, webhook_status_code = @code WHERE id = @id
    `),
    expireOverdue: db.prepare(`
      UPDATE invoices SET status = 'expired'
       WHERE status = 'created' AND expires_at < @now
    `),
    listPending: db.prepare(`SELECT * FROM invoices WHERE status = 'created' ORDER BY created_at DESC`),
  };

  function rowToInvoice(r: any): InvoiceRow {
    return {
      id: r.id,
      payee: r.payee,
      token: r.token,
      amount: r.amount,
      ttl: r.ttl,
      createdAt: r.created_at,
      expiresAt: r.expires_at,
      status: r.status,
      webhookUrl: r.webhook_url,
      metadata: r.metadata,
      paidTxHash: r.paid_tx_hash,
      paidAt: r.paid_at,
      webhookFiredAt: r.webhook_fired_at,
      webhookStatusCode: r.webhook_status_code,
    };
  }

  return {
    raw: db,
    insert: (row: {
      id: string; payee: string; token: string; amount: string; ttl: number;
      createdAt: number; expiresAt: number;
      webhookUrl: string | null; metadata: string | null;
    }) => stmts.insert.run(row),
    get: (id: string): InvoiceRow | null => {
      const r = stmts.get.get(id);
      return r ? rowToInvoice(r) : null;
    },
    markPaid: (id: string, txHash: string, paidAt: number) =>
      stmts.markPaid.run({ id, txHash, paidAt }),
    markWebhookFired: (id: string, code: number) =>
      stmts.markWebhookFired.run({ id, ts: Math.floor(Date.now() / 1000), code }),
    expireOverdue: () => stmts.expireOverdue.run({ now: Math.floor(Date.now() / 1000) }),
    listPending: (): InvoiceRow[] =>
      (stmts.listPending.all() as any[]).map(rowToInvoice),
    close: () => db.close(),
  };
}

export type GatewayDb = ReturnType<typeof openDb>;
