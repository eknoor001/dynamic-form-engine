import type { DraftNotice } from '@dfe/shared';
import { Alert, Badge, Text } from '@mantine/core';
import { IconAlertTriangle, IconCircleCheck, IconHistory } from '@tabler/icons-react';

/** A small badge next to a field's label for "new" and "now required". */
export function NoticeBadge({ notice }: { notice: DraftNotice | undefined }) {
  if (notice?.kind === 'NEW_FIELD') {
    return (
      <Badge size="xs" color="teal" variant="light" ml={6}>
        New{notice.required ? ' · required' : ''}
      </Badge>
    );
  }
  if (notice?.kind === 'NOW_REQUIRED') {
    return (
      <Badge size="xs" color="orange" variant="light" ml={6}>
        Now required
      </Badge>
    );
  }
  return null;
}

/**
 * An explanation above a field whose answer needs attention or was restored.
 * Once fixed, the message stays (turning green) instead of disappearing, so
 * the page never jumps under the user's pointer while they work.
 */
export function NoticeMessage({
  notice,
  resolved = false,
}: {
  notice: DraftNotice | undefined;
  resolved?: boolean;
}) {
  if (notice?.kind === 'NEEDS_FIX') {
    return (
      <Alert
        color={resolved ? 'teal' : 'orange'}
        variant="light"
        icon={resolved ? <IconCircleCheck size={18} /> : <IconAlertTriangle size={18} />}
        p="xs"
        mb={6}
      >
        <Text size="sm">{resolved ? `Fixed: ${notice.reason}` : notice.reason}</Text>
        {notice.previousDisplay ? (
          <Text size="xs" c="dimmed" mt={2}>
            Your previous answer: <strong>{notice.previousDisplay}</strong>
          </Text>
        ) : null}
      </Alert>
    );
  }
  if (notice?.kind === 'RESTORED') {
    return (
      <Alert color="blue" variant="light" icon={<IconHistory size={18} />} p="xs" mb={6}>
        <Text size="sm">This question is back; your earlier answer was restored.</Text>
      </Alert>
    );
  }
  return null;
}
