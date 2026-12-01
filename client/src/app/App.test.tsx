import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderRoute } from '../test/render';

function mockFetch(status: number, body: unknown) {
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
}

describe('app shell', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('shows the API as up when the health check succeeds', async () => {
    mockFetch(200, { status: 'ok', database: 'up' });
    renderRoute('/');
    expect(screen.getByRole('heading', { name: 'Dynamic Form Engine' })).toBeInTheDocument();
    expect(await screen.findByText('up')).toBeInTheDocument();
  });

  it('shows the API as down when the health check fails', async () => {
    mockFetch(503, { status: 'degraded', database: 'down' });
    renderRoute('/');
    expect(await screen.findByText('down')).toBeInTheDocument();
  });

  it('renders the not-found page for unknown routes', () => {
    mockFetch(200, {});
    renderRoute('/nope');
    expect(screen.getByRole('heading', { name: 'Page not found' })).toBeInTheDocument();
  });
});
