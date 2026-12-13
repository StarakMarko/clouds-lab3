const http = require('node:http');
const { randomUUID } = require('node:crypto');

http
  .createServer((req, res) => {
    if (req.headers['x-api-key'] !== process.env.API_KEY) {
      res.writeHead(401).end();
      return;
    }

    let body = '';
    req.on('data', (chunk) => (body += chunk));
    req.on('end', () => {
      console.log(body);
      res.writeHead(202, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ message_id: randomUUID() }));
    });
  })
  .listen(8080);
