import type { UserRole } from '@dfe/shared';
import { Center, Loader } from '@mantine/core';
import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { ErrorState } from '../../components/States';
import { useCurrentUser } from './useAuth';

function FullPageLoader() {
  return (
    <Center h="60vh">
      <Loader aria-label="Loading" />
    </Center>
  );
}

/** Only for signed-in users (optionally with a given role); others go to the login page. */
export function RequireAuth({ role, children }: { role?: UserRole; children: ReactNode }) {
  const { data: user, isPending, isError, refetch } = useCurrentUser();
  const location = useLocation();

  if (isPending) return <FullPageLoader />;
  if (isError) return <ErrorState onRetry={() => void refetch()} />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (role && user.role !== role) {
    return (
      <ErrorState
        title="Not allowed"
        message="You don't have permission to open this page."
        homeLink
      />
    );
  }
  return children;
}

/** Where to go after signing in: the page the user originally asked for, else the forms list. */
function useAfterSignInPath(): string {
  const location = useLocation();
  const from = (location.state as { from?: string } | null)?.from;
  return from && from !== '/login' && from !== '/register' ? from : '/forms';
}

/**
 * Login and register pages: signed-in users are sent on to the app. This is
 * also what moves the user on right after a successful sign-in.
 */
export function RedirectIfSignedIn({ children }: { children: ReactNode }) {
  const { data: user, isPending } = useCurrentUser();
  const target = useAfterSignInPath();
  if (isPending) return <FullPageLoader />;
  if (user) return <Navigate to={target} replace />;
  return children;
}
