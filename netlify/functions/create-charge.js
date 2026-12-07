// netlify/functions/create-charge.js
// POST /.netlify/functions/create-charge
// Body: { accountType, accountName, priceEur, currency }
// Returns: { chargeId, hostedUrl, cryptoAmount, cryptoAddress, expiresAt }

const COINBASE_API = 'https://api.commerce.coinbase.com';
const API_KEY = process.env.COINBASE_API_KEY;

// Coinbase Commerce supported currencies
const SUPPORTED = ['BTC', 'ETH', 'USDC', 'LTC', 'XRP', 'SOL'];

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Content-Type': 'application/json',
  };

  // Preflight
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, headers, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  if (!API_KEY) {
    console.error('[create-charge] COINBASE_API_KEY not set');
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Payment provider not configured' }) };
  }

  let body;
  try {
    body = JSON.parse(event.body || '{}');
  } catch {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  const { accountType, accountName, priceEur, currency } = body;

  // Validate
  if (!accountType || typeof priceEur !== 'number' || priceEur <= 0) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: 'Missing or invalid fields' }) };
  }
  if (currency && !SUPPORTED.includes(currency)) {
    return { statusCode: 400, headers, body: JSON.stringify({ error: `Unsupported currency: ${currency}` }) };
  }

  // Build charge payload
  // Coinbase Commerce uses local_price (always EUR here), customer picks crypto at hosted page
  const chargePayload = {
    name: `Odds Backpack — ${accountType}`,
    description: accountName ? `Account: ${accountName}` : accountType,
    local_price: {
      amount: priceEur.toFixed(2),
      currency: 'EUR',
    },
    pricing_type: 'fixed_price',
    metadata: {
      account_type: accountType,
      account_name: accountName || '',
      source: 'odds-backpack-checkout',
    },
    redirect_url: 'https://discord.gg/oddsbackpack',
    cancel_url: 'https://discord.gg/oddsbackpack',
  };

  try {
    const res = await fetch(`${COINBASE_API}/charges`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CC-Api-Key': API_KEY,
        'X-CC-Version': '2018-03-22',
      },
      body: JSON.stringify(chargePayload),
    });

    const json = await res.json();

    if (!res.ok) {
      console.error('[create-charge] Coinbase error:', json);
      return {
        statusCode: 502,
        headers,
        body: JSON.stringify({ error: json?.error?.message || 'Coinbase API error' }),
      };
    }

    const charge = json.data;
    const pricing = charge.pricing || {};

    // Extract per-currency data if available
    // Coinbase returns addresses + amounts once charge is created
    const cryptoData = currency && pricing[currency.toLowerCase()]
      ? {
          cryptoAmount: pricing[currency.toLowerCase()].amount,
          cryptoAddress: charge.addresses?.[currency.toLowerCase()] || null,
        }
      : {};

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        chargeId: charge.id,
        chargeCode: charge.code,
        hostedUrl: charge.hosted_url,
        expiresAt: charge.expires_at,
        pricing: charge.pricing,
        addresses: charge.addresses,
        ...cryptoData,
      }),
    };
  } catch (err) {
    console.error('[create-charge] Fetch error:', err);
    return { statusCode: 500, headers, body: JSON.stringify({ error: 'Internal server error' }) };
  }
};
