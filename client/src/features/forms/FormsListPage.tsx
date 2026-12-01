import { Badge, Button, Card, Group, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconArrowRight } from '@tabler/icons-react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { formsApi } from '../../api/endpoints';
import type { FormListItem } from '../../api/types';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { formatDate } from '../../lib/format';

function StatusBadges({ form }: { form: FormListItem }) {
  return (
    <Group gap={6}>
      {form.draft && (
        <Badge variant="light" color={form.draft.formChangedSince ? 'orange' : 'blue'}>
          {form.draft.formChangedSince ? 'Draft · form updated' : 'Draft in progress'}
        </Badge>
      )}
      {form.submissions.count > 0 && (
        <Badge variant="light" color="teal">
          Submitted {form.submissions.count === 1 ? 'once' : `${form.submissions.count} times`}
        </Badge>
      )}
    </Group>
  );
}

/** The forms a user can fill in, with their own progress on each. */
export function FormsListPage() {
  const query = useQuery({ queryKey: ['forms'], queryFn: formsApi.list });

  return (
    <Stack gap="lg">
      <div>
        <Title order={2}>Forms</Title>
        <Text c="dimmed">Choose a form to fill in. Your progress is saved as you go.</Text>
      </div>

      {query.isPending && <LoadingState label="Loading forms" />}
      {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {query.data?.forms.length === 0 && (
        <EmptyState title="No forms yet">
          <Text size="sm">Forms appear here once an administrator publishes them.</Text>
        </EmptyState>
      )}

      <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="md">
        {query.data?.forms.map((form) => {
          const action = form.draft
            ? 'Continue'
            : form.submissions.count > 0
              ? 'Fill in again'
              : 'Start';
          return (
            <Card key={form.id} withBorder radius="md" padding="lg">
              <Stack gap="sm" h="100%" justify="space-between">
                <Stack gap={6}>
                  <Group justify="space-between" align="flex-start" wrap="nowrap">
                    <Title order={4}>{form.title}</Title>
                    <Badge variant="outline" color="gray" style={{ flexShrink: 0 }}>
                      v{form.latestVersionNumber}
                    </Badge>
                  </Group>
                  {form.description && (
                    <Text size="sm" c="dimmed" lineClamp={3}>
                      {form.description}
                    </Text>
                  )}
                  <StatusBadges form={form} />
                  {form.draft && (
                    <Text size="xs" c="dimmed">
                      Last saved {formatDate(form.draft.updatedAt)}
                    </Text>
                  )}
                </Stack>
                <Button
                  component={Link}
                  to={`/forms/${form.id}`}
                  rightSection={<IconArrowRight size={16} />}
                  variant={form.draft ? 'filled' : 'light'}
                  w="fit-content"
                >
                  {action}
                </Button>
              </Stack>
            </Card>
          );
        })}
      </SimpleGrid>
    </Stack>
  );
}
