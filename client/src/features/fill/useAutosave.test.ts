import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserDraft } from '../../api/types';
import { apiError, mockApi } from '../../test/mock-api';
import { useAutosave } from './useAutosave';

const draftAt = (revision: number, answers = {}): UserDraft => ({
  id: 'd1',
  formId: 'f1',
  versionId: 'v1',
  versionNumber: 1,
  answers,
  notices: [],
  currentStepId: null,
  revision,
  updatedAt: new Date().toISOString(),
});

function setup(onConflict = vi.fn(), onSaved = vi.fn()) {
  return renderHook(() =>
    useAutosave({ formId: 'f1', versionId: 'v1', revision: 3, delayMs: 500, onSaved, onConflict }),
  );
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('useAutosave', () => {
  it('waits for a pause in typing, then saves once with the latest answers', async () => {
    const calls = mockApi({
      'PUT /forms/f1/draft': ({ body }) => ({
        body: { draft: draftAt((body as { revision: number }).revision + 1) },
      }),
    });
    const { result } = setup();

    act(() => result.current.schedule({ answers: { a: 'A' }, currentStepId: null }));
    act(() => result.current.schedule({ answers: { a: 'AB' }, currentStepId: null }));
    expect(result.current.status).toBe('unsaved');
    expect(calls).toHaveLength(0);

    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(calls).toHaveLength(1);
    expect(calls[0]?.body).toEqual({
      answers: { a: 'AB' },
      currentStepId: null,
      versionId: 'v1',
      revision: 3,
    });
    expect(result.current.status).toBe('saved');
  });

  it('sends the new revision with the next save, and flush resolves with it', async () => {
    const calls = mockApi({
      'PUT /forms/f1/draft': ({ body }) => ({
        body: { draft: draftAt((body as { revision: number }).revision + 1) },
      }),
    });
    const { result } = setup();

    act(() => result.current.schedule({ answers: { a: '1' }, currentStepId: null }));
    await act(() => vi.advanceTimersByTimeAsync(600));
    act(() => result.current.schedule({ answers: { a: '2' }, currentStepId: null }));

    let revision = 0;
    await act(async () => {
      revision = await result.current.flush();
    });
    expect(calls.map((c) => (c.body as { revision: number }).revision)).toEqual([3, 4]);
    expect(revision).toBe(5);
  });

  it('stops and reports unsaved answers when the form was updated', async () => {
    mockApi({ 'PUT /forms/f1/draft': apiError(409, 'FORM_UPDATED') });
    const onConflict = vi.fn();
    const { result } = setup(onConflict);

    act(() => result.current.schedule({ answers: { a: 'typed' }, currentStepId: 'stp_1' }));
    await act(() => vi.advanceTimersByTimeAsync(600));

    expect(onConflict).toHaveBeenCalledWith('FORM_UPDATED', {
      answers: { a: 'typed' },
      currentStepId: 'stp_1',
    });
    await expect(result.current.flush()).rejects.toMatchObject({ code: 'FORM_UPDATED' });
  });

  it('shows an error and retries after a failed save', async () => {
    let attempts = 0;
    mockApi({
      'PUT /forms/f1/draft': () => {
        attempts += 1;
        return attempts === 1 ? apiError(500, 'INTERNAL_ERROR') : { body: { draft: draftAt(4) } };
      },
    });
    const { result } = setup();

    act(() => result.current.schedule({ answers: { a: 'x' }, currentStepId: null }));
    await act(() => vi.advanceTimersByTimeAsync(600));
    expect(result.current.status).toBe('error');

    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(attempts).toBe(2);
    expect(result.current.status).toBe('saved');
  });
});
