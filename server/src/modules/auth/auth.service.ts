import { env } from '../../config/env.js';
import { HttpError } from '../../middleware/errors.js';
import type { AuthUser } from './auth.types.js';
import { getDummyHash, hashPassword, verifyPassword } from './password.js';
import { SessionModel } from './session.model.js';
import { createRefreshToken, hashToken, signAccessToken } from './tokens.js';
import { UserModel, type UserDocument } from './user.model.js';

/**
 * When two tabs refresh at the same moment, the slower one presents the token
 * the faster one just rotated. Inside this window that is treated as a race,
 * not as theft.
 */
const ROTATION_GRACE_MS = 15_000;

export function toAuthUser(user: UserDocument): AuthUser {
  return { id: user.id as string, email: user.email, name: user.name, role: user.role };
}

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
}

function refreshExpiry(): Date {
  return new Date(Date.now() + env.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
}

/** Start a new session and issue both tokens. */
export async function startSession(user: UserDocument, userAgent?: string): Promise<IssuedTokens> {
  const refreshToken = createRefreshToken();
  await SessionModel.create({
    userId: user._id,
    tokenHash: hashToken(refreshToken),
    userAgent: userAgent?.slice(0, 500),
    expiresAt: refreshExpiry(),
  });
  const accessToken = await signAccessToken({ userId: user.id as string, role: user.role });
  return { accessToken, refreshToken };
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<UserDocument> {
  const email = input.email.toLowerCase();
  if (await UserModel.exists({ email })) {
    throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
  }
  try {
    return await UserModel.create({
      name: input.name,
      email,
      passwordHash: await hashPassword(input.password),
      role: 'user',
    });
  } catch (err) {
    if (typeof err === 'object' && err !== null && 'code' in err && err.code === 11000) {
      throw new HttpError(409, 'EMAIL_TAKEN', 'An account with this email already exists');
    }
    throw err;
  }
}

/** The user for these credentials, or null. Takes the same time either way. */
export async function checkCredentials(
  email: string,
  password: string,
): Promise<UserDocument | null> {
  const user = await UserModel.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const ok = await verifyPassword(password, user?.passwordHash ?? (await getDummyHash()));
  return user && ok ? user : null;
}

const invalidSession = () =>
  new HttpError(401, 'INVALID_SESSION', 'Your session has ended. Please sign in again.');

/**
 * Exchange a refresh token for new tokens (rotation). Presenting a token that
 * was already rotated, outside the grace window, ends that session: it means
 * the token was copied.
 */
export async function rotateSession(
  refreshToken: string,
): Promise<IssuedTokens & { user: UserDocument }> {
  const presented = hashToken(refreshToken);
  const next = createRefreshToken();

  const session = await SessionModel.findOneAndUpdate(
    { tokenHash: presented, expiresAt: { $gt: new Date() } },
    {
      $set: {
        tokenHash: hashToken(next),
        previousTokenHash: presented,
        expiresAt: refreshExpiry(),
      },
    },
    { returnDocument: 'after' },
  );

  if (session === null) {
    const rotated = await SessionModel.findOne({ previousTokenHash: presented });
    if (rotated !== null) {
      const age = Date.now() - (rotated.updatedAt?.getTime() ?? 0);
      if (age > ROTATION_GRACE_MS) await rotated.deleteOne();
    }
    throw invalidSession();
  }

  const user = await UserModel.findById(session.userId);
  if (user === null) {
    await session.deleteOne();
    throw invalidSession();
  }
  const accessToken = await signAccessToken({ userId: user.id as string, role: user.role });
  return { user, accessToken, refreshToken: next };
}

export async function endSession(refreshToken: string | undefined): Promise<void> {
  if (refreshToken) await SessionModel.deleteOne({ tokenHash: hashToken(refreshToken) });
}
