import fs from 'node:fs';
import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => {
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw) return resolve({});
      try {
        resolve(JSON.parse(raw));
      } catch (err) {
        reject(err);
      }
    });
    req.on('error', reject);
  });
}

function wrapVercelResponse(res) {
  if (typeof res.status === 'function' && typeof res.json === 'function') return res;
  res.status = (code) => {
    res.statusCode = code;
    return res;
  };
  res.json = (payload) => {
    if (!res.headersSent) {
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
    }
    res.end(JSON.stringify(payload));
    return res;
  };
  return res;
}

/**
 * Serves the exact same Vercel serverless handler (api/gemini.js) locally during
 * `npm run dev` on both /api/gemini and /api/llm, loading secret keys from .env/.env.local
 * strictly into Node's process.env (never exposed to the browser bundle).
 */
function localVercelApiPlugin() {
  return {
    name: 'local-vercel-api-proxy',
    configureServer(server) {
      // Look for the single .env file in the frontend folder, parent root, or exact local path
      const candidates = [
        path.resolve(process.cwd(), '.env'),
        path.resolve(process.cwd(), '..', '.env'),
        path.resolve(process.cwd(), '..', 'lipisync-open-source', '.env'),
        'D:\\Lipisync\\lipisync-open-source\\.env',
      ];
      let loadedFrom = null;
      let loadedCount = 0;
      for (const envFile of candidates) {
        if (!fs.existsSync(envFile)) continue;
        const content = fs.readFileSync(envFile, 'utf8');
        for (const rawLine of content.split(/\r?\n/)) {
          const line = rawLine.trim();
          if (!line || line.startsWith('#') || !line.includes('=')) continue;
          const eq = line.indexOf('=');
          const k = line.slice(0, eq).trim();
          let v = line.slice(eq + 1).trim();
          if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
            v = v.slice(1, -1);
          } else {
            // Strip inline comments like: int8   # auto | float16 | int8
            v = v.replace(/\s+#.*$/, '').trim();
          }
          if (!k || !v || v === '[SENSITIVE]') continue;
          process.env[k] = v;
          loadedCount++;
        }
        loadedFrom = envFile;
        break;
      }
      if (loadedFrom) {
        console.log(`[local-vercel-api-proxy] Loaded ${loadedCount} env vars from ${loadedFrom}`);
      } else {
        console.warn('[local-vercel-api-proxy] No .env file found in:', candidates.join(' or '));
      }

      server.middlewares.use(async (req, res, next) => {
        const urlPath = (req.url || '').split('?')[0];
        const routeModuleMap = {
          '/api/gemini': '/api/gemini.js',
          '/api/llm': '/api/gemini.js',
          '/api/transliterate': '/api/transliterate.js',
        };
        const modulePath = routeModuleMap[urlPath];
        if (!modulePath) {
          return next();
        }
        try {
          req.body = await readJsonBody(req);
        } catch {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ error: 'Invalid JSON request body' }));
          return;
        }
        try {
          const mod = await server.ssrLoadModule(modulePath);
          const handler = mod?.default;
          if (typeof handler !== 'function') {
            res.statusCode = 500;
            res.end(JSON.stringify({ error: `${modulePath} has no default export` }));
            return;
          }
          await handler(req, wrapVercelResponse(res));
        } catch (err) {
          console.error('[local-vercel-api-proxy]', err);
          if (!res.headersSent) {
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ error: err?.message || 'Local API handler failed' }));
          }
        }
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), localVercelApiPlugin()],
  server: {
    port: 5173,
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
    proxy: {
      '/engine-api': {
        target: process.env.VITE_ENGINE_URL || 'http://localhost:8000',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/engine-api/, ''),
      },
    },
  },
  preview: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});