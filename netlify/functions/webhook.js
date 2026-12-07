// netlify/functions/webhook.js
// POST /.netlify/functions/webhook
// Receives Coinbase Commerce webhook events
// Verifies HMAC-SHA256 signature before processing

const crypto = require('crypto');

const WEBHOOK_SECRET = process.env.COINBASE_WEBHOOK_SECRET;

// In-memory confirmed set — survives warm Netlify Function instances
// For production: replace with KV store (Upstash Redis, Netlify Blobs, etc.)
// Key: chargeId → { status, confirmedAt, metadata }
const confirmedCharges = new Map();

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  if (!WEBHOOK_SECRET) {
    console.error('[webhook] COINBASE_WEBHOOK_SECRET not set');
    return { statusCode: 500, body: 'Webhook secret not configured' };
  }

  // Verify HMAC-SHA256 signature
  const sig = event.headers['x-cc-webhook-signature'];
  if (!sig) {
    console.warn('[webhook] Missing signature header');
    return { statusCode: 401, body: 'Missing signature' };
  }

  const rawBody = event.body;
  const expected = crypto
    .createHmac('sha256', WEBHOOK_SECRET)
    .update(rawBody, 'utf8')
    .digest('hex');

  // Constant-time comparison
  const sigBuffer = Buffer.from(sig, 'hex');
  const expBuffer = Buffer.from(expected, 'hex');

  if (sigBuffer.length !== expBuffer.length || !crypto.timingSafeEqual(sigBuffer, expBuffer)) {
    console.warn('[webhook] Signature mismatch — rejected');
    return { statusCode: 401, body: 'Invalid signature' };
  }

  // Parse
  let payload;
  try {
    payload = JSON.parse(rawBody);
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' };
  }

  const event_type = payload?.event?.type;
  const charge = payload?.event?.data;

  if (!event_type || !charge) {
    return { statusCode: 400, body: 'Malformed payload' };
  }

  console.log(`[webhook] Event: ${event_type} | Charge: ${charge.id}`);

  switch (event_type) {
    case 'charge:confirmed':
    case 'charge:resolved': {
      const entry = {
        status: 'CONFIRMED',
        confirmedAt: new Date().toISOString(),
        chargeCode: charge.code,
        accountType: charge.metadata?.account_type || null,
        accountName: charge.metadata?.account_name || null,
        timeline: charge.timeline || [],
      };
      confirmedCharges.set(charge.id, entry);
      confirmedCharges.set(charge.code, entry); // index by code too

      console.log(`[webhook] ✓ CONFIRMED charge ${charge.id} (${entry.accountType})`);

      // TODO: Send Discord notification via webhook
      // await notifyDiscord(entry);
      break;
    }

    case 'charge:failed':
    case 'charge:delayed': {
      const existing = confirmedCharges.get(charge.id);
      if (!existing) {
        confirmedCharges.set(charge.id, {
          status: event_type === 'charge:delayed' ? 'DELAYED' : 'FAILED',
          chargeCode: charge.code,
        });
      }
      console.log(`[webhook] ✗ ${event_type} for charge ${charge.id}`);
      break;
    }

    case 'charge:pending': {
      if (!confirmedCharges.has(charge.id)) {
        confirmedCharges.set(charge.id, { status: 'PENDING', chargeCode: charge.code });
      }
      console.log(`[webhook] ⏳ PENDING charge ${charge.id}`);
      break;
    }

    default:
      console.log(`[webhook] Unhandled event type: ${event_type}`);
  }

  // Expose confirmedCharges to charge-status function via module-level export
  // (works within same warm instance; for cross-instance use Netlify Blobs)
  module.exports._store = confirmedCharges;

  return { statusCode: 200, body: 'OK' };
};

// Exported store — charge-status.js reads from here when in same warm instance
module.exports._store = confirmedCharges;
