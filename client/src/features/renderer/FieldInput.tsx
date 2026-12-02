import type { AnswerValue, DraftNotice, FieldDefinition, FileRef } from '@dfe/shared';
import {
  Checkbox,
  Group,
  NumberInput,
  Radio,
  Select,
  Stack,
  Text,
  TextInput,
  Textarea,
} from '@mantine/core';
import { FileFieldInput } from './FileFieldInput';
import { NoticeBadge, NoticeMessage } from './FieldNotice';

export interface FieldInputProps {
  field: FieldDefinition;
  formId: string;
  value: AnswerValue | undefined;
  onChange: (value: AnswerValue | undefined) => void;
  onBlur: () => void;
  error?: string | undefined;
  notice?: DraftNotice | undefined;
  /** The notice has been dealt with (e.g. the answer was fixed). */
  noticeResolved?: boolean;
}

/**
 * Renders one question of any type. This is the only place that knows how a
 * field type looks; adding a type means adding a case here.
 */
export function FieldInput({
  field,
  formId,
  value,
  onChange,
  onBlur,
  error,
  notice,
  noticeResolved = false,
}: FieldInputProps) {
  const label = (
    <>
      {field.label}
      <NoticeBadge notice={notice} />
    </>
  );
  const common = {
    label,
    description: field.helpText,
    error,
    required: field.required,
    onBlur,
  };
  const options = (field.options ?? []).map((o) => ({ value: o.id, label: o.label }));
  const text = typeof value === 'string' ? value : '';

  let input;
  switch (field.type) {
    case 'text':
    case 'email':
      input = (
        <TextInput
          {...common}
          type={field.type === 'email' ? 'email' : 'text'}
          placeholder={field.placeholder}
          value={text}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      );
      break;

    case 'textarea':
      input = (
        <Textarea
          {...common}
          placeholder={field.placeholder}
          autosize
          minRows={3}
          value={text}
          onChange={(e) => onChange(e.currentTarget.value)}
        />
      );
      break;

    case 'number':
      input = (
        <NumberInput
          {...common}
          placeholder={field.placeholder}
          min={field.validation?.min}
          max={field.validation?.max}
          value={typeof value === 'number' ? value : ''}
          onChange={(v) => onChange(typeof v === 'number' ? v : undefined)}
        />
      );
      break;

    case 'date':
      input = (
        <TextInput
          {...common}
          type="date"
          value={text}
          onChange={(e) => onChange(e.currentTarget.value || undefined)}
        />
      );
      break;

    case 'select':
      input = (
        <Select
          {...common}
          placeholder={field.placeholder ?? 'Choose an option'}
          data={options}
          clearable={!field.required}
          value={text || null}
          onChange={(v) => onChange(v ?? undefined)}
        />
      );
      break;

    case 'radio':
      input = (
        <Radio.Group {...common} value={text} onChange={(v) => onChange(v)}>
          <Stack gap={6} mt={6}>
            {options.map((o) => (
              <Radio key={o.value} value={o.value} label={o.label} />
            ))}
          </Stack>
        </Radio.Group>
      );
      break;

    case 'checkboxGroup':
      input = (
        <Checkbox.Group
          {...common}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={(v) => onChange(v)}
        >
          <Group gap="md" mt={6}>
            {options.map((o) => (
              <Checkbox key={o.value} value={o.value} label={o.label} />
            ))}
          </Group>
        </Checkbox.Group>
      );
      break;

    case 'checkbox':
      input = (
        <Checkbox
          label={
            <>
              {field.label}
              {field.required && (
                <Text component="span" c="red" aria-hidden>
                  {' *'}
                </Text>
              )}
              <NoticeBadge notice={notice} />
            </>
          }
          aria-required={field.required}
          description={field.helpText}
          error={error}
          checked={value === true}
          onChange={(e) => onChange(e.currentTarget.checked)}
          onBlur={onBlur}
        />
      );
      break;

    case 'file':
      input = (
        <FileFieldInput
          field={field}
          formId={formId}
          label={label}
          value={Array.isArray(value) ? (value as FileRef[]) : []}
          onChange={onChange}
          onBlur={onBlur}
          error={error}
        />
      );
      break;
  }

  return (
    <div data-field-id={field.id}>
      <NoticeMessage notice={notice} resolved={noticeResolved} />
      {input}
    </div>
  );
}
