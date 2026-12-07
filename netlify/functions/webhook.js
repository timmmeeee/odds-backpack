const crypto = require('crypto');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  const sig = event.headers['x-nowpayments-sig'];
  if (!sig) {
    return { statusCode: 400, body: 'Missing signature' };
  }

  let payload;
  try {
    payload = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: 'Invalid JSON' };
  }

  // NowPayments: sort keys alphabetically, then HMAC-SHA512
  const sorted = Object.keys(payload)
    .sort()
    .reduce((acc, k) => { acc[k] = payload[k]; return acc; }, {});
  const sortedStr = JSON.stringify(sorted);

  const expected = crypto
    .createHmac('sha512', process.env.NOWPAYMENTS_IPN_SECRET)
    .update(sortedStr)
    .digest('hex');

  if (expected !== sig) {
    console.error('IPN signature mismatch');
    return { statusCode: 401, body: 'Invalid signature' };
  }

  const { payment_id, payment_status, order_id } = payload;
  console.log(`IPN received — payment_id=${payment_id} status=${payment_status} order=${order_id}`);

  if (payment_status === 'finished' || payment_status === 'confirmed') {
    console.log(`PAYMENT CONFIRMED: ${payment_id}`);
  } else if (payment_status === 'failed' || payment_status === 'refunded' || payment_status === 'expired') {
    console.log(`PAYMENT FAILED/EXPIRED: ${payment_id} — ${payment_status}`);
  }

  return { statusCode: 200, body: 'OK' };
};
