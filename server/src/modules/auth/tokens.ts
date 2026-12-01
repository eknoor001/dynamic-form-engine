import { createHash, randomBytes } from 'node:crypto';
import { USER_ROLES, type UserRole } from '@dfe/shared';
import { SignJWT, jwtVerify } from 'jose';
import { env } from '../../config/env.js';

const ISSUER = 'dynamic-form-engine';
const AUDIENCE = 'dynamic-form-engine-api';
const key = new TextEncoder().encode(env.JWT_SECRET);

export interface AccessClaims {
  userId: string;
  role: UserRole;
}

/** Short-lived JWT proving who the caller is. Sent as an httpOnly cookie. */
export function signAccessToken(claims: AccessClaims): Promise<string> {
  return new SignJWT({ role: claims.role })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_MINUTES}m`)
    .sign(key);
}

/** Claims of a valid access token, or null if missing, expired or tampered with. */
export async function verifyAccessToken(token: string): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key, {
      issuer: ISSUER,
      audience: AUDIENCE,
      algorithms: ['HS256'],
    });
    const role = payload.role;
    if (typeof payload.sub !== 'string' || !USER_ROLES.includes(role as UserRole)) return null;
    return { userId: payload.sub, role: role as UserRole };
  } catch {
    return null;
  }
}

/** Opaque random refresh token. Only its hash is stored. */
export function createRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
