// create-charge.js — NowPayments invoice creation
const NOWPAYMENTS_API_KEY = process.env.NOWPAYMENTS_API_KEY;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers: CORS, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  const { name, price, currency = 'EUR' } = body;
  if (!name || !price) {
    return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'name and price required' }) };
  }

  if (!NOWPAYMENTS_API_KEY) {
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'API key not configured' }) };
  }

  try {
    const res = await fetch('https://api.nowpayments.io/v1/invoice', {
      method: 'POST',
      headers: {
        'x-api-key': NOWPAYMENTS_API_KEY,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        price_amount: price,
        price_currency: currency,
        order_description: name,
        ipn_callback_url: 'https://odds-backpack.netlify.app/api/webhook',
      }),
    });

    const data = await res.json();

    if (!res.ok) {
      console.error('NowPayments error:', data);
      return { statusCode: 502, headers: CORS, body: JSON.stringify({ error: data.message || 'Payment provider error' }) };
    }

    return {
      statusCode: 200,
      headers: CORS,
      body: JSON.stringify({
        invoiceId: data.id,
        invoiceUrl: data.invoice_url,
        status: data.payment_status,
        price: data.price_amount,
        currency: data.price_currency,
      }),
    };
  } catch (err) {
    console.error('create-charge error:', err);
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'Internal server error' }) };
  }
};
