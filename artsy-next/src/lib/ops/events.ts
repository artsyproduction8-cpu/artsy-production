import crypto from 'crypto';

export type OpsEventType =
  | 'lead.captured'
  | 'quote.requested'
  | 'order.payment_pending'
  | 'creator.applied'
  | 'creator.approved';

/**
 * Emits an optional HMAC-SHA256 signed event to an external automation webhook (e.g. n8n).
 * Never exposes Supabase credentials or PII financial fields, and never throws on network error
 * so primary user flows and pull-based sync remain resilient when local/offline tools are paused.
 */
export async function emitSignedOpsEvent(
  eventType: OpsEventType,
  data: Record<string, unknown>
): Promise<{ delivered: boolean; skipped?: boolean }> {
  const webhookUrl = process.env.N8N_WEBHOOK_URL;
  const secret = process.env.OPS_SYNC_SECRET || process.env.CRON_SECRET;

  if (!webhookUrl || !secret) {
    return { delivered: false, skipped: true };
  }

  const timestamp = new Date().toISOString();
  const payload = JSON.stringify({
    event: eventType,
    timestamp,
    data,
  });

  const signature = crypto
    .createHmac('sha256', secret)
    .update(`${timestamp}.${payload}`)
    .digest('hex');

  try {
    const res = await fetch(webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-artsy-timestamp': timestamp,
        'x-artsy-signature': `sha256=${signature}`,
      },
      body: payload,
      signal: AbortSignal.timeout(4000),
    });

    return { delivered: res.ok };
  } catch (err: unknown) {
    console.warn('[OPS_EVENT] Optional webhook push failed (pull-sync remains active):', err instanceof Error ? err.message : 'Network error');
    return { delivered: false };
  }
}
