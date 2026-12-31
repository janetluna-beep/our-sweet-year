// Local preview with fake Google services. Passcode: strawberry. Nothing is saved.
//   node test/dev-server.js  then open http://localhost:8080
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { fakeGoogle } = require('./fake-google');

const g = fakeGoogle({
  PASSCODE: 'strawberry',
  EMAILS: 'a@example.com,b@example.com',
  SITE_URL: 'http://localhost:8080/',
  NAMES: 'You & Me',
  LOVE_NOTE: 'Happy New Year, my love 🎀',
});
g.context.setup();

const files = { '/': 'index.html', '/styles.css': 'styles.css', '/app.js': 'app.js' };
const types = { html: 'text/html', css: 'text/css', js: 'text/javascript' };

http
  .createServer((req, res) => {
    if (req.method === 'POST') {
      let body = '';
      req.on('data', (d) => (body += d));
      req.on('end', () => res.end(g.context.doPost({ postData: { contents: body } }).text));
      return;
    }
    if (req.url === '/config.js') return res.end("window.SWEET_API = '/api';");
    const file = files[req.url];
    if (!file) return res.writeHead(404).end();
    res.writeHead(200, { 'Content-Type': `${types[file.split('.')[1]]}; charset=utf-8` });
    fs.createReadStream(path.join(__dirname, '..', file)).pipe(res);
  })
  .listen(8080, '127.0.0.1');
