import crypto from "node:crypto";
import type { InvoiceRow } from "./db";

export function signPayload(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

/// Fire the merchant webhook with HMAC signature.
/// Returns the HTTP status code (0 if the request errored out).
export async function fireWebhook(invoice: InvoiceRow, secret: string): Promise<number> {
  if (!invoice.webhookUrl) return 0;

  const body = JSON.stringify({
    event: "invoice.paid",
    invoice: {
      id: invoice.id,
      payee: invoice.payee,
      token: invoice.token,
      amount: invoice.amount,
      paidTxHash: invoice.paidTxHash,
      paidAt: invoice.paidAt,
      metadata: invoice.metadata ? JSON.parse(invoice.metadata) : null,
    },
  });

  const signature = signPayload(body, secret);

  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 5000);
    const res = await fetch(invoice.webhookUrl, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-gateway-signature": signature,
        "x-gateway-event": "invoice.paid",
      },
      body,
      signal: ctrl.signal,
    });
    clearTimeout(timeout);
    return res.status;
  } catch {
    return 0;
  }
}
