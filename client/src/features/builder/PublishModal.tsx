import { FIELD_TYPE_INFO, type FormSchema } from '@dfe/shared';
import { Alert, Badge, Button, Group, List, Modal, Stack, Text } from '@mantine/core';
import { IconAlertTriangle, IconInfoCircle } from '@tabler/icons-react';
import { useMemo } from 'react';
import { diffDefinitions } from './model';
import type { Problem } from './problems';

/**
 * Confirms a publish and shows what changes for users compared with the
 * current live version, and how existing drafts will be moved across.
 */
export function PublishModal({
  opened,
  onClose,
  onConfirm,
  publishing,
  nextVersion,
  published,
  draft,
  problems,
}: {
  opened: boolean;
  onClose: () => void;
  onConfirm: () => void;
  publishing: boolean;
  nextVersion: number;
  published: FormSchema | null;
  draft: FormSchema;
  problems: Problem[];
}) {
  const diff = useMemo(() => diffDefinitions(published, draft), [published, draft]);
  const blocked = problems.length > 0;

  return (
    <Modal
      opened={opened}
      onClose={onClose}
      title={`Publish version ${nextVersion}`}
      size="lg"
      centered
    >
      <Stack gap="md">
        {blocked ? (
          <Alert
            color="orange"
            variant="light"
            icon={<IconAlertTriangle size={18} />}
            title="Fix these first"
          >
            <List size="sm" spacing={2}>
              {problems.map((p, i) => (
                <List.Item key={`${p.message}-${i}`}>{p.message}</List.Item>
              ))}
            </List>
          </Alert>
        ) : (
          <>
            {published === null ? (
              <Text size="sm">
                This is the first version. Once published, users can start filling in the form.
              </Text>
            ) : (
              <Stack gap="xs">
                <Text size="sm" fw={500}>
                  Changes since version {nextVersion - 1}
                </Text>
                {diff.added.length + diff.removed.length + diff.changed.length === 0 && (
                  <Text size="sm" c="dimmed">
                    {diff.structureChanged
                      ? 'Steps or sections were reorganised or renamed; no questions changed.'
                      : 'No question changes.'}
                  </Text>
                )}
                {diff.added.length > 0 && (
                  <div>
                    <Badge color="teal" variant="light" mb={4}>
                      {diff.added.length} added
                    </Badge>
                    <List size="sm" spacing={2}>
                      {diff.added.map((f) => (
                        <List.Item key={f.id}>
                          {f.label}{' '}
                          <Text span c="dimmed" size="xs">
                            ({FIELD_TYPE_INFO[f.type].label}
                            {f.required ? ', required' : ''})
                          </Text>
                        </List.Item>
                      ))}
                    </List>
                  </div>
                )}
                {diff.changed.length > 0 && (
                  <div>
                    <Badge color="blue" variant="light" mb={4}>
                      {diff.changed.length} changed
                    </Badge>
                    <List size="sm" spacing={2}>
                      {diff.changed.map((c) => (
                        <List.Item key={c.field.id}>
                          {c.field.label}:{' '}
                          <Text span c="dimmed" size="sm">
                            {c.changes.join('; ')}
                          </Text>
                        </List.Item>
                      ))}
                    </List>
                  </div>
                )}
                {diff.removed.length > 0 && (
                  <div>
                    <Badge color="red" variant="light" mb={4}>
                      {diff.removed.length} removed
                    </Badge>
                    <List size="sm" spacing={2}>
                      {diff.removed.map((f) => (
                        <List.Item key={f.id}>{f.label}</List.Item>
                      ))}
                    </List>
                  </div>
                )}
              </Stack>
            )}
            {published !== null && (
              <Alert color="blue" variant="light" icon={<IconInfoCircle size={18} />} p="sm">
                <Text size="sm">
                  Users with a draft are moved to version {nextVersion} the next time they open it.
                  Answers to renamed or moved questions are kept, answers to removed questions are
                  kept but hidden, and users are asked to answer new required questions and fix
                  answers that no longer fit. Submitted forms are not affected.
                </Text>
              </Alert>
            )}
          </>
        )}

        <Group justify="flex-end">
          <Button variant="default" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={onConfirm} loading={publishing} disabled={blocked}>
            Publish version {nextVersion}
          </Button>
        </Group>
      </Stack>
    </Modal>
  );
}
