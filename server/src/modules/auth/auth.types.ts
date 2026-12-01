import type { UserRole } from '@dfe/shared';

/** The signed-in user, as attached to the request and returned by the API. */
export interface AuthUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
}
