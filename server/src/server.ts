import { createApp } from './app.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { connectDatabase, disconnectDatabase } from './db/connection.js';
import { ensureSampleForm } from './db/sample-form.js';
import { ensureSeedAccounts } from './db/seed.js';
import { cleanupStaleUploads } from './modules/uploads/uploads.service.js';

async function main() {
  await connectDatabase(env.MONGODB_URI);
  if (env.SEED_ON_START) {
    await ensureSeedAccounts();
    await ensureSampleForm();
  }

  const server = createApp().listen(env.PORT, () => {
    logger.info(`API listening on http://localhost:${env.PORT}/api/v1`);
  });

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Shutting down');
    server.close(() => {
      void disconnectDatabase().finally(() => process.exit(0));
    });
    setTimeout(() => process.exit(1), 10_000).unref();
  };

  // Hourly clean-up of uploads that no draft or submission uses.
  const cleanup = setInterval(
    () => {
      cleanupStaleUploads().catch((err: unknown) =>
        logger.error({ err }, 'Upload clean-up failed'),
      );
    },
    60 * 60 * 1000,
  );
  cleanup.unref();

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
}

main().catch((err: unknown) => {
  logger.fatal({ err }, 'Failed to start API');
  process.exit(1);
});
