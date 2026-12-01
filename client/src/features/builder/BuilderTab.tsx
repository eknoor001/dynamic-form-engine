import { deepEqualJson, listFields, type FormSchema } from '@dfe/shared';
import {
  ActionIcon,
  Alert,
  Anchor,
  Box,
  Button,
  Grid,
  Group,
  List,
  Loader,
  Modal,
  Paper,
  Stack,
  Text,
  Tooltip,
} from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { notifications } from '@mantine/notifications';
import {
  IconAlertCircle,
  IconAlertTriangle,
  IconArrowBackUp,
  IconArrowForwardUp,
  IconCircleCheck,
  IconEye,
  IconRestore,
  IconRocket,
} from '@tabler/icons-react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { adminApi, type FormDetail } from '../../api/admin';
import { ApiError } from '../../api/http';
import type { Selection } from './model';
import { PreviewModal } from './PreviewModal';
import { collectProblems } from './problems';
import { PropertiesPanel } from './PropertiesPanel';
import { PublishModal } from './PublishModal';
import { StructureTree } from './StructureTree';
import { useDefinitionSaver, type DefinitionSaveStatus } from './useDefinitionSaver';

const STATUS_TEXT: Record<DefinitionSaveStatus, string> = {
  saved: 'All changes saved',
  unsaved: 'Unsaved changes',
  saving: 'Saving…',
  invalid: 'Not saved: fix the highlighted problem',
  error: "Couldn't save. Retrying…",
  conflict: 'Not saved: changed elsewhere',
};

function SaveStatus({ status }: { status: DefinitionSaveStatus }) {
  const icon =
    status === 'saving' ? (
      <Loader size={14} />
    ) : status === 'saved' ? (
      <IconCircleCheck size={16} color="var(--mantine-color-teal-6)" />
    ) : status === 'unsaved' ? null : (
      <IconAlertCircle size={16} color="var(--mantine-color-orange-6)" />
    );
  return (
    <Group gap={6} role="status" aria-live="polite">
      {icon}
      <Text
        size="sm"
        c={status === 'saved' || status === 'unsaved' || status === 'saving' ? 'dimmed' : 'orange'}
      >
        {STATUS_TEXT[status]}
      </Text>
    </Group>
  );
}

/** Undo/redo history of definitions; quick successive edits (typing) are merged. */
function useHistory() {
  const past = useRef<FormSchema[]>([]);
  const future = useRef<FormSchema[]>([]);
  const lastPush = useRef(0);
  const [sizes, setSizes] = useState({ past: 0, future: 0 });
  const sync = () => setSizes({ past: past.current.length, future: future.current.length });

  return {
    canUndo: sizes.past > 0,
    canRedo: sizes.future > 0,
    record(previous: FormSchema) {
      const now = Date.now();
      if (now - lastPush.current > 800 || past.current.length === 0) past.current.push(previous);
      lastPush.current = now;
      if (past.current.length > 100) past.current.shift();
      future.current = [];
      sync();
    },
    undo(current: FormSchema): FormSchema | null {
      const previous = past.current.pop();
      if (!previous) return null;
      future.current.push(current);
      lastPush.current = 0;
      sync();
      return previous;
    },
    redo(current: FormSchema): FormSchema | null {
      const next = future.current.pop();
      if (!next) return null;
      past.current.push(current);
      lastPush.current = 0;
      sync();
      return next;
    },
    reset() {
      past.current = [];
      future.current = [];
      sync();
    },
  };
}

/** The form builder: structure tree, properties, problems, preview and publishing. */
export function BuilderTab({
  formId,
  detail,
  onReload,
}: {
  formId: string;
  detail: FormDetail;
  onReload: () => void;
}) {
  const queryClient = useQueryClient();
  const [definition, setDefinition] = useState<FormSchema>(detail.draft.definition);
  const [selection, setSelection] = useState<Selection>(null);
  const [previewing, setPreviewing] = useState(false);
  const [publishOpen, setPublishOpen] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const history = useHistory();
  const saver = useDefinitionSaver({ formId, revision: detail.draft.revision });

  const latestNumber = detail.form.latestVersionNumber;
  const latest = useQuery({
    queryKey: ['admin', 'form', formId, 'version', latestNumber],
    queryFn: () => adminApi.getVersion(formId, latestNumber),
    enabled: latestNumber > 0,
    staleTime: Infinity,
  });
  const publishedDefinition = latestNumber > 0 ? (latest.data?.version.definition ?? null) : null;
  const publishedFieldIds = useMemo(
    () =>
      new Set(publishedDefinition ? listFields(publishedDefinition).map((l) => l.field.id) : []),
    [publishedDefinition],
  );

  const problems = useMemo(() => collectProblems(definition), [definition]);
  const problemIds = useMemo(() => new Set(problems.byItem.keys()), [problems]);
  const hasChanges =
    latestNumber === 0 ||
    (publishedDefinition !== null && !deepEqualJson(definition, publishedDefinition));

  const apply = (next: FormSchema, select?: Selection) => {
    history.record(definition);
    setDefinition(next);
    saver.schedule(next, collectProblems(next).canSave);
    if (select !== undefined) setSelection(select);
  };

  const undo = () => {
    const previous = history.undo(definition);
    if (previous) {
      setDefinition(previous);
      saver.schedule(previous, collectProblems(previous).canSave);
    }
  };
  const redo = () => {
    const next = history.redo(definition);
    if (next) {
      setDefinition(next);
      saver.schedule(next, collectProblems(next).canSave);
    }
  };
  useHotkeys([
    ['mod+Z', undo],
    ['mod+shift+Z', redo],
    ['mod+Y', redo],
  ]);

  const publish = async () => {
    setPublishing(true);
    try {
      const revision = await saver.flush();
      const { version, draftRevision } = await adminApi.publish(formId, revision);
      saver.resetRevision(draftRevision);
      setPublishOpen(false);
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      notifications.show({
        color: 'teal',
        title: `Version ${version.versionNumber} is live`,
        message: 'Users now get this version; open drafts move to it when reopened.',
      });
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Could not publish',
        message: err instanceof Error ? err.message : 'Please try again.',
      });
    } finally {
      setPublishing(false);
    }
  };

  const discard = async () => {
    setConfirmDiscard(false);
    try {
      await saver.flush().catch(() => undefined);
      const { draft } = await adminApi.discardDraft(formId, saver.currentRevision());
      setDefinition(draft.definition);
      saver.resetRevision(draft.revision);
      history.reset();
      setSelection(null);
      notifications.show({ message: `Changes discarded. Back to version ${latestNumber}.` });
    } catch (err) {
      notifications.show({
        color: 'red',
        title: 'Could not discard changes',
        message: err instanceof ApiError ? err.message : 'Please reload and try again.',
      });
    }
  };

  const selectedProblems = selection ? (problems.byItem.get(selection.id) ?? []) : [];

  return (
    <Stack gap="md">
      <Paper withBorder radius="md" p="xs" px="sm">
        <Group justify="space-between" gap="xs">
          <Group gap={4}>
            <Tooltip label="Undo (Ctrl+Z)">
              <ActionIcon
                variant="subtle"
                aria-label="Undo"
                onClick={undo}
                disabled={!history.canUndo}
              >
                <IconArrowBackUp size={18} />
              </ActionIcon>
            </Tooltip>
            <Tooltip label="Redo (Ctrl+Shift+Z)">
              <ActionIcon
                variant="subtle"
                aria-label="Redo"
                onClick={redo}
                disabled={!history.canRedo}
              >
                <IconArrowForwardUp size={18} />
              </ActionIcon>
            </Tooltip>
            <Box ml="xs">
              <SaveStatus status={saver.status} />
            </Box>
          </Group>
          <Group gap="xs">
            <Button
              variant="default"
              size="sm"
              leftSection={<IconEye size={16} />}
              onClick={() => setPreviewing(true)}
            >
              Preview
            </Button>
            {latestNumber > 0 && hasChanges && (
              <Button
                variant="subtle"
                color="gray"
                size="sm"
                leftSection={<IconRestore size={16} />}
                onClick={() => setConfirmDiscard(true)}
              >
                Discard changes
              </Button>
            )}
            <Button
              size="sm"
              leftSection={<IconRocket size={16} />}
              onClick={() => setPublishOpen(true)}
              disabled={!hasChanges || saver.status === 'conflict'}
            >
              {hasChanges ? `Publish v${latestNumber + 1}` : 'Published'}
            </Button>
          </Group>
        </Group>
      </Paper>

      {saver.status === 'conflict' && (
        <Alert
          color="red"
          variant="light"
          icon={<IconAlertCircle size={18} />}
          title="Someone else changed this form"
        >
          <Group justify="space-between">
            <Text size="sm">
              Your latest edits here were not saved. Reload to see the current draft.
            </Text>
            <Button size="xs" color="red" variant="light" onClick={onReload}>
              Reload
            </Button>
          </Group>
        </Alert>
      )}

      {problems.list.length > 0 && (
        <Alert color="orange" variant="light" icon={<IconAlertTriangle size={18} />} p="sm">
          <Text size="sm" fw={500}>
            {problems.list.length === 1 ? '1 thing needs' : `${problems.list.length} things need`}{' '}
            fixing before you can publish:
          </Text>
          <List size="sm" spacing={2} mt={4}>
            {problems.list.slice(0, 6).map((problem, i) => (
              <List.Item key={`${problem.message}-${i}`}>
                {problem.selection ? (
                  <Anchor
                    component="button"
                    type="button"
                    size="sm"
                    onClick={() => setSelection(problem.selection)}
                  >
                    {problem.message}
                  </Anchor>
                ) : (
                  problem.message
                )}
              </List.Item>
            ))}
          </List>
          {problems.list.length > 6 && (
            <Text size="xs" c="dimmed" mt={4}>
              …and {problems.list.length - 6} more
            </Text>
          )}
        </Alert>
      )}

      <Grid gap="md">
        <Grid.Col span={{ base: 12, md: 7 }}>
          <StructureTree
            definition={definition}
            selection={selection}
            problemIds={problemIds}
            onSelect={setSelection}
            onChange={apply}
          />
        </Grid.Col>
        <Grid.Col span={{ base: 12, md: 5 }}>
          <Box style={{ position: 'sticky', top: 76 }}>
            <PropertiesPanel
              definition={definition}
              selection={selection}
              publishedFieldIds={publishedFieldIds}
              problems={selectedProblems}
              onChange={apply}
            />
          </Box>
        </Grid.Col>
      </Grid>

      <PreviewModal
        opened={previewing}
        onClose={() => setPreviewing(false)}
        title={`Preview: ${detail.form.title}`}
        definition={definition}
      />
      <PublishModal
        opened={publishOpen}
        onClose={() => setPublishOpen(false)}
        onConfirm={() => void publish()}
        publishing={publishing}
        nextVersion={latestNumber + 1}
        published={publishedDefinition}
        draft={definition}
        problems={problems.list}
      />
      <Modal
        opened={confirmDiscard}
        onClose={() => setConfirmDiscard(false)}
        title="Discard changes?"
        centered
      >
        <Stack>
          <Text size="sm">
            All changes since version {latestNumber} will be thrown away. The live form is not
            affected.
          </Text>
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setConfirmDiscard(false)}>
              Keep editing
            </Button>
            <Button color="red" onClick={() => void discard()}>
              Discard changes
            </Button>
          </Group>
        </Stack>
      </Modal>
    </Stack>
  );
}
