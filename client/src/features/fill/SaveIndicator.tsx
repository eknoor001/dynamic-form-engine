import { Group, Loader, Text } from '@mantine/core';
import { IconAlertCircle, IconCircleCheck } from '@tabler/icons-react';
import type { SaveStatus } from './useAutosave';

const time = (date: Date) => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** "Saving…", "Saved 10:42" and friends, announced politely to screen readers. */
export function SaveIndicator({ status, savedAt }: { status: SaveStatus; savedAt: Date | null }) {
  let content;
  switch (status) {
    case 'saving':
      content = (
        <>
          <Loader size={14} />
          <Text size="sm" c="dimmed">
            Saving…
          </Text>
        </>
      );
      break;
    case 'unsaved':
      content = (
        <Text size="sm" c="dimmed">
          Unsaved changes
        </Text>
      );
      break;
    case 'error':
      content = (
        <>
          <IconAlertCircle size={16} color="var(--mantine-color-red-6)" />
          <Text size="sm" c="red">
            Couldn&apos;t save. Retrying…
          </Text>
        </>
      );
      break;
    case 'saved':
      content = (
        <>
          <IconCircleCheck size={16} color="var(--mantine-color-teal-6)" />
          <Text size="sm" c="dimmed">
            Saved{savedAt ? ` at ${time(savedAt)}` : ''}
          </Text>
        </>
      );
      break;
    default:
      content = (
        <Text size="sm" c="dimmed">
          Your progress is saved automatically
        </Text>
      );
  }
  return (
    <Group gap={6} role="status" aria-live="polite">
      {content}
    </Group>
  );
}
