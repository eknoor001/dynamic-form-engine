import { Anchor, Badge, Breadcrumbs, Group, Paper, Stack, Table, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { submissionsApi } from '../../api/endpoints';
import { ApiError } from '../../api/http';
import { EmptyState, ErrorState, LoadingState } from '../../components/States';
import { formatDate } from '../../lib/format';
import { AnswersSummary } from '../renderer/AnswersSummary';

/** The signed-in user's own submissions. */
export function SubmissionsListPage() {
  const query = useQuery({ queryKey: ['submissions'], queryFn: submissionsApi.list });

  return (
    <Stack gap="lg">
      <div>
        <Title order={2}>My submissions</Title>
        <Text c="dimmed">Forms you have submitted. Submitted answers never change.</Text>
      </div>

      {query.isPending && <LoadingState label="Loading submissions" />}
      {query.isError && <ErrorState error={query.error} onRetry={() => void query.refetch()} />}
      {query.data?.submissions.length === 0 && (
        <EmptyState title="Nothing submitted yet">
          <Anchor component={Link} to="/forms" size="sm">
            Browse forms
          </Anchor>
        </EmptyState>
      )}

      {query.data && query.data.submissions.length > 0 && (
        <Paper withBorder radius="md">
          <Table.ScrollContainer minWidth={480}>
            <Table verticalSpacing="sm" highlightOnHover>
              <Table.Thead>
                <Table.Tr>
                  <Table.Th>Form</Table.Th>
                  <Table.Th>Version</Table.Th>
                  <Table.Th>Submitted</Table.Th>
                </Table.Tr>
              </Table.Thead>
              <Table.Tbody>
                {query.data.submissions.map((s) => (
                  <Table.Tr key={s.id}>
                    <Table.Td>
                      <Anchor component={Link} to={`/submissions/${s.id}`}>
                        {s.formTitle}
                      </Anchor>
                    </Table.Td>
                    <Table.Td>v{s.versionNumber}</Table.Td>
                    <Table.Td>{formatDate(s.submittedAt)}</Table.Td>
                  </Table.Tr>
                ))}
              </Table.Tbody>
            </Table>
          </Table.ScrollContainer>
        </Paper>
      )}
    </Stack>
  );
}

/**
 * One submission, shown with the exact version it was submitted against:
 * that version's steps, labels and options, even if the form changed since.
 */
export function SubmissionPage() {
  const { submissionId = '' } = useParams();
  const query = useQuery({
    queryKey: ['submissions', submissionId],
    queryFn: () => submissionsApi.get(submissionId),
  });

  if (query.isPending) return <LoadingState label="Loading submission" />;
  if (query.isError) {
    const notFound = query.error instanceof ApiError && query.error.status === 404;
    return (
      <ErrorState
        title={notFound ? 'Submission not found' : 'Could not load the submission'}
        error={query.error}
        onRetry={notFound ? undefined : () => void query.refetch()}
        homeLink
      />
    );
  }

  const { submission, form, version } = query.data;
  return (
    <Stack gap="lg">
      <Breadcrumbs>
        <Anchor component={Link} to="/submissions" size="sm">
          My submissions
        </Anchor>
        <Text size="sm">{form.title}</Text>
      </Breadcrumbs>
      <div>
        <Group gap="xs">
          <Title order={2}>{form.title}</Title>
          <Badge variant="light" color="teal">
            Submitted
          </Badge>
        </Group>
        <Text c="dimmed" size="sm">
          Submitted {formatDate(submission.submittedAt)} on version {submission.versionNumber}
          {submission.submittedBy ? ` by ${submission.submittedBy.name}` : ''}. This is a read-only
          copy exactly as it was sent.
        </Text>
      </div>
      <AnswersSummary definition={version.definition} answers={submission.answers} />
    </Stack>
  );
}
