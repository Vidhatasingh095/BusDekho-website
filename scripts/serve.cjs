'use strict';

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve('dist');
const port = process.env.PORT ? Number(process.env.PORT) : 4173;
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml'
};

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('PORT must be an integer between 1 and 65535.');
}

const server = http.createServer((request, response) => {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(request.url, 'http://localhost').pathname);
  } catch {
    response.writeHead(400);
    response.end();
    return;
  }

  const file = path.resolve(root, `.${pathname === '/' ? '/website.html' : pathname}`);
  if (!file.startsWith(`${root}${path.sep}`)) {
    response.writeHead(403);
    response.end();
    return;
  }

  fs.readFile(file, (error, content) => {
    response.writeHead(error ? 404 : 200, {
      'Content-Type': types[path.extname(file)] || 'application/octet-stream'
    });
    response.end(error ? 'Not included in this platform export. See README.md.' : content);
  });
});

server.listen(port, '127.0.0.1', () => {
  console.log(`BusDekho: http://localhost:${port}`);
});
