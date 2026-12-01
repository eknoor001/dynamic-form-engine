import { Stack, Text, Title } from '@mantine/core';
import { EmptyState } from '../components/States';

/** Placeholder until the form builder lands (roadmap phase 7). */
export function AdminHomePage() {
  return (
    <Stack gap="lg">
      <div>
        <Title order={2}>Admin</Title>
        <Text c="dimmed">Design forms, publish versions and review submissions.</Text>
      </div>
      <EmptyState title="The form builder is coming next">
        <Text size="sm">Until then, forms can be managed through the admin API.</Text>
      </EmptyState>
    </Stack>
  );
}
