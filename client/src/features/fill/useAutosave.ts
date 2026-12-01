import type { Answers } from '@dfe/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { formsApi } from '../../api/endpoints';
import { ApiError } from '../../api/http';
import type { UserDraft } from '../../api/types';

export type SaveStatus = 'idle' | 'unsaved' | 'saving' | 'saved' | 'error';
export type ConflictCode = 'FORM_UPDATED' | 'REVISION_CONFLICT';

export interface SavePayload {
  answers: Answers;
  currentStepId: string | null;
}

/** Thrown by flush() when saving stopped because the draft changed elsewhere. */
export class SaveConflictError extends Error {
  constructor(public readonly code: ConflictCode) {
    super(code);
  }
}

interface Options {
  formId: string;
  versionId: string;
  revision: number;
  delayMs?: number;
  onSaved: (draft: UserDraft) => void;
  /** Saving stops; `unsaved` holds the changes the server did not accept. */
  onConflict: (code: ConflictCode, unsaved: SavePayload | null) => void;
}

/**
 * Debounced autosave. At most one request is in flight; changes made while
 * saving are sent right after. Failed saves are retried. A version or
 * revision conflict stops saving and is reported once.
 */
export function useAutosave({
  formId,
  versionId,
  revision,
  delayMs = 800,
  onSaved,
  onConflict,
}: Options) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  const revisionRef = useRef(revision);
  const pendingRef = useRef<SavePayload | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const conflictRef = useRef<ConflictCode | null>(null);
  const failedRef = useRef(false);
  const retryRef = useRef<() => void>(() => undefined);
  const callbacks = useRef({ onSaved, onConflict });
  useEffect(() => {
    callbacks.current = { onSaved, onConflict };
  });

  const clearTimer = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const runOnce = useCallback(async () => {
    const payload = pendingRef.current;
    if (payload === null || conflictRef.current !== null) return;
    pendingRef.current = null;
    setStatus('saving');
    try {
      const { draft } = await formsApi.saveDraft(formId, {
        ...payload,
        versionId,
        revision: revisionRef.current,
      });
      revisionRef.current = draft.revision;
      failedRef.current = false;
      setSavedAt(new Date());
      setStatus(pendingRef.current ? 'unsaved' : 'saved');
      callbacks.current.onSaved(draft);
    } catch (err) {
      if (
        err instanceof ApiError &&
        (err.code === 'FORM_UPDATED' || err.code === 'REVISION_CONFLICT')
      ) {
        conflictRef.current = err.code;
        const unsaved = pendingRef.current ?? payload;
        pendingRef.current = null;
        setStatus('idle');
        callbacks.current.onConflict(err.code, unsaved);
        return;
      }
      pendingRef.current ??= payload;
      failedRef.current = true;
      setStatus('error');
    }
  }, [formId, versionId]);

  /**
   * Save now (after any save in flight), and keep saving while changes keep
   * arriving. After a failure, a retry is scheduled instead.
   */
  const kick = useCallback(async () => {
    clearTimer();
    while (inFlightRef.current !== null) await inFlightRef.current;
    while (pendingRef.current !== null && conflictRef.current === null) {
      inFlightRef.current = runOnce().finally(() => {
        inFlightRef.current = null;
      });
      await inFlightRef.current;
      if (failedRef.current) {
        timerRef.current = setTimeout(() => retryRef.current(), 5000);
        return;
      }
    }
  }, [runOnce]);

  useEffect(() => {
    retryRef.current = () => void kick();
  }, [kick]);

  const schedule = useCallback(
    (payload: SavePayload) => {
      if (conflictRef.current !== null) return;
      pendingRef.current = payload;
      setStatus('unsaved');
      clearTimer();
      timerRef.current = setTimeout(() => void kick(), delayMs);
    },
    [delayMs, kick],
  );

  /** Save everything now. Resolves with the draft's latest revision. */
  const flush = useCallback(async (): Promise<number> => {
    await kick();
    // One retry if the last attempt failed (e.g. a brief network error).
    if (pendingRef.current !== null && conflictRef.current === null) await kick();
    if (conflictRef.current !== null) throw new SaveConflictError(conflictRef.current);
    if (pendingRef.current !== null) throw new Error('Your answers could not be saved');
    return revisionRef.current;
  }, [kick]);

  // Warn before closing the tab with unsaved answers; save what we can when leaving the page.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (pendingRef.current !== null || inFlightRef.current !== null) event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => {
      window.removeEventListener('beforeunload', warn);
      void kick();
    };
  }, [kick]);

  /** Stop saving for good, dropping unsaved changes (used before deleting the draft). */
  const stop = useCallback(() => {
    clearTimer();
    pendingRef.current = null;
    conflictRef.current = 'REVISION_CONFLICT';
    setStatus('idle');
  }, []);

  return { status, savedAt, schedule, flush, stop };
}
