/** `npm run seed -w server`: create the demo accounts and, if there are no forms yet, the sample form. */
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { connectDatabase, disconnectDatabase } from '../db/connection.js';
import { ensureSampleForm } from '../db/sample-form.js';
import { ensureSeedAccounts } from '../db/seed.js';

try {
  await connectDatabase(env.MONGODB_URI);
  await ensureSeedAccounts();
  await ensureSampleForm();
  logger.info('Seeding finished');
} catch (err) {
  logger.fatal({ err }, 'Seeding failed');
  process.exitCode = 1;
} finally {
  await disconnectDatabase();
}
