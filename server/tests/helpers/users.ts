import type { UserRole } from '@dfe/shared';
import { signAccessToken } from '../../src/modules/auth/tokens.js';
import { UserModel } from '../../src/modules/auth/user.model.js';

let counter = 0;

/** Create a user directly in the database and return an access-token cookie for them. */
export async function createUserWithCookie(role: UserRole) {
  counter += 1;
  const user = await UserModel.create({
    email: `${role}${counter}@example.com`,
    name: `${role} ${counter}`,
    role,
    passwordHash: 'not-used-in-these-tests',
  });
  const token = await signAccessToken({ userId: user.id as string, role });
  return { user, cookie: `dfe_at=${token}` };
}
