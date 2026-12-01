import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    globalSetup: ['tests/global-setup.ts'],
    // The first run downloads a MongoDB binary for mongodb-memory-server.
    hookTimeout: 120_000,
    testTimeout: 20_000,
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret-that-is-long-enough-for-hs256!!',
      SEED_ADMIN_EMAIL: 'seed-admin@example.com',
      SEED_ADMIN_PASSWORD: 'seed-admin-password',
      SEED_USER_EMAIL: 'seed-user@example.com',
      SEED_USER_PASSWORD: 'seed-user-password',
    },
  },
});
