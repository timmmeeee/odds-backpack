// charge-status.js — poll NowPayments payment status
const NOWPAYMENTS_API_KEY = process.env.NOWPAYMENTS_API_KEY;
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
};

const { _store: confirmedPayments } = require('./webhook');

exports.handler = async (event) => {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, headers: CORS, body: '' };
  }

  const paymentId = event.queryStringParameters?.id;
  if (!paymentId) {
    return { statusCode: 400, headers: CORS, body: JSON.stringify({ error: 'id required' }) };
  }

  // Check in-memory confirmed store first
  if (confirmedPayments.has(paymentId)) {
    const confirmed = confirmedPayments.get(paymentId);
    return {
      statusCode: 200,
      headers: CORS,
      body: JSON.stringify({ paymentId, status: confirmed.status, confirmed: true, ...confirmed }),
    };
  }

  // Poll NowPayments directly
  try {
    const res = await fetch(`https://api.nowpayments.io/v1/payment/${paymentId}`, {
      headers: { 'x-api-key': NOWPAYMENTS_API_KEY },
    });
    const data = await res.json();

    if (!res.ok) {
      return { statusCode: 502, headers: CORS, body: JSON.stringify({ error: data.message || 'Provider error' }) };
    }

    const confirmed = data.payment_status === 'finished' || data.payment_status === 'confirmed';
    const failed = data.payment_status === 'failed' || data.payment_status === 'expired' || data.payment_status === 'refunded';

    return {
      statusCode: 200,
      headers: CORS,
      body: JSON.stringify({
        paymentId: data.payment_id,
        status: data.payment_status,
        confirmed,
        failed,
        invoiceUrl: data.invoice_url || null,
        amount: data.price_amount,
        currency: data.price_currency,
        payAddress: data.pay_address,
        payAmount: data.pay_amount,
        payCurrency: data.pay_currency,
      }),
    };
  } catch (err) {
    console.error('charge-status error:', err);
    return { statusCode: 500, headers: CORS, body: JSON.stringify({ error: 'Internal server error' }) };
  }
};
