import type { Answers } from '@dfe/shared';
import { Badge, Button, Group, Modal, Stack, Text, Title } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconRestore } from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { formsApi } from '../../api/endpoints';
import { ApiError } from '../../api/http';
import type { OpenDraftResponse } from '../../api/types';
import { ErrorState, LoadingState } from '../../components/States';
import { FormRenderer, type SubmitResult } from '../renderer/FormRenderer';
import { carryUnsavedEdits } from './carry-unsaved';
import { ChangeBanner } from './ChangeBanner';
import { SaveIndicator } from './SaveIndicator';
import { SaveConflictError, useAutosave, type ConflictCode, type SavePayload } from './useAutosave';

interface Loaded {
  data: OpenDraftResponse;
  /** Remounts the editor whenever the draft is reloaded. */
  key: number;
  /** Answers to start from when unsaved edits were carried over after a reload. */
  carried: Answers | null;
  carriedCount: number;
  reloadReason: ConflictCode | null;
}

/** Fill in a form: opens (and migrates) the user's draft, then shows the wizard. */
export function FillFormPage() {
  const { formId = '' } = useParams();
  const query = useQuery({
    queryKey: ['draft', formId],
    queryFn: () => formsApi.openDraft(formId),
    staleTime: Infinity,
    gcTime: 0,
    refetchOnWindowFocus: false,
    retry: false,
  });
  const [reloaded, setReloaded] = useState<Loaded | null>(null);

  const current: Loaded | null =
    reloaded ??
    (query.data
      ? { data: query.data, key: 0, carried: null, carriedCount: 0, reloadReason: null }
      : null);

  const reload = async (
    code: ConflictCode,
    unsaved: SavePayload | null,
    lastSaved: Answers,
    oldData: OpenDraftResponse,
  ) => {
    try {
      const data = await formsApi.openDraft(formId);
      let carried: Answers | null = null;
      let carriedCount = 0;
      if (code === 'FORM_UPDATED' && unsaved) {
        const result = carryUnsavedEdits(
          oldData.version.definition,
          data.version.definition,
          lastSaved,
          unsaved.answers,
          data.draft.answers,
        );
        if (result.carried.length > 0) {
          carried = result.answers;
          carriedCount = result.carried.length;
        }
      }
      setReloaded((prev) => ({
        data,
        key: (prev?.key ?? 0) + 1,
        carried,
        carriedCount,
        reloadReason: code,
      }));
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Could not reload the form',
        message: err instanceof ApiError ? err.message : 'Please refresh the page.',
      });
    }
  };

  if (query.isPending) return <LoadingState label="Loading form" />;
  if (query.isError || current === null) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <ErrorState
        title={notFound ? 'Form not available' : 'Could not open the form'}
        message={notFound ? 'This form does not exist or is no longer open.' : undefined}
        error={query.error}
        onRetry={notFound ? undefined : () => void query.refetch()}
        homeLink
      />
    );
  }

  const restart = async () => {
    try {
      await formsApi.deleteDraft(formId);
      const data = await formsApi.openDraft(formId);
      setReloaded((prev) => ({
        data,
        key: (prev?.key ?? 0) + 1,
        carried: null,
        carriedCount: 0,
        reloadReason: null,
      }));
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Could not start over',
        message: err instanceof ApiError ? err.message : 'Please refresh the page.',
      });
    }
  };

  return (
    <DraftEditor
      key={current.key}
      formId={formId}
      loaded={current}
      onReload={reload}
      onRestart={restart}
    />
  );
}

function DraftEditor({
  formId,
  loaded,
  onReload,
  onRestart,
}: {
  formId: string;
  loaded: Loaded;
  onRestart: () => Promise<void>;
  onReload: (
    code: ConflictCode,
    unsaved: SavePayload | null,
    lastSaved: Answers,
    oldData: OpenDraftResponse,
  ) => Promise<void>;
}) {
  const { data, carried } = loaded;
  const { form, draft, version, migration } = data;
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  // Notices from opening the draft stay for the whole visit; fixed ones turn green
  // rather than disappearing (the server prunes them for the next visit).
  const notices = draft.notices;
  const [submitting, setSubmitting] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const lastSaved = useRef<Answers>(draft.answers);
  const stepRef = useRef<string | null>(draft.currentStepId);

  const autosave = useAutosave({
    formId,
    versionId: draft.versionId,
    revision: draft.revision,
    onSaved: (saved) => {
      lastSaved.current = saved.answers;
    },
    onConflict: (code, unsaved) => void onReload(code, unsaved, lastSaved.current, data),
  });

  // Edits carried over from before a reload are not on the server yet: save them.
  const { schedule } = autosave;
  useEffect(() => {
    if (carried) schedule({ answers: carried, currentStepId: stepRef.current });
  }, [carried, schedule]);

  const handleSubmit = async (answers: Answers): Promise<SubmitResult | void> => {
    setSubmitting(true);
    try {
      autosave.schedule({ answers, currentStepId: stepRef.current });
      const revision = await autosave.flush();
      const { submission } = await formsApi.submit(formId, {
        versionId: draft.versionId,
        revision,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['forms'] }),
        queryClient.invalidateQueries({ queryKey: ['submissions'] }),
      ]);
      notifications.show({
        color: 'teal',
        title: 'Form submitted',
        message: `Thank you! ${form.title} was submitted.`,
      });
      void navigate(`/submissions/${submission.id}`, { replace: true });
    } catch (err) {
      if (err instanceof SaveConflictError) return; // the form is reloading
      if (err instanceof ApiError && err.code === 'INCOMPLETE') {
        const details = err.details as { errors?: Record<string, string> } | undefined;
        return { fieldErrors: details?.errors ?? {} };
      }
      if (
        err instanceof ApiError &&
        (err.code === 'FORM_UPDATED' || err.code === 'REVISION_CONFLICT')
      ) {
        await onReload(err.code, null, lastSaved.current, data);
        return;
      }
      notifications.show({
        color: 'red',
        title: 'Could not submit',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const startOver = async () => {
    setConfirmReset(false);
    autosave.stop();
    await onRestart();
  };

  return (
    <Stack gap="lg" pb="xl">
      <Group justify="space-between" align="flex-start">
        <div>
          <Group gap="xs">
            <Title order={2}>{form.title}</Title>
            <Badge variant="light" color="gray">
              Version {version.versionNumber}
            </Badge>
          </Group>
          {form.description && <Text c="dimmed">{form.description}</Text>}
        </div>
        <Button
          variant="subtle"
          color="gray"
          size="xs"
          leftSection={<IconRestore size={14} />}
          onClick={() => setConfirmReset(true)}
        >
          Start over
        </Button>
      </Group>

      <ChangeBanner
        migration={migration}
        reloadReason={loaded.reloadReason}
        carriedCount={loaded.carriedCount}
        notices={notices}
      />

      <FormRenderer
        formId={formId}
        definition={version.definition}
        initialAnswers={carried ?? draft.answers}
        initialStepId={draft.currentStepId}
        notices={notices}
        submitting={submitting}
        toolbar={<SaveIndicator status={autosave.status} savedAt={autosave.savedAt} />}
        onChange={(answers, stepId) => {
          stepRef.current = stepId;
          autosave.schedule({ answers, currentStepId: stepId });
        }}
        onSubmit={handleSubmit}
      />

      <Modal
        opened={confirmReset}
        onClose={() => setConfirmReset(false)}
        title="Start over?"
        centered
      >
        <Stack>
          <Text size="sm">
            All your answers for this form will be deleted. This cannot be undone.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirmReset(false)}>
              Cancel
            </Button>
            <Button color="red" onClick={() => void startOver()}>
              Delete my answers
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
