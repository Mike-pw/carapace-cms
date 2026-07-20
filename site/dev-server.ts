import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const DIST = path.join(process.cwd(), 'dist');
const PORT = Number(process.env.PORT) || 3000;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  // Real browsers enforce a JavaScript MIME type for <script type="module">
  // (search.js, Pagefind's own runtime) — the previous octet-stream
  // fallback silently broke module loading in this local dev server only
  // (Cloudflare Pages' real static-asset serving already gets this right).
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function resolvePath(urlPath: string): string {
  let p = path.join(DIST, decodeURIComponent(urlPath.split('?')[0] ?? '/'));
  if (p.endsWith(path.sep)) p = path.join(p, 'index.html');
  return p;
}

export function startServer(): http.Server {
  const server = http.createServer((req, res) => {
    const requested = resolvePath(req.url ?? '/');
    const isDir = fs.existsSync(requested) && fs.statSync(requested).isDirectory();
    const filePath = isDir ? path.join(requested, 'index.html') : requested;
    const found = fs.existsSync(filePath) && fs.statSync(filePath).isFile();
    const servedPath = found ? filePath : path.join(DIST, '404.html');

    res.writeHead(found ? 200 : 404, {
      'Content-Type': MIME[path.extname(servedPath)] ?? 'application/octet-stream',
    });
    if (fs.existsSync(servedPath)) {
      fs.createReadStream(servedPath).pipe(res);
    } else {
      res.end('Not found');
    }
  });

  server.listen(PORT, () => {
    console.log(`Serving dist/ at http://localhost:${PORT}`);
  });

  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startServer();
}
