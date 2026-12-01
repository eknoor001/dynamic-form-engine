/** `npm run seed -w server`: create the demo accounts from the SEED_* settings. */
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { ensureSeedAccounts } from '../db/seed.js';

try {
  await connectDatabase(env.MONGODB_URI);
  await ensureSeedAccounts();
  logger.info('Seeding finished');
} catch (err) {
  logger.fatal({ err }, 'Seeding failed');
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
