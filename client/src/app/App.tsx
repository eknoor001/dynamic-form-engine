import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { RouterProvider } from 'react-router';
import { setSessionExpiredHandler } from '../api/http';
import { ME_KEY } from '../features/auth/useAuth';
import { createQueryClient } from '../lib/query-client';
import { createAppRouter } from './router';
import { cssVariablesResolver, theme } from './theme';

export function App() {
  const [queryClient] = useState(createQueryClient);
  const [router] = useState(createAppRouter);

  // When the session cannot be renewed, treat the user as signed out (guards redirect to /login).
  useEffect(() => {
    setSessionExpiredHandler(() => queryClient.setQueryData(ME_KEY, null));
    return () => setSessionExpiredHandler(null);
  }, [queryClient]);

  return (
    <MantineProvider
      theme={theme}
      cssVariablesResolver={cssVariablesResolver}
      defaultColorScheme="auto"
    >
      <Notifications position="top-right" />
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={router} />
      </QueryClientProvider>
    </MantineProvider>
  );
}
