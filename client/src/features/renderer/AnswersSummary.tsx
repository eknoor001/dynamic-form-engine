import {
  formatAnswer,
  isEmptyValue,
  type Answers,
  type FileRef,
  type FormSchema,
} from '@dfe/shared';
import { Anchor, Button, Group, Paper, SimpleGrid, Stack, Text, Title } from '@mantine/core';
import { IconPencil } from '@tabler/icons-react';
import { uploadsApi } from '../../api/endpoints';

/**
 * Read-only answers grouped by step and section, using the labels of the
 * given version. Used for the review step and for viewing submissions.
 */
export function AnswersSummary({
  definition,
  answers,
  errors = {},
  onEditStep,
}: {
  definition: FormSchema;
  answers: Answers;
  errors?: Record<string, string>;
  onEditStep?: (stepIndex: number) => void;
}) {
  return (
    <Stack gap="md">
      {definition.steps.map((step, stepIndex) => (
        <Paper key={step.id} withBorder radius="md" p="md">
          <Group justify="space-between" mb="sm">
            <Title order={4}>{step.title}</Title>
            {onEditStep && (
              <Button
                size="xs"
                variant="subtle"
                leftSection={<IconPencil size={14} />}
                onClick={() => onEditStep(stepIndex)}
              >
                Edit
              </Button>
            )}
          </Group>
          <Stack gap="sm">
            {step.sections.map((section) => (
              <div key={section.id}>
                {section.title && (
                  <Text size="sm" fw={600} c="dimmed" mb={4}>
                    {section.title}
                  </Text>
                )}
                <SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" verticalSpacing="xs">
                  {section.fields.map((field) => {
                    const value = answers[field.id];
                    const missing =
                      value === undefined || (isEmptyValue(value) && field.type !== 'checkbox');
                    const error = errors[field.id];
                    return (
                      <div key={field.id}>
                        <Text size="xs" c="dimmed">
                          {field.label}
                        </Text>
                        {field.type === 'file' && Array.isArray(value) && value.length > 0 ? (
                          <Stack gap={0}>
                            {(value as FileRef[]).map((file) => (
                              <Anchor
                                key={file.uploadId}
                                href={uploadsApi.downloadUrl(file.uploadId)}
                                size="sm"
                              >
                                {file.name}
                              </Anchor>
                            ))}
                          </Stack>
                        ) : (
                          <Text
                            size="sm"
                            c={missing ? 'dimmed' : undefined}
                            fs={missing ? 'italic' : undefined}
                          >
                            {missing ? 'Not answered' : formatAnswer(field, value)}
                          </Text>
                        )}
                        {error && (
                          <Text size="xs" c="red">
                            {error}
                          </Text>
                        )}
                      </div>
                    );
                  })}
                </SimpleGrid>
              </div>
            ))}
          </Stack>
        </Paper>
      ))}
    </Stack>
  );
}
