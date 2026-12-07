// webhook.js — NowPayments IPN handler
const crypto = require('crypto');

const IPN_SECRET = process.env.NOWPAYMENTS_IPN_SECRET;

// In-memory store (resets on cold start — fine for MVP)
const confirmedPayments = new Map();
exports._store = confirmedPayments;

function verifySignature(body, signature) {
  if (!IPN_SECRET) return true; // skip in dev if not set
  const sorted = JSON.parse(body);
  // NowPayments: sort keys alphabetically, HMAC-SHA512
  const sortedStr = JSON.stringify(sortObjectKeys(sorted));
  const expected = crypto.createHmac('sha512', IPN_SECRET).update(sortedStr).digest('hex');
  try {
    return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature));
  } catch {
    return false;
  }
}

function sortObjectKeys(obj) {
  if (typeof obj !== 'object' || obj === null) return obj;
  if (Array.isArray(obj)) return obj.map(sortObjectKeys);
  return Object.keys(obj).sort().reduce((acc, key) => {
    acc[key] = sortObjectKeys(obj[key]);
    return acc;
  }, {});
}

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method not allowed' };
  }

  const signature = event.headers['x-nowpayments-sig'];
  if (signature && !verifySignature(event.body, signature)) {
    console.warn('Invalid IPN signature');
    return { statusCode: 401, body: 'Invalid signature' };
  }

  let payload;
  try {
    payload = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' };
  }

  console.log('IPN received:', payload.payment_status, payload.payment_id);

  const { payment_id, payment_status, order_description, price_amount, price_currency } = payload;

  if (payment_status === 'finished' || payment_status === 'confirmed') {
    confirmedPayments.set(String(payment_id), {
      status: payment_status,
      product: order_description,
      amount: price_amount,
      currency: price_currency,
      confirmedAt: new Date().toISOString(),
    });
    console.log('Payment confirmed:', payment_id, order_description);
  }

  return { statusCode: 200, body: 'OK' };
};
