import type { FormSchema } from '@dfe/shared';
import {
  ActionIcon,
  Anchor,
  Badge,
  Breadcrumbs,
  Button,
  Group,
  Modal,
  Paper,
  Stack,
  Table,
  Tabs,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconEye, IconPencil } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useParams } from 'react-router';
import { adminApi, type AdminForm, type FormDetail } from '../../api/admin';
import { ApiError } from '../../api/http';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { formatDate } from '../../lib/format';
import { BuilderTab } from './BuilderTab';
import { PreviewModal } from './PreviewModal';

function EditDetailsModal({
  form,
  opened,
  onClose,
}: {
  form: AdminForm;
  opened: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const { register, handleSubmit, formState } = useForm({
    values: { title: form.title, description: form.description },
  });
  const save = useMutation({
    mutationFn: (values: { title: string; description: string }) =>
      adminApi.updateForm(form.id, values),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['admin'] });
      onClose();
    },
  });

  return (
    <Modal opened={opened} onClose={onClose} title="Form details" centered>
      <form onSubmit={handleSubmit((values) => save.mutate(values))} noValidate>
        <Stack>
          <TextInput
            label="Title"
            required
            error={formState.errors.title?.message}
            {...register('title', { validate: (v) => v.trim() !== '' || 'Give the form a title' })}
          />
          <Textarea label="Description" autosize minRows={2} {...register('description')} />
          <Text size="xs" c="dimmed">
            The title and description are not versioned: changes show immediately, without
            publishing.
          </Text>
          {save.error && (
            <Text c="red" size="sm">
              {save.error instanceof ApiError ? save.error.message : 'Could not save.'}
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={save.isPending}>
              Save
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

function VersionsTab({ formId, detail }: { formId: string; detail: FormDetail }) {
  const [preview, setPreview] = useState<{ number: number; definition: FormSchema } | null>(null);
  const open = async (versionNumber: number) => {
    try {
      const { version } = await adminApi.getVersion(formId, versionNumber);
      setPreview({ number: versionNumber, definition: version.definition });
    } catch (err) {
      notifications.show({
        color: 'red',
        message: err instanceof ApiError ? err.message : 'Could not load the version.',
      });
    }
  };

  if (detail.versions.length === 0) {
    return <EmptyState title="Not published yet">Publish the form to create version 1.</EmptyState>;
  }
  return (
    <>
      <Paper withBorder radius="md">
        <Table.ScrollContainer minWidth={480}>
          <Table verticalSpacing="sm">
            <Table.Thead>
              <Table.Tr>
                <Table.Th>Version</Table.Th>
                <Table.Th>Published</Table.Th>
                <Table.Th>By</Table.Th>
                <Table.Th w={110} />
              </Table.Tr>
            </Table.Thead>
            <Table.Tbody>
              {detail.versions.map((v) => (
                <Table.Tr key={v.id}>
                  <Table.Td>
                    <Group gap={6}>
                      v{v.versionNumber}
                      {v.versionNumber === detail.form.latestVersionNumber && (
                        <Badge size="xs" color="teal" variant="light">
                          Live
                        </Badge>
                      )}
                    </Group>
                  </Table.Td>
                  <Table.Td>{formatDate(v.publishedAt)}</Table.Td>
                  <Table.Td>{v.publishedBy?.name ?? '—'}</Table.Td>
                  <Table.Td>
                    <Button
                      size="xs"
                      variant="subtle"
                      leftSection={<IconEye size={14} />}
                      onClick={() => void open(v.versionNumber)}
                    >
                      View
                    </Button>
                  </Table.Td>
                </Table.Tr>
              ))}
            </Table.Tbody>
          </Table>
        </Table.ScrollContainer>
      </Paper>
      <Text size="xs" c="dimmed" mt="xs">
        Published versions never change. Each submission stays linked to the version it was filled
        in on.
      </Text>
      <PreviewModal
        opened={preview !== null}
        onClose={() => setPreview(null)}
        title={`${detail.form.title}: version ${preview?.number ?? ''}`}
        definition={preview?.definition ?? null}
      />
    </>
  );
}

function SubmissionsTab({ formId }: { formId: string }) {
  const query = useQuery({
    queryKey: ['admin', 'form', formId, 'submissions'],
    queryFn: () => adminApi.listSubmissions(formId),
  });
  if (query.isPending) return <LoadingState label="Loading submissions" />;
  if (query.isError) return <ErrorState error={query.error} onRetry={() => void query.refetch()} />;
  if (query.data.submissions.length === 0) return <EmptyState title="No submissions yet" />;

  return (
    <Paper withBorder radius="md">
      <Table.ScrollContainer minWidth={560}>
        <Table verticalSpacing="sm" highlightOnHover>
          <Table.Thead>
            <Table.Tr>
              <Table.Th>Submitted by</Table.Th>
              <Table.Th>Version</Table.Th>
              <Table.Th>Submitted</Table.Th>
            </Table.Tr>
          </Table.Thead>
          <Table.Tbody>
            {query.data.submissions.map((s) => (
              <Table.Tr key={s.id}>
                <Table.Td>
                  <Anchor component={Link} to={`/submissions/${s.id}`}>
                    {s.submittedBy?.name ?? 'Deleted user'}
                  </Anchor>
                  {s.submittedBy && (
                    <Text size="xs" c="dimmed">
                      {s.submittedBy.email}
                    </Text>
                  )}
                </Table.Td>
                <Table.Td>v{s.versionNumber}</Table.Td>
                <Table.Td>{formatDate(s.submittedAt)}</Table.Td>
              </Table.Tr>
            ))}
          </Table.Tbody>
        </Table>
      </Table.ScrollContainer>
    </Paper>
  );
}

/** Admin page for one form: build and publish it, see its versions and submissions. */
export function FormBuilderPage() {
  const { formId = '' } = useParams();
  const [tab, setTab] = useState<string | null>('builder');
  const [editing, setEditing] = useState(false);
  const [builderKey, setBuilderKey] = useState(0);
  const query = useQuery({
    queryKey: ['admin', 'form', formId],
    queryFn: () => adminApi.getForm(formId),
    refetchOnWindowFocus: false,
  });

  if (query.isPending) return <LoadingState label="Loading form" />;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <ErrorState
        title={notFound ? 'Form not found' : 'Could not load the form'}
        error={query.error}
        onRetry={notFound ? undefined : () => void query.refetch()}
      />
    );
  }

  const { form } = query.data;
  const reload = async () => {
    await query.refetch();
    setBuilderKey((k) => k + 1);
  };

  return (
    <Stack gap="md" pb="xl">
      <Breadcrumbs>
        <Anchor component={Link} to="/admin" size="sm">
          Form templates
        </Anchor>
        <Text size="sm">{form.title}</Text>
      </Breadcrumbs>

      <Group justify="space-between" align="flex-start">
        <div>
          <Group gap="xs">
            <Title order={2}>{form.title}</Title>
            <ActionIcon
              variant="subtle"
              color="gray"
              aria-label="Edit form details"
              onClick={() => setEditing(true)}
            >
              <IconPencil size={16} />
            </ActionIcon>
            {form.archivedAt ? (
              <Badge color="gray" variant="light">
                Archived
              </Badge>
            ) : form.latestVersionNumber > 0 ? (
              <Badge color="teal" variant="light">
                Live · v{form.latestVersionNumber}
              </Badge>
            ) : (
              <Badge color="yellow" variant="light">
                Not published
              </Badge>
            )}
          </Group>
          {form.description && <Text c="dimmed">{form.description}</Text>}
        </div>
      </Group>

      <Tabs value={tab} onChange={setTab} keepMounted={false}>
        <Tabs.List>
          <Tabs.Tab value="builder">Builder</Tabs.Tab>
          <Tabs.Tab value="versions">Versions ({query.data.versions.length})</Tabs.Tab>
          <Tabs.Tab value="submissions">Submissions</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="builder" pt="md" keepMounted>
          <BuilderTab
            key={builderKey}
            formId={formId}
            detail={query.data}
            onReload={() => void reload()}
          />
        </Tabs.Panel>
        <Tabs.Panel value="versions" pt="md">
          <VersionsTab formId={formId} detail={query.data} />
        </Tabs.Panel>
        <Tabs.Panel value="submissions" pt="md">
          <SubmissionsTab formId={formId} />
        </Tabs.Panel>
      </Tabs>

      <EditDetailsModal form={form} opened={editing} onClose={() => setEditing(false)} />
    </Stack>
  );
}
