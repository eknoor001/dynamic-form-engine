import { Badge, Container, Group, Stack, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { http } from '../api/http';

interface Health {
  status: 'ok' | 'degraded';
  database: 'up' | 'down';
}

export function HomePage() {
  const health = useQuery({
    queryKey: ['health'],
    queryFn: () => http<Health>('/health'),
    retry: false,
  });

  const apiStatus = health.isPending ? 'checking' : health.data?.status === 'ok' ? 'up' : 'down';

  return (
    <Container size="sm" py="xl">
      <Stack gap="md">
        <Title order={1}>Dynamic Form Engine</Title>
        <Text c="dimmed">
          Build versioned multi-step forms, fill them in with autosaved drafts, and keep every
          submission exactly as it was sent.
        </Text>
        <Group gap="xs">
          <Text size="sm">API status:</Text>
          <Badge
            color={apiStatus === 'up' ? 'green' : apiStatus === 'down' ? 'red' : 'gray'}
            variant="light"
          >
            {apiStatus}
          </Badge>
        </Group>
      </Stack>
    </Container>
  );
}
