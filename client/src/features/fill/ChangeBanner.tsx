import type { DraftNotice } from '@dfe/shared';
import { Alert, CloseButton, Group, List, Text } from '@mantine/core';
import { IconInfoCircle, IconRefresh } from '@tabler/icons-react';
import { useState } from 'react';
import type { DraftMigration } from '../../api/types';
import type { ConflictCode } from './useAutosave';

function plural(count: number, one: string, many: string) {
  return `${count} ${count === 1 ? one : many}`;
}

/**
 * Explains, at the top of the form, what changed: the form was updated since
 * the user's last visit (or while they were typing), or another window saved.
 */
export function ChangeBanner({
  migration,
  reloadReason,
  carriedCount,
  notices,
}: {
  migration: DraftMigration | null;
  reloadReason: ConflictCode | null;
  carriedCount: number;
  notices: DraftNotice[];
}) {
  const [dismissed, setDismissed] = useState(false);
  if (dismissed) return null;

  if (reloadReason === 'REVISION_CONFLICT') {
    return (
      <Alert
        color="blue"
        variant="light"
        icon={<IconRefresh />}
        title="Updated from another window"
      >
        <Group justify="space-between" wrap="nowrap" align="flex-start">
          <Text size="sm">
            Your answers were saved in another window or tab. You are now seeing the latest version
            of them.
          </Text>
          <CloseButton aria-label="Dismiss" onClick={() => setDismissed(true)} />
        </Group>
      </Alert>
    );
  }

  const openNotices = notices.filter((n) => n.kind !== 'RESTORED');
  if (migration === null && reloadReason === null && openNotices.length === 0) return null;

  const summary = migration?.summary;
  const items: string[] = [];
  if (summary) {
    const newRequired = notices.filter((n) => n.kind === 'NEW_FIELD' && n.required).length;
    if (summary.newFields.length > 0) {
      items.push(
        `${plural(summary.newFields.length, 'new question', 'new questions')}` +
          (newRequired > 0 ? ` (${newRequired} required)` : ''),
      );
    }
    if (summary.nowRequired.length > 0) {
      items.push(
        `${plural(summary.nowRequired.length, 'question is', 'questions are')} now required`,
      );
    }
    if (summary.needsFix.length > 0) {
      items.push(
        `${plural(summary.needsFix.length, 'answer needs', 'answers need')} your attention because the question changed`,
      );
    }
    if (summary.restored.length > 0) {
      items.push(
        `${plural(summary.restored.length, 'earlier answer was', 'earlier answers were')} restored`,
      );
    }
    if (summary.retired.length > 0) {
      items.push(
        `${plural(summary.retired.length, 'question was', 'questions were')} removed; those answers are kept safely but no longer shown`,
      );
    }
  }

  const title =
    reloadReason === 'FORM_UPDATED'
      ? 'This form was just updated'
      : migration
        ? 'This form has changed since you last worked on it'
        : 'Some questions need your attention';

  return (
    <Alert color="indigo" variant="light" icon={<IconInfoCircle />} title={title}>
      <Group justify="space-between" wrap="nowrap" align="flex-start">
        <div>
          {migration && (
            <Text size="sm">
              Your answers were moved from version {migration.fromVersion} to version{' '}
              {migration.toVersion}.{' '}
              {reloadReason === 'FORM_UPDATED' &&
                carriedCount > 0 &&
                'Your latest changes were kept. '}
              Nothing you entered was lost.
            </Text>
          )}
          {items.length > 0 && (
            <List size="sm" mt={6} spacing={2}>
              {items.map((item) => (
                <List.Item key={item}>{item}</List.Item>
              ))}
            </List>
          )}
          {openNotices.length > 0 && (
            <Text size="sm" mt={6}>
              Changed questions are highlighted, and steps that need attention are marked in orange.
            </Text>
          )}
        </div>
        <CloseButton aria-label="Dismiss" onClick={() => setDismissed(true)} />
      </Group>
    </Alert>
  );
}
