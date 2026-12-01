import { Alert, Anchor, Button, Center, Loader, Stack, Text, Title } from '@mantine/core';
import { IconAlertTriangle, IconInbox } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { ApiError } from '../api/http';

export function LoadingState({ label = 'Loading' }: { label?: string }) {
  return (
    <Center py="xl">
      <Loader aria-label={label} />
    </Center>
  );
}

/** A friendly message for a failed request, with an optional retry. */
export function ErrorState({
  title = 'Something went wrong',
  message,
  error,
  onRetry,
  homeLink,
}: {
  title?: string;
  message?: string;
  error?: unknown;
  onRetry?: () => void;
  homeLink?: boolean;
}) {
  const text =
    message ??
    (error instanceof ApiError ? error.message : 'Please check your connection and try again.');
  return (
    <Alert color="red" variant="light" icon={<IconAlertTriangle />} title={title} my="md">
      <Stack gap="xs" align="flex-start">
        <Text size="sm">{text}</Text>
        {onRetry && (
          <Button size="xs" variant="light" color="red" onClick={onRetry}>
            Try again
          </Button>
        )}
        {homeLink && (
          <Anchor component={Link} to="/forms" size="sm">
            Back to forms
          </Anchor>
        )}
      </Stack>
    </Alert>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Stack align="center" gap="xs" py="xl" c="dimmed">
      <IconInbox size={40} stroke={1.5} />
      <Title order={4} c="dimmed">
        {title}
      </Title>
      {children}
    </Stack>
  );
}
