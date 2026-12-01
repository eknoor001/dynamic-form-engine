import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, inject } from 'vitest';

// Register every model so their indexes are built before tests run.
import '../../src/modules/auth/session.model.js';
import '../../src/modules/auth/user.model.js';
import '../../src/modules/drafts/draft.model.js';
import '../../src/modules/forms/form-version.model.js';
import '../../src/modules/forms/form.model.js';
import '../../src/modules/submissions/submission.model.js';
import '../../src/modules/uploads/upload.model.js';

/**
 * Connect this test file to its own fresh database, empty every collection
 * after each test, and drop the database at the end. Collections are emptied
 * with the raw driver, which bypasses the immutability middleware on purpose.
 */
export function useTestDatabase(): void {
  beforeAll(async () => {
    await mongoose.connect(inject('mongoUri'), { dbName: `test_${randomUUID()}` });
    await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
  });

  afterEach(async () => {
    await Promise.all(
      Object.values(mongoose.connection.collections).map((collection) => collection.deleteMany({})),
    );
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
  });
}
