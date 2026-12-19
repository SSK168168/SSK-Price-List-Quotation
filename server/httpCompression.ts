import { gzip } from 'node:zlib';
import { promisify } from 'node:util';
import type express from 'express';

const gzipAsync = promisify(gzip);

export function shouldAcceptGzip(
  acceptEncoding: string | string[] | undefined
): boolean {
  const raw = Array.isArray(acceptEncoding)
    ? acceptEncoding.join(',')
    : String(acceptEncoding || '');
  return /\bgzip\b/i.test(raw);
}

interface CachedGzipEntry {
  key: string;
  buffer: Buffer;
}

const syncGzipCache = new Map<string, CachedGzipEntry>();
const MAX_SYNC_GZIP_CACHE = 16;

export async function compressJsonBufferCached(
  payload: unknown,
  cacheKey?: string
): Promise<{ rawBuffer?: Buffer; gzipBuffer: Buffer }> {
  if (cacheKey) {
    const hit = syncGzipCache.get(cacheKey);
    if (hit) {
      syncGzipCache.delete(cacheKey);
      syncGzipCache.set(cacheKey, hit);
      return { gzipBuffer: hit.buffer };
    }
  }
  const rawBuffer = Buffer.from(JSON.stringify(payload), 'utf8');
  const gzipBuffer = await gzipAsync(rawBuffer, { level: 4 });
  if (cacheKey) {
    if (syncGzipCache.size >= MAX_SYNC_GZIP_CACHE) {
      const oldest = syncGzipCache.keys().next().value;
      if (oldest !== undefined) syncGzipCache.delete(oldest);
    }
    syncGzipCache.set(cacheKey, { key: cacheKey, buffer: gzipBuffer });
  }
  return { rawBuffer, gzipBuffer };
}

export async function sendJsonWithOptionalGzip(
  req: express.Request,
  res: express.Response,
  payload: unknown,
  cacheKey?: string
): Promise<void> {
  res.setHeader('Vary', 'Accept-Encoding');
  res.setHeader('Cache-Control', 'no-store');
  if (!shouldAcceptGzip(req.headers['accept-encoding'])) {
    res.json(payload);
    return;
  }
  const { gzipBuffer } = await compressJsonBufferCached(payload, cacheKey);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Encoding', 'gzip');
  res.setHeader('Content-Length', String(gzipBuffer.length));
  res.send(gzipBuffer);
}

const STATIC_MIME_BY_EXT: Record<string, string> = {
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

export function createStaticGzipMiddleware(distDir: string): express.RequestHandler {
  const fileCache = new Map<string, { mtimeMs: number; gzipBuffer: Buffer; mime: string }>();

  return async (req, res, next) => {
    if (req.method !== 'GET' || !shouldAcceptGzip(req.headers['accept-encoding'])) {
      next();
      return;
    }
    const reqPath = (req.path || '/').split('?')[0];
    if (reqPath.startsWith('/api') || reqPath.startsWith('/ws')) {
      next();
      return;
    }
    const normalizedRel = reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, '');
    const ext = normalizedRel.slice(normalizedRel.lastIndexOf('.')).toLowerCase();
    const mime = STATIC_MIME_BY_EXT[ext];
    if (!mime) {
      next();
      return;
    }

    try {
      const pathMod = await import('node:path');
      const fsMod = await import('node:fs');
      const fullPath = pathMod.resolve(distDir, normalizedRel);
      if (!fullPath.startsWith(pathMod.resolve(distDir))) {
        next();
        return;
      }
      const stat = fsMod.statSync(fullPath);
      if (!stat.isFile() || stat.size < 512) {
        next();
        return;
      }
      let cached = fileCache.get(fullPath);
      if (!cached || cached.mtimeMs !== stat.mtimeMs) {
        const raw = fsMod.readFileSync(fullPath);
        const gzipBuffer = await gzipAsync(raw, { level: 6 });
        cached = { mtimeMs: stat.mtimeMs, gzipBuffer, mime };
        fileCache.set(fullPath, cached);
      }
      res.setHeader('Content-Type', cached.mime);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.setHeader('Content-Length', String(cached.gzipBuffer.length));
      if (reqPath.startsWith('/assets/')) {
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      } else if (normalizedRel === 'index.html' || normalizedRel === 'sw.js') {
        res.setHeader('Cache-Control', 'no-cache');
      }
      res.send(cached.gzipBuffer);
    } catch {
      next();
    }
  };
}

