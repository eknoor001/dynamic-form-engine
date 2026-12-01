import {
  ActionIcon,
  Anchor,
  Badge,
  Button,
  Group,
  Menu,
  Modal,
  Paper,
  Stack,
  Switch,
  Table,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconArchive, IconArchiveOff, IconDots, IconPencil, IconPlus } from '@tabler/icons-react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate } from 'react-router';
import { adminApi, type AdminFormSummary } from '../../api/admin';
import { ApiError } from '../../api/http';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { formatDate } from '../../lib/format';

function FormStatus({ form }: { form: AdminFormSummary }) {
  return (
    <Group gap={6}>
      {form.archivedAt ? (
        <Badge color="gray" variant="light">
          Archived
        </Badge>
      ) : form.latestVersionNumber === 0 ? (
        <Badge color="yellow" variant="light">
          Not published
        </Badge>
      ) : (
        <Badge color="teal" variant="light">
          Live · v{form.latestVersionNumber}
        </Badge>
      )}
      {form.hasUnpublishedChanges && form.latestVersionNumber > 0 && (
        <Badge color="orange" variant="light">
          Unpublished changes
        </Badge>
      )}
    </Group>
  );
}

function NewFormModal({ opened, onClose }: { opened: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { register, handleSubmit, formState, reset } = useForm({
    defaultValues: { title: '', description: '' },
  });
  const create = useMutation({
    mutationFn: adminApi.createForm,
    onSuccess: async ({ form }) => {
      await queryClient.invalidateQueries({ queryKey: ['admin', 'forms'] });
      reset();
      onClose();
      void navigate(`/admin/forms/${form.id}`);
    },
  });

  return (
    <Modal opened={opened} onClose={onClose} title="New form" centered>
      <form onSubmit={handleSubmit((values) => create.mutate(values))} noValidate>
        <Stack>
          <TextInput
            label="Title"
            placeholder="e.g. Supplier onboarding"
            required
            data-autofocus
            error={formState.errors.title?.message}
            {...register('title', {
              validate: (v) => v.trim() !== '' || 'Give the form a title',
            })}
          />
          <Textarea
            label="Description"
            description="Shown to users above the form"
            autosize
            minRows={2}
            {...register('description')}
          />
          {create.error && (
            <Text c="red" size="sm">
              {create.error instanceof ApiError
                ? create.error.message
                : 'Could not create the form.'}
            </Text>
          )}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Create and edit
            </Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

/** Admin home: every form template, its status, and the way into the builder. */
export function AdminFormsPage() {
  const [includeArchived, setIncludeArchived] = useState(false);
  const [creating, setCreating] = useState(false);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['admin', 'forms', { includeArchived }],
    queryFn: () => adminApi.listForms(includeArchived),
  });

  const archive = useMutation({
    mutationFn: ({ id, archived }: { id: string; archived: boolean }) =>
      adminApi.archive(id, archived),
    onSuccess: ({ form }) => {
      void queryClient.invalidateQueries({ queryKey: ['admin', 'forms'] });
      notifications.show({
        message: form.archivedAt
          ? `"${form.title}" is archived and hidden from users.`
          : `"${form.title}" is active again.`,
      });
    },
  });

  return (
    <Stack gap="lg">
      <Group justify="space-between" align="flex-end">
        <div>
          <Title order={2}>Form templates</Title>
          <Text c="dimmed">
            Design forms and publish new versions. Users always get the latest published version.
          </Text>
        </div>
        <Button leftSection={<IconPlus size={16} />} onClick={() => setCreating(true)}>
          New form
        </Button>
      </Group>

      <Switch
        label="Show archived forms"
        checked={includeArchived}
        onChange={(e) => setIncludeArchived(e.currentTarget.checked)}
      />

      {query.isPending && <LoadingState label="Loading forms" />}
      {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {query.data?.forms.length === 0 && (
        <EmptyState title="No forms yet">
          <Button variant="light" onClick={() => setCreating(true)}>
            Create the first form
          </Button>
        </EmptyState>
      )}

      {query.data && query.data.forms.length > 0 && (
        <Paper withBorder radius="md">
          <Table.ScrollContainer minWidth={640}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Form</Table.Th>
                  <Table.Th>Status</Table.Th>
                  <Table.Th>Last edited</Table.Th>
                  <Table.Th w={48} />
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {query.data.forms.map((form) => (
                  <Table.Tr key={form.id}>
                    <Table.Td>
                      <Anchor component={Link} to={`/admin/forms/${form.id}`} fw={500}>
                        {form.title}
                      </Anchor>
                      {form.description && (
                        <Text size="xs" c="dimmed" lineClamp={1}>
                          {form.description}
                        </Text>
                      )}
                    </Table.Td>
                    <Table.Td>
                      <FormStatus form={form} />
                    </Table.Td>
                    <Table.Td>
                      <Text size="sm">{formatDate(form.lastEditedAt)}</Text>
                    </Table.Td>
                    <Table.Td>
                      <Menu position="bottom-end" withinPortal>
                        <Menu.Target>
                          <ActionIcon
                            variant="subtle"
                            color="gray"
                            aria-label={`Actions for ${form.title}`}
                          >
                            <IconDots size={18} />
                          </ActionIcon>
                        </Menu.Target>
                        <Menu.Dropdown>
                          <Menu.Item
                            component={Link}
                            to={`/admin/forms/${form.id}`}
                            leftSection={<IconPencil size={16} />}
                          >
                            Edit
                          </Menu.Item>
                          {form.archivedAt ? (
                            <Menu.Item
                              leftSection={<IconArchiveOff size={16} />}
                              onClick={() => archive.mutate({ id: form.id, archived: false })}
                            >
                              Unarchive
                            </Menu.Item>
                          ) : (
                            <Menu.Item
                              leftSection={<IconArchive size={16} />}
                              onClick={() => archive.mutate({ id: form.id, archived: true })}
                            >
                              Archive
                            </Menu.Item>
                          )}
                        </Menu.Dropdown>
                      </Menu>
                    </Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
      )}

      <NewFormModal opened={creating} onClose={() => setCreating(false)} />
    </Stack>
  );
}
