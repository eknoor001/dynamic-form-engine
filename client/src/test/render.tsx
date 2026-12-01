import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render } from '@testing-library/react';
import { RouterProvider } from 'react-router';
import { createTestRouter } from '../app/router';
import { theme } from '../app/theme';

/** Render the app's routes at a path, with the same providers as production. */
export function renderRoute(path = '/') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MantineProvider theme={theme}>
      <QueryClientProvider client={queryClient}>
        <RouterProvider router={createTestRouter(path)} />
      </QueryClientProvider>
    </MantineProvider>,
  );
}
