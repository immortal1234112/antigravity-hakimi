import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const DEV_MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

function resolveSafeSubfile(rootDir: string, subPath: string): string | null {
  const candidate = path.resolve(rootDir, `.${subPath}`);
  const rel = path.relative(rootDir, candidate);
  if (rel.startsWith('..') || path.isAbsolute(rel)) return null;
  if (!fs.existsSync(candidate) || !fs.statSync(candidate).isFile()) return null;
  return candidate;
}

function serveMiniGamePlugin(): Plugin {
  const sourceDistRoot = path.resolve(__dirname, '小游戏', 'dist');
  const syncedDistRoot = path.resolve(__dirname, 'dist', 'minigame');

  return {
    name: 'serve-minigame-dist',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        let pathname = '/';
        try {
          pathname = decodeURIComponent(
            new URL(req.url || '/', 'http://127.0.0.1').pathname,
          );
        } catch {
          next();
          return;
        }

        if (pathname === '/minigame') {
          res.statusCode = 302;
          res.setHeader('Location', '/minigame/');
          res.end();
          return;
        }
        if (!pathname.startsWith('/minigame/')) {
          next();
          return;
        }

        const subPath =
          pathname === '/minigame/' ? '/index.html' : pathname.slice('/minigame'.length);

        const targetFile =
          resolveSafeSubfile(sourceDistRoot, subPath) ??
          resolveSafeSubfile(syncedDistRoot, subPath);

        if (!targetFile) {
          res.statusCode = 404;
          res.end('Mini-game dist not found. Run `npm run build:game` first.');
          return;
        }

        const ext = path.extname(targetFile).toLowerCase();
        res.setHeader('Content-Type', DEV_MIME_TYPES[ext] || 'application/octet-stream');
        res.setHeader('Cache-Control', 'no-cache');
        fs.createReadStream(targetFile).pipe(res);
      });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [react(), serveMiniGamePlugin()],
  optimizeDeps: {
    entries: ['index.html'],
  },
});
