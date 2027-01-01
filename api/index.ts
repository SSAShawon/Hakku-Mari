import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApp } from '../server/src/app.js';
import { loadConfig, type ServerConfig } from '../server/src/config.js';
import { connectDatabase } from '../server/src/db.js';

interface Runtime {
  config: ServerConfig;
  app: ReturnType<typeof createApp>;
}

let runtimePromise: Promise<Runtime> | null = null;

function getRuntime(): Promise<Runtime> {
  if (!runtimePromise) {
    runtimePromise = Promise.resolve()
      .then(() => {
        const config = loadConfig(process.env);
        return { config, app: createApp(config) };
      })
      .catch((error: unknown) => {
        runtimePromise = null;
        throw error;
      });
  }
  return runtimePromise;
}

/**
 * Vercel rewrites `/api/*` to this function. Most rewrites preserve the
 * original request path; handle rewrites that normalize it to `/api` or
 * `/api/index` with a `path` query parameter as well.
 */
function normalizeRequestUrl(req: IncomingMessage): void {
  const raw = req.url ?? '/';
  try {
    const url = new URL(raw, 'http://localhost');
    let changed = false;

    if (
      (url.pathname === '/api' || url.pathname === '/api/index') &&
      url.searchParams.has('path')
    ) {
      const pathParam = (url.searchParams.get('path') ?? '').replace(/^\/+/, '');
      url.searchParams.delete('path');
      url.pathname = pathParam ? `/api/${pathParam}` : '/api';
      changed = true;
    } else if (url.pathname === '/api/index') {
      url.pathname = '/api';
      changed = true;
    }

    if (changed) {
      req.url = `${url.pathname}${url.search}`;
    }
  } catch {
    // Leave malformed URLs untouched so Express can reject them normally.
  }
}

export default async function handler(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {
  try {
    const { config, app } = await getRuntime();
    await connectDatabase(config.mongodbUri, config.mongodbDbName);
    normalizeRequestUrl(req);
    app(
      req as Parameters<typeof app>[0],
      res as Parameters<typeof app>[1]
    );
  } catch (error) {
    console.error(
      '[api] Request initialization failed:',
      error instanceof Error ? error.message : error
    );
    if (!res.headersSent) {
      res.statusCode = 500;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: 'Server initialization failed.' }));
    } else if (!res.writableEnded) {
      res.end();
    }
  }
}
