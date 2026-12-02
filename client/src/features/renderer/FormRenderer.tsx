import {
  isEmptyValue,
  listFields,
  validateAnswers,
  validateFieldValue,
  type FieldDefinition,
  type AnswerValue,
  type Answers,
  type DraftNotice,
  type FormSchema,
} from '@dfe/shared';
import { Button, Group, Paper, Stack, Stepper, Text, Title } from '@mantine/core';
import { IconArrowLeft, IconArrowRight, IconSend } from '@tabler/icons-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Controller, useForm, useWatch, type FieldErrors, type Resolver } from 'react-hook-form';
import { AnswersSummary } from './AnswersSummary';
import { FieldInput } from './FieldInput';

export interface SubmitResult {
  /** Field errors returned by the server, keyed by field id. */
  fieldErrors?: Record<string, string>;
}

export interface FormRendererProps {
  formId: string;
  definition: FormSchema;
  initialAnswers: Answers;
  initialStepId: string | null;
  notices: DraftNotice[];
  /** Called on every change (answers or step), for autosave. */
  onChange?: (answers: Answers, stepId: string | null) => void;
  onSubmit: (answers: Answers) => Promise<SubmitResult | void>;
  submitting?: boolean;
  /** Shown above the steps, e.g. the autosave status. */
  toolbar?: ReactNode;
}

/** Whether the user still has to act on a notice, given the field's current value. */
function isOpenNotice(
  notice: DraftNotice,
  field: FieldDefinition | undefined,
  value: AnswerValue | undefined,
): boolean {
  const empty = value === undefined || isEmptyValue(value);
  if (notice.kind === 'NEEDS_FIX') {
    return (
      empty ||
      field === undefined ||
      validateFieldValue(field, value, { ignoreRequired: true }).length > 0
    );
  }
  if (notice.kind === 'NOW_REQUIRED') return empty;
  if (notice.kind === 'NEW_FIELD') return notice.required && empty;
  return false;
}

/**
 * Renders any form definition as a multi-step wizard with a final review
 * step. Validation uses the same shared rules as the server: "Next" checks
 * the current step, "Submit" checks everything.
 */
export function FormRenderer({
  formId,
  definition,
  initialAnswers,
  initialStepId,
  notices,
  onChange,
  onSubmit,
  submitting = false,
  toolbar,
}: FormRendererProps) {
  const steps = definition.steps;
  const reviewIndex = steps.length;
  const initialIndex = Math.max(
    0,
    steps.findIndex((s) => s.id === initialStepId),
  );
  const [active, setActive] = useState(initialIndex);
  const activeRef = useRef(active);
  useEffect(() => {
    activeRef.current = active;
  }, [active]);

  const resolver = useMemo<Resolver<Answers>>(
    () => async (values) => {
      const { valid, errors } = validateAnswers(definition, values);
      if (valid) return { values, errors: {} };
      const rhfErrors: FieldErrors<Answers> = {};
      for (const [fieldId, message] of Object.entries(errors)) {
        rhfErrors[fieldId] = { type: 'validate', message };
      }
      return { values: {}, errors: rhfErrors };
    },
    [definition],
  );

  const form = useForm<Answers>({
    defaultValues: initialAnswers,
    resolver,
    mode: 'onTouched',
    reValidateMode: 'onChange',
  });
  const { control, trigger, getValues, setError, formState } = form;
  const answers = useWatch({ control }) as Answers;

  const stepOfField = useMemo(() => {
    const map = new Map<string, number>();
    for (const location of listFields(definition)) map.set(location.field.id, location.stepIndex);
    return map;
  }, [definition]);
  const noticeByField = useMemo(() => new Map(notices.map((n) => [n.fieldId, n])), [notices]);
  const fieldById = useMemo(
    () => new Map(listFields(definition).map((l) => [l.field.id, l.field])),
    [definition],
  );

  // Report every change for autosave.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  });
  useEffect(() => {
    const stepId = (index: number) => steps[index]?.id ?? null;
    return form.subscribe({
      formState: { values: true },
      callback: ({ values }) => onChangeRef.current?.(values, stepId(activeRef.current)),
    });
  }, [form, steps]);

  const goTo = (index: number) => {
    setActive(index);
    onChangeRef.current?.(getValues(), steps[index]?.id ?? null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const next = async () => {
    const step = steps[active];
    const names = step ? step.sections.flatMap((s) => s.fields.map((f) => f.id)) : [];
    if (await trigger(names, { shouldFocus: true })) goTo(active + 1);
  };

  const firstStepWithError = (fieldIds: string[]) =>
    Math.min(...fieldIds.map((id) => stepOfField.get(id) ?? reviewIndex));

  const submit = async () => {
    if (!(await trigger())) {
      goTo(firstStepWithError(Object.keys(form.formState.errors)));
      return;
    }
    const result = await onSubmit(getValues());
    const fieldErrors = result?.fieldErrors ?? {};
    const ids = Object.keys(fieldErrors);
    if (ids.length > 0) {
      for (const id of ids) setError(id, { type: 'server', message: fieldErrors[id] });
      goTo(firstStepWithError(ids));
    }
  };

  const reviewErrors = active === reviewIndex ? validateAnswers(definition, answers).errors : {};

  const stepColor = (index: number) => {
    const step = steps[index];
    if (!step) return undefined;
    const ids = step.sections.flatMap((s) => s.fields.map((f) => f.id));
    if (ids.some((id) => formState.errors[id])) return 'red';
    if (
      ids.some((id) => {
        const notice = noticeByField.get(id);
        return notice !== undefined && isOpenNotice(notice, fieldById.get(id), answers[id]);
      })
    ) {
      return 'orange';
    }
    return undefined;
  };

  return (
    <Stack gap="lg">
      {toolbar}
      <Stepper active={active} onStepClick={goTo} size="sm" allowNextStepsSelect>
        {steps.map((step, index) => (
          <Stepper.Step
            key={step.id}
            label={step.title}
            color={stepColor(index)}
            description={stepColor(index) === 'orange' ? 'Needs attention' : undefined}
          />
        ))}
        <Stepper.Step label="Review" />
      </Stepper>

      {active < reviewIndex && steps[active] && (
        <Stack gap="md">
          <div>
            <Title order={3}>{steps[active].title}</Title>
            {steps[active].description && (
              <Text c="dimmed" size="sm">
                {steps[active].description}
              </Text>
            )}
          </div>

          {steps[active].sections.map((section) => (
            <Paper key={section.id} withBorder radius="md" p="lg">
              <Stack gap="md">
                {(section.title || section.description) && (
                  <div>
                    {section.title && <Title order={5}>{section.title}</Title>}
                    {section.description && (
                      <Text size="sm" c="dimmed">
                        {section.description}
                      </Text>
                    )}
                  </div>
                )}
                {section.fields.map((field) => (
                  <Controller
                    key={field.id}
                    name={field.id}
                    control={control}
                    render={({ field: rhf, fieldState }) => (
                      <FieldInput
                        field={field}
                        formId={formId}
                        value={rhf.value}
                        onChange={(value) => {
                          rhf.onChange(value);
                          // A field showing an error is re-checked as the user fixes it, so the
                          // message clears right away (not only on blur, when the page would jump).
                          if (fieldState.error) void trigger(field.id);
                        }}
                        onBlur={rhf.onBlur}
                        error={fieldState.error?.message}
                        notice={noticeByField.get(field.id)}
                        noticeResolved={(() => {
                          const notice = noticeByField.get(field.id);
                          return notice !== undefined && !isOpenNotice(notice, field, rhf.value);
                        })()}
                      />
                    )}
                  />
                ))}
              </Stack>
            </Paper>
          ))}
        </Stack>
      )}

      {active === reviewIndex && (
        <Stack gap="md">
          <div>
            <Title order={3}>Review your answers</Title>
            <Text c="dimmed" size="sm">
              Check everything before you submit. Submitted forms cannot be changed.
            </Text>
          </div>
          <AnswersSummary
            definition={definition}
            answers={answers}
            errors={reviewErrors}
            onEditStep={goTo}
          />
        </Stack>
      )}

      <Group justify="space-between">
        <Button
          variant="default"
          leftSection={<IconArrowLeft size={16} />}
          onClick={() => goTo(active - 1)}
          disabled={active === 0}
        >
          Back
        </Button>
        {active < reviewIndex ? (
          <Button rightSection={<IconArrowRight size={16} />} onClick={() => void next()}>
            {active === reviewIndex - 1 ? 'Review' : 'Next'}
          </Button>
        ) : (
          <Button
            leftSection={<IconSend size={16} />}
            onClick={() => void submit()}
            loading={submitting}
          >
            Submit
          </Button>
        )}
      </Group>
    </Stack>
  );
}
