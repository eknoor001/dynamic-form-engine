import type { FormSchema } from '@dfe/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi } from '../../api/admin';
import { ApiError } from '../../api/http';

export type DefinitionSaveStatus =
  'saved' | 'unsaved' | 'saving' | 'invalid' | 'error' | 'conflict';

/**
 * Autosave for the admin's draft definition: debounced, one request at a
 * time, sending the revision it is based on. Drafts that are structurally
 * invalid (e.g. a question without a label while typing) are held back until
 * fixed. Another admin's save in between stops saving with 'conflict'.
 */
export function useDefinitionSaver({
  formId,
  revision,
  delayMs = 1000,
}: {
  formId: string;
  revision: number;
  delayMs?: number;
}) {
  const [status, setStatus] = useState<DefinitionSaveStatus>('saved');
  const revisionRef = useRef(revision);
  const pendingRef = useRef<FormSchema | null>(null);
  const inFlightRef = useRef<Promise<void> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stoppedRef = useRef(false);
  const retryRef = useRef<() => void>(() => undefined);

  const clearTimer = () => {
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = null;
  };

  const runOnce = useCallback(async () => {
    const definition = pendingRef.current;
    if (definition === null || stoppedRef.current) return;
    pendingRef.current = null;
    setStatus('saving');
    try {
      const { draft } = await adminApi.saveDraft(formId, {
        definition,
        revision: revisionRef.current,
      });
      revisionRef.current = draft.revision;
      setStatus(pendingRef.current ? 'unsaved' : 'saved');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'REVISION_CONFLICT') {
        stoppedRef.current = true;
        setStatus('conflict');
        return;
      }
      pendingRef.current ??= definition;
      setStatus(err instanceof ApiError && err.code === 'VALIDATION_ERROR' ? 'invalid' : 'error');
      timerRef.current = setTimeout(() => retryRef.current(), 5000);
    }
  }, [formId]);

  const kick = useCallback(async () => {
    clearTimer();
    while (inFlightRef.current !== null) await inFlightRef.current;
    while (pendingRef.current !== null && !stoppedRef.current && timerRef.current === null) {
      inFlightRef.current = runOnce().finally(() => {
        inFlightRef.current = null;
      });
      await inFlightRef.current;
    }
  }, [runOnce]);

  useEffect(() => {
    retryRef.current = () => {
      timerRef.current = null;
      void kick();
    };
  }, [kick]);

  /** Queue a save of `definition`; `canSave` false holds it back as 'invalid'. */
  const schedule = useCallback(
    (definition: FormSchema, canSave: boolean) => {
      if (stoppedRef.current) return;
      clearTimer();
      if (!canSave) {
        pendingRef.current = null;
        setStatus('invalid');
        return;
      }
      pendingRef.current = definition;
      setStatus('unsaved');
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void kick();
      }, delayMs);
    },
    [delayMs, kick],
  );

  /** Save now. Resolves with the latest revision; rejects if saving is not possible. */
  const flush = useCallback(async (): Promise<number> => {
    clearTimer();
    await kick();
    if (stoppedRef.current)
      throw new Error('This form was changed by someone else. Reload it first.');
    if (pendingRef.current !== null) throw new Error('Your changes could not be saved.');
    return revisionRef.current;
  }, [kick]);

  /** After publishing or discarding, continue from the server's new revision. */
  const resetRevision = useCallback((next: number) => {
    revisionRef.current = next;
    setStatus('saved');
  }, []);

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

  return { status, schedule, flush, resetRevision, currentRevision: () => revisionRef.current };
}
