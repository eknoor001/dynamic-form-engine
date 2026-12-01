import {
  FIELD_NAME_PATTERN,
  FIELD_TYPES,
  FIELD_TYPE_INFO,
  LIMITS,
  UPLOAD_MIME_TYPES,
  UPLOAD_MIME_TYPE_LIST,
  createOption,
  getFileConfig,
  listFields,
  type FieldDefinition,
  type FieldOption,
  type FieldType,
  type FormSchema,
} from '@dfe/shared';
import {
  ActionIcon,
  Alert,
  Button,
  Code,
  Divider,
  Group,
  MultiSelect,
  NumberInput,
  Paper,
  Select,
  Stack,
  Switch,
  Text,
  TextInput,
  Textarea,
  Title,
} from '@mantine/core';
import {
  IconAlertTriangle,
  IconArrowDown,
  IconArrowUp,
  IconInfoCircle,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import {
  changeFieldType,
  findField,
  findSection,
  findStep,
  setFieldLabel,
  toFieldName,
  updateField,
  updateSection,
  updateStep,
  type Selection,
} from './model';

export interface PropertiesPanelProps {
  definition: FormSchema;
  selection: Selection;
  /** Ids of fields that exist in the latest published version. */
  publishedFieldIds: Set<string>;
  /** Problem messages for the selected item. */
  problems: string[];
  onChange: (definition: FormSchema) => void;
}

const num = (v: string | number) => (typeof v === 'number' ? v : undefined);

function ProblemAlert({ problems }: { problems: string[] }) {
  if (problems.length === 0) return null;
  return (
    <Alert color="orange" variant="light" icon={<IconAlertTriangle size={18} />} p="xs">
      <Stack gap={2}>
        {problems.map((p) => (
          <Text key={p} size="sm">
            {p}
          </Text>
        ))}
      </Stack>
    </Alert>
  );
}

function OptionsEditor({
  options,
  onChange,
}: {
  options: FieldOption[];
  onChange: (o: FieldOption[]) => void;
}) {
  const update = (index: number, patch: Partial<FieldOption>) =>
    onChange(options.map((o, i) => (i === index ? { ...o, ...patch } : o)));
  const move = (from: number, to: number) => {
    const next = [...options];
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item as FieldOption);
    onChange(next);
  };

  return (
    <Stack gap={6}>
      <Text size="sm" fw={500}>
        Options
      </Text>
      {options.map((option, index) => (
        <Group key={option.id} gap={4} wrap="nowrap" align="flex-start">
          <TextInput
            aria-label={`Option ${index + 1} label`}
            placeholder="Label"
            value={option.label}
            style={{ flex: 2 }}
            size="xs"
            onChange={(e) => update(index, { label: e.currentTarget.value })}
          />
          <TextInput
            aria-label={`Option ${index + 1} value`}
            placeholder="Value"
            value={option.value}
            style={{ flex: 1 }}
            size="xs"
            onChange={(e) => update(index, { value: e.currentTarget.value })}
          />
          <ActionIcon
            variant="subtle"
            size="md"
            aria-label="Move option up"
            disabled={index === 0}
            onClick={() => move(index, index - 1)}
          >
            <IconArrowUp size={14} />
          </ActionIcon>
          <ActionIcon
            variant="subtle"
            size="md"
            aria-label="Move option down"
            disabled={index === options.length - 1}
            onClick={() => move(index, index + 1)}
          >
            <IconArrowDown size={14} />
          </ActionIcon>
          <ActionIcon
            variant="subtle"
            color="red"
            size="md"
            aria-label={`Remove option ${option.label}`}
            onClick={() => onChange(options.filter((_, i) => i !== index))}
          >
            <IconTrash size={14} />
          </ActionIcon>
        </Group>
      ))}
      <Button
        size="xs"
        variant="subtle"
        leftSection={<IconPlus size={14} />}
        w="fit-content"
        disabled={options.length >= LIMITS.optionsPerField}
        onClick={() => {
          const label = `Option ${options.length + 1}`;
          onChange([...options, createOption(label, toFieldName(label))]);
        }}
      >
        Add option
      </Button>
      <Text size="xs" c="dimmed">
        Users see the label. The value is used in exports. Answers are linked to the option itself,
        so fixing a typo in a label keeps users&apos; choices.
      </Text>
    </Stack>
  );
}

function FieldProperties({
  definition,
  field,
  published,
  onChange,
}: {
  definition: FormSchema;
  field: FieldDefinition;
  published: boolean;
  onChange: (definition: FormSchema) => void;
}) {
  const info = FIELD_TYPE_INFO[field.type];
  const patch = (p: Partial<FieldDefinition>) => onChange(updateField(definition, field.id, p));
  const rules = field.validation ?? {};
  const setRule = (
    key: keyof NonNullable<FieldDefinition['validation']>,
    value: number | undefined,
  ) => {
    const next = { ...rules, [key]: value };
    if (value === undefined) delete next[key];
    patch({ validation: Object.keys(next).length > 0 ? next : undefined });
  };

  const nameTaken = listFields(definition).some(
    (l) => l.field.id !== field.id && l.field.name.toLowerCase() === field.name.toLowerCase(),
  );
  const nameError = !FIELD_NAME_PATTERN.test(field.name)
    ? 'Start with a letter; use letters, digits and underscores'
    : nameTaken
      ? 'Another question already uses this name'
      : undefined;
  const fileConfig = field.type === 'file' ? getFileConfig(field) : null;

  return (
    <Stack gap="sm">
      <TextInput
        label="Question"
        required
        value={field.label}
        onChange={(e) => onChange(setFieldLabel(definition, field.id, e.currentTarget.value))}
        error={field.label.trim() === '' ? 'Write the question' : undefined}
      />
      <Select
        label="Type"
        data={FIELD_TYPES.map((t) => ({ value: t, label: FIELD_TYPE_INFO[t].label }))}
        value={field.type}
        allowDeselect={false}
        onChange={(t) => t && onChange(changeFieldType(definition, field.id, t as FieldType))}
      />
      {published && (
        <Alert color="blue" variant="light" icon={<IconInfoCircle size={18} />} p="xs">
          <Text size="xs">
            This question is live. If you change its type or options, answers users have already
            saved are converted where possible; users are asked to fix the rest. Submitted forms
            never change.
          </Text>
        </Alert>
      )}
      <Switch
        label="Required"
        checked={field.required}
        onChange={(e) => patch({ required: e.currentTarget.checked })}
      />
      <Textarea
        label="Help text"
        autosize
        minRows={1}
        value={field.helpText ?? ''}
        onChange={(e) => patch({ helpText: e.currentTarget.value || undefined })}
      />
      {(field.type === 'text' ||
        field.type === 'textarea' ||
        field.type === 'email' ||
        field.type === 'number' ||
        field.type === 'select') && (
        <TextInput
          label="Placeholder"
          value={field.placeholder ?? ''}
          onChange={(e) => patch({ placeholder: e.currentTarget.value || undefined })}
        />
      )}

      {info.hasOptions && (
        <OptionsEditor options={field.options ?? []} onChange={(options) => patch({ options })} />
      )}

      {info.supportsLength && (
        <Group grow>
          <NumberInput
            label="Min length"
            min={0}
            value={rules.minLength ?? ''}
            onChange={(v) => setRule('minLength', num(v))}
          />
          <NumberInput
            label="Max length"
            min={1}
            max={info.hardMaxLength}
            value={rules.maxLength ?? ''}
            placeholder={String(info.hardMaxLength ?? '')}
            onChange={(v) => setRule('maxLength', num(v))}
          />
        </Group>
      )}
      {info.supportsRange && (
        <Group grow>
          <NumberInput
            label="Minimum"
            value={rules.min ?? ''}
            onChange={(v) => setRule('min', num(v))}
          />
          <NumberInput
            label="Maximum"
            value={rules.max ?? ''}
            onChange={(v) => setRule('max', num(v))}
          />
        </Group>
      )}

      {fileConfig && (
        <Stack gap="xs">
          <MultiSelect
            label="Allowed file types"
            description="Checked against each file's real content, not its name"
            data={UPLOAD_MIME_TYPE_LIST.map((t) => ({
              value: t,
              label: UPLOAD_MIME_TYPES[t].label,
            }))}
            value={fileConfig.accept}
            onChange={(accept) =>
              patch({ file: { ...fileConfig, accept: accept as typeof fileConfig.accept } })
            }
            error={fileConfig.accept.length === 0 ? 'Allow at least one type' : undefined}
          />
          <Group grow>
            <NumberInput
              label="Max size (MB)"
              min={1}
              max={LIMITS.fileMaxSizeMB}
              value={fileConfig.maxSizeMB}
              onChange={(v) =>
                typeof v === 'number' && patch({ file: { ...fileConfig, maxSizeMB: v } })
              }
            />
            <NumberInput
              label="Max files"
              min={1}
              max={LIMITS.fileMaxFiles}
              value={fileConfig.maxFiles}
              onChange={(v) =>
                typeof v === 'number' && patch({ file: { ...fileConfig, maxFiles: v } })
              }
            />
          </Group>
        </Stack>
      )}

      <Divider label="Advanced" labelPosition="left" />
      <TextInput
        label="Name"
        description="Used in exports. Changing it does not affect saved answers."
        value={field.name}
        error={nameError}
        onChange={(e) => patch({ name: e.currentTarget.value.slice(0, 64) })}
      />
      <Text size="xs" c="dimmed">
        Question ID <Code>{field.id}</Code> never changes; it keeps answers attached when you rename
        or move the question.
      </Text>
    </Stack>
  );
}

/** Settings of the selected step, section or question. */
export function PropertiesPanel({
  definition,
  selection,
  publishedFieldIds,
  problems,
  onChange,
}: PropertiesPanelProps) {
  let content;
  let heading = 'Properties';

  if (selection?.kind === 'step') {
    const step = findStep(definition, selection.id);
    if (step) {
      heading = 'Step';
      content = (
        <Stack gap="sm">
          <TextInput
            label="Title"
            required
            value={step.title}
            error={step.title.trim() === '' ? 'Give the step a title' : undefined}
            onChange={(e) =>
              onChange(updateStep(definition, step.id, { title: e.currentTarget.value }))
            }
          />
          <Textarea
            label="Description"
            autosize
            minRows={2}
            value={step.description ?? ''}
            onChange={(e) =>
              onChange(
                updateStep(definition, step.id, {
                  description: e.currentTarget.value || undefined,
                }),
              )
            }
          />
        </Stack>
      );
    }
  } else if (selection?.kind === 'section') {
    const found = findSection(definition, selection.id);
    if (found) {
      heading = 'Section';
      content = (
        <Stack gap="sm">
          <TextInput
            label="Title"
            description="Optional"
            value={found.section.title}
            onChange={(e) =>
              onChange(
                updateSection(definition, found.section.id, { title: e.currentTarget.value }),
              )
            }
          />
          <Textarea
            label="Description"
            autosize
            minRows={2}
            value={found.section.description ?? ''}
            onChange={(e) =>
              onChange(
                updateSection(definition, found.section.id, {
                  description: e.currentTarget.value || undefined,
                }),
              )
            }
          />
        </Stack>
      );
    }
  } else if (selection?.kind === 'field') {
    const found = findField(definition, selection.id);
    if (found) {
      heading = 'Question';
      content = (
        <FieldProperties
          key={found.field.id}
          definition={definition}
          field={found.field}
          published={publishedFieldIds.has(found.field.id)}
          onChange={onChange}
        />
      );
    }
  }

  return (
    <Paper withBorder radius="md" p="md">
      <Stack gap="sm">
        <Title order={5}>{heading}</Title>
        <ProblemAlert problems={problems} />
        {content ?? (
          <Text size="sm" c="dimmed">
            Select a step, section or question on the left to edit it.
          </Text>
        )}
      </Stack>
    </Paper>
  );
}
