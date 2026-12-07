const https = require('https');

exports.handler = async (event) => {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: 'Method Not Allowed' };
  }

  let body;
  try {
    body = JSON.parse(event.body);
  } catch {
    return { statusCode: 400, body: JSON.stringify({ error: 'Invalid JSON' }) };
  }

  const { name, price, currency = 'EUR' } = body;
  if (!name || !price) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Missing name or price' }) };
  }

  const payload = JSON.stringify({
    title: name,
    price_amount: price,
    price_currency: currency,
    order_description: `Odds Backpack – ${name}`,
    is_fixed_rate: true,
    is_fee_paid_by_user: false,
  });

  const options = {
    hostname: 'api.nowpayments.io',
    path: '/v1/invoice',
    method: 'POST',
    headers: {
      'x-api-key': process.env.NOWPAYMENTS_API_KEY,
      'Content-Type': 'application/json',
      'Content-Length': Buffer.byteLength(payload),
    },
  };

  return new Promise((resolve) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          if (res.statusCode !== 200 && res.statusCode !== 201) {
            resolve({
              statusCode: 502,
              body: JSON.stringify({ error: json.message || 'NowPayments error', raw: json }),
            });
            return;
          }
          resolve({
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              invoiceId: json.id,
              invoiceUrl: json.invoice_url,
              status: json.payment_status,
              price: json.price_amount,
              currency: json.price_currency,
            }),
          });
        } catch {
          resolve({ statusCode: 502, body: JSON.stringify({ error: 'Bad response from NowPayments' }) });
        }
      });
    });
    req.on('error', (e) => {
      resolve({ statusCode: 500, body: JSON.stringify({ error: e.message }) });
    });
    req.write(payload);
    req.end();
  });
};
