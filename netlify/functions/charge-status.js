// netlify/functions/charge-status.js
// GET /.netlify/functions/charge-status?id=<chargeId|chargeCode>
// Polls Coinbase Commerce directly — source of truth, no memory dependency

const COINBASE_API = 'https://api.commerce.coinbase.com';
const API_KEY = process.env.COINBASE_API_KEY;

// Status values Coinbase returns in timeline
const TERMINAL_OK = new Set(['CONFIRMED', 'RESOLVED']);
const TERMINAL_FAIL = new Set(['EXPIRED', 'CANCELED', 'UNRESOLVED']);

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'GET') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  if (!API_KEY) {
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Payment provider not configured' }) };
  }

  const id = event.queryStringParameters?.id;
  if (!id || id.length < 4) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing charge id' }) };
  }

  try {
    // Charge code (8-char alphanum) → list endpoint with filter
    // Charge id (UUID) → direct lookup
    const isCode = /^[A-Z0-9]{8}$/.test(id.toUpperCase());
    const url = isCode
      ? `${COINBASE_API}/charges?charge_code=${id.toUpperCase()}`
      : `${COINBASE_API}/charges/${id}`;

    const res = await fetch(url, {
      headers: {
        'X-CC-Api-Key': API_KEY,
        'X-CC-Version': '2018-03-22',
      },
    });

    const json = await res.json();

    if (!res.ok) {
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: json?.error?.message || 'Coinbase API error' }),
      };
    }

    // Normalize — list vs single response
    const charge = isCode ? json?.data?.[0] : json?.data;

    if (!charge) {
      return { statusCode: 404, headers, body: JSON.stringify({ error: 'Charge not found' }) };
    }

    // Extract current status from timeline (last entry wins)
    const timeline = charge.timeline || [];
    const latestStatus = timeline.length
      ? timeline[timeline.length - 1].status
      : 'NEW';

    const confirmed = TERMINAL_OK.has(latestStatus);
    const failed = TERMINAL_FAIL.has(latestStatus);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        chargeId: charge.id,
        chargeCode: charge.code,
        status: latestStatus,
        confirmed,
        failed,
        hostedUrl: charge.hosted_url,
        expiresAt: charge.expires_at,
        timeline,
        metadata: charge.metadata || {},
      }),
    };
  } catch (err) {
    console.error('[charge-status] Error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Internal server error' }) };
  }
};
