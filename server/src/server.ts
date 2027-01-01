import { existsSync } from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { connectDatabase, disconnectDatabase } from './db.js';

// Load server/.env without ever falling back to a browser-exposed VITE_* secret.
const envCandidates = [
  path.resolve(process.cwd(), 'server/.env'),
  path.resolve(process.cwd(), '.env'),
];
for (const candidate of envCandidates) {
  if (existsSync(candidate)) {
    dotenv.config({ path: candidate, override: false });
    break;
  }
}

async function main(): Promise<void> {
  const config = loadConfig(process.env);
  await connectDatabase(config.mongodbUri, config.mongodbDbName);
  const app = createApp(config);
  const server = app.listen(config.port, () => {
    console.log(
      `DAY OF HAKKU MARI API listening on port ${config.port} (${config.nodeEnv}); database connected.`
    );
  });

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`[server] ${signal} received; shutting down gracefully.`);
    server.close(() => {
      void disconnectDatabase()
        .catch((error) => {
          console.error('[server] Failed to disconnect database:', error);
        })
        .finally(() => process.exit(0));
    });
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((error) => {
  console.error('[server] Startup failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});
