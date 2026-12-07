const https = require('https');

exports.handler = async (event) => {
  const id = event.queryStringParameters && event.queryStringParameters.id;
  if (!id) {
    return { statusCode: 400, body: JSON.stringify({ error: 'Missing id' }) };
  }

  const options = {
    hostname: 'api.nowpayments.io',
    path: `/v1/payment/${encodeURIComponent(id)}`,
    method: 'GET',
    headers: {
      'x-api-key': process.env.NOWPAYMENTS_API_KEY,
    },
  };

  return new Promise((resolve) => {
    const req = https.request(options, (res) => {
      let data = '';
      res.on('data', (chunk) => { data += chunk; });
      res.on('end', () => {
        try {
          const json = JSON.parse(data);
          const status = json.payment_status || '';
          const confirmed = status === 'finished' || status === 'confirmed';
          const failed = status === 'failed' || status === 'refunded' || status === 'expired';
          resolve({
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ status, confirmed, failed, raw: json }),
          });
        } catch {
          resolve({ statusCode: 502, body: JSON.stringify({ error: 'Bad response from NowPayments' }) });
        }
      });
    });
    req.on('error', (e) => {
      resolve({ statusCode: 500, body: JSON.stringify({ error: e.message }) });
    });
    req.end();
  });
};
