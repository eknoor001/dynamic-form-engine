import type { UserRole } from '@dfe/shared';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { hashPassword } from '../modules/auth/password.js';
import { UserModel } from '../modules/auth/user.model.js';

interface SeedAccount {
  email: string;
  password: string;
  name: string;
  role: UserRole;
}

function seedAccounts(): SeedAccount[] {
  const accounts: SeedAccount[] = [];
  if (env.SEED_ADMIN_EMAIL && env.SEED_ADMIN_PASSWORD) {
    accounts.push({
      email: env.SEED_ADMIN_EMAIL,
      password: env.SEED_ADMIN_PASSWORD,
      name: 'Demo Admin',
      role: 'admin',
    });
  }
  if (env.SEED_USER_EMAIL && env.SEED_USER_PASSWORD) {
    accounts.push({
      email: env.SEED_USER_EMAIL,
      password: env.SEED_USER_PASSWORD,
      name: 'Demo Supplier',
      role: 'user',
    });
  }
  return accounts;
}

/**
 * Create the demo accounts from SEED_* settings if they do not exist yet.
 * Existing accounts are left untouched (passwords are never reset).
 */
export async function ensureSeedAccounts(): Promise<void> {
  for (const account of seedAccounts()) {
    const email = account.email.toLowerCase();
    if (await UserModel.exists({ email })) continue;
    await UserModel.create({
      email,
      name: account.name,
      role: account.role,
      passwordHash: await hashPassword(account.password),
    });
    logger.info({ email, role: account.role }, 'Created seed account');
  }
}
