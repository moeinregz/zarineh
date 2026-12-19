import http from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, extname, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import handler from '../api/store.js';

const root = fileURLToPath(new URL('../public/', import.meta.url)).replace(/\/$/, '');
const contentTypes = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript', '.css': 'text/css',
  '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain' };
const port = Number(process.env.PORT || 3000);

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/api/store') return handler(req, res);
    if (url.pathname === '/sitemap.xml' || url.pathname.startsWith('/products/')) {
      const params = url.pathname === '/sitemap.xml' ? { action: 'sitemap' } :
        { action: 'product', slug: decodeURIComponent(url.pathname.slice('/products/'.length)) };
      req.url = '/api/store?' + new URLSearchParams(params);
      return handler(req, res);
    }
    const pathname = url.pathname === '/' ? '/index.html' : url.pathname === '/admin' ? '/admin.html' : decodeURIComponent(url.pathname);
    const target = resolve(root, '.' + pathname);
    if (!target.startsWith(root + sep) || !(await stat(target)).isFile()) throw new Error();
    res.setHeader('Content-Type', contentTypes[extname(target)] || 'application/octet-stream');
    if (req.method === 'HEAD') return res.end();
    createReadStream(target).pipe(res);
  } catch {
    res.statusCode = 404;
    res.end('Not found');
  }
}).listen(port, '0.0.0.0', () => console.log('Ati Gold on port ' + port));
