import {
  FIELD_TYPE_INFO,
  FILE_FIELD_DEFAULTS,
  createField,
  createId,
  createOption,
  createSection,
  createStep,
  listFields,
  type FieldDefinition,
  type FieldType,
  type FormSchema,
  type SectionDefinition,
  type StepDefinition,
} from '@dfe/shared';

/**
 * Pure edit operations on a form definition (steps → sections → fields).
 * Every function returns a new definition and never mutates its input, so
 * the builder can hold the tree in React state and undo is just "old state".
 */

export type Selection = { kind: 'step' | 'section' | 'field'; id: string } | null;

function move<T>(items: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || from >= items.length) return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(Math.max(0, Math.min(to, next.length)), 0, item as T);
  return next;
}

function mapSections(
  definition: FormSchema,
  fn: (section: SectionDefinition, step: StepDefinition) => SectionDefinition,
): FormSchema {
  return {
    steps: definition.steps.map((step) => ({
      ...step,
      sections: step.sections.map((section) => fn(section, step)),
    })),
  };
}

// --- Names -----------------------------------------------------------------

/** "Company VAT no." → "company_vat_no". Always a valid field name. */
export function toFieldName(label: string): string {
  const slug = label
    .normalize('NFKD')
    .replace(/[^\w\s]/g, ' ')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^[^a-z]+/, '')
    .slice(0, 60)
    .replace(/_+$/, '');
  return slug || 'field';
}

/** `base`, or `base_2`, `base_3`... so that no other field uses it (case-insensitive). */
export function uniqueFieldName(
  definition: FormSchema,
  base: string,
  exceptFieldId?: string,
): string {
  const taken = new Set(
    listFields(definition)
      .filter((l) => l.field.id !== exceptFieldId)
      .map((l) => l.field.name.toLowerCase()),
  );
  if (!taken.has(base.toLowerCase())) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base.slice(0, 60)}_${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
}

// --- Lookup ------------------------------------------------------------------

export function findStep(definition: FormSchema, stepId: string) {
  return definition.steps.find((s) => s.id === stepId);
}

export function findSection(definition: FormSchema, sectionId: string) {
  for (const step of definition.steps) {
    const section = step.sections.find((s) => s.id === sectionId);
    if (section) return { step, section };
  }
  return undefined;
}

export function findField(definition: FormSchema, fieldId: string) {
  return listFields(definition).find((l) => l.field.id === fieldId);
}

// --- Steps -------------------------------------------------------------------

export function addStep(definition: FormSchema) {
  const step = createStep({ title: `Step ${definition.steps.length + 1}` });
  return { definition: { steps: [...definition.steps, step] }, id: step.id };
}

export function updateStep(
  definition: FormSchema,
  stepId: string,
  patch: Partial<Pick<StepDefinition, 'title' | 'description'>>,
): FormSchema {
  return { steps: definition.steps.map((s) => (s.id === stepId ? { ...s, ...patch } : s)) };
}

export function removeStep(definition: FormSchema, stepId: string): FormSchema {
  return { steps: definition.steps.filter((s) => s.id !== stepId) };
}

export function moveStep(definition: FormSchema, from: number, to: number): FormSchema {
  return { steps: move(definition.steps, from, to) };
}

// --- Sections ------------------------------------------------------------------

export function addSection(definition: FormSchema, stepId: string) {
  const section = createSection();
  return {
    definition: {
      steps: definition.steps.map((s) =>
        s.id === stepId ? { ...s, sections: [...s.sections, section] } : s,
      ),
    },
    id: section.id,
  };
}

export function updateSection(
  definition: FormSchema,
  sectionId: string,
  patch: Partial<Pick<SectionDefinition, 'title' | 'description'>>,
): FormSchema {
  return mapSections(definition, (s) => (s.id === sectionId ? { ...s, ...patch } : s));
}

export function removeSection(definition: FormSchema, sectionId: string): FormSchema {
  return {
    steps: definition.steps.map((s) => ({
      ...s,
      sections: s.sections.filter((c) => c.id !== sectionId),
    })),
  };
}

export function moveSection(
  definition: FormSchema,
  stepId: string,
  from: number,
  to: number,
): FormSchema {
  return {
    steps: definition.steps.map((s) =>
      s.id === stepId ? { ...s, sections: move(s.sections, from, to) } : s,
    ),
  };
}

/** Move a section to the end of another step. */
export function moveSectionToStep(
  definition: FormSchema,
  sectionId: string,
  toStepId: string,
): FormSchema {
  const found = findSection(definition, sectionId);
  if (!found || found.step.id === toStepId) return definition;
  const without = removeSection(definition, sectionId);
  return {
    steps: without.steps.map((s) =>
      s.id === toStepId ? { ...s, sections: [...s.sections, found.section] } : s,
    ),
  };
}

// --- Fields ----------------------------------------------------------------------

export function addField(definition: FormSchema, sectionId: string, type: FieldType) {
  const label = `New ${FIELD_TYPE_INFO[type].label.toLowerCase()} question`;
  const field = createField(type, { label });
  field.name = uniqueFieldName(definition, toFieldName(label));
  return {
    definition: mapSections(definition, (s) =>
      s.id === sectionId ? { ...s, fields: [...s.fields, field] } : s,
    ),
    id: field.id,
  };
}

export function updateField(
  definition: FormSchema,
  fieldId: string,
  patch: Partial<FieldDefinition>,
): FormSchema {
  return mapSections(definition, (s) => ({
    ...s,
    fields: s.fields.map((f) => (f.id === fieldId ? { ...f, ...patch, id: f.id } : f)),
  }));
}

/**
 * Change the label, keeping the machine name in step with it while the name
 * still looks auto-generated (i.e. it matches the old label).
 */
export function setFieldLabel(definition: FormSchema, fieldId: string, label: string): FormSchema {
  const field = findField(definition, fieldId)?.field;
  if (!field) return definition;
  const nameFollowsLabel =
    field.name === uniqueFieldName(definition, toFieldName(field.label), fieldId) ||
    /^field_[0-9a-z]{6}$/.test(field.name);
  const patch: Partial<FieldDefinition> = { label };
  if (nameFollowsLabel && label.trim() !== '') {
    patch.name = uniqueFieldName(definition, toFieldName(label), fieldId);
  }
  return updateField(definition, fieldId, patch);
}

/**
 * Change a field's type, keeping its id (so saved answers stay attached) and
 * adjusting type-specific settings: choice types get options, file fields get
 * upload rules, and rules that no longer apply are dropped.
 */
export function changeFieldType(
  definition: FormSchema,
  fieldId: string,
  type: FieldType,
): FormSchema {
  const field = findField(definition, fieldId)?.field;
  if (!field || field.type === type) return definition;
  const info = FIELD_TYPE_INFO[type];
  const next: FieldDefinition = { ...field, type };

  if (info.hasOptions) {
    next.options = field.options?.length
      ? field.options
      : [createOption('Option 1'), createOption('Option 2')];
  } else {
    delete next.options;
  }
  if (type === 'file') {
    next.file = field.file ?? { ...FILE_FIELD_DEFAULTS, accept: [...FILE_FIELD_DEFAULTS.accept] };
  } else {
    delete next.file;
  }

  const rules = { ...(field.validation ?? {}) };
  if (!info.supportsLength) {
    delete rules.minLength;
    delete rules.maxLength;
  }
  if (!info.supportsRange) {
    delete rules.min;
    delete rules.max;
  }
  if (Object.keys(rules).length > 0) next.validation = rules;
  else delete next.validation;
  if (type === 'checkbox' || info.hasOptions || type === 'file') delete next.placeholder;

  return mapSections(definition, (s) => ({
    ...s,
    fields: s.fields.map((f) => (f.id === fieldId ? next : f)),
  }));
}

export function removeField(definition: FormSchema, fieldId: string): FormSchema {
  return mapSections(definition, (s) => ({
    ...s,
    fields: s.fields.filter((f) => f.id !== fieldId),
  }));
}

/** A copy right below the original, with new ids and a unique name. */
export function duplicateField(definition: FormSchema, fieldId: string) {
  const found = findField(definition, fieldId);
  if (!found) return { definition, id: fieldId };
  const original = found.field;
  const copy: FieldDefinition = {
    ...structuredClone(original),
    id: createId('fld'),
    label: `${original.label} (copy)`,
    name: uniqueFieldName(definition, `${original.name}_copy`.slice(0, 64)),
  };
  if (copy.options) copy.options = copy.options.map((o) => ({ ...o, id: createId('opt') }));
  return {
    definition: mapSections(definition, (s) => {
      const index = s.fields.findIndex((f) => f.id === fieldId);
      if (index === -1) return s;
      const fields = [...s.fields];
      fields.splice(index + 1, 0, copy);
      return { ...s, fields };
    }),
    id: copy.id,
  };
}

export function moveFieldWithinSection(
  definition: FormSchema,
  sectionId: string,
  from: number,
  to: number,
): FormSchema {
  return mapSections(definition, (s) =>
    s.id === sectionId ? { ...s, fields: move(s.fields, from, to) } : s,
  );
}

/** Move a field to another section (possibly in another step), at the end. Its id is kept. */
export function moveFieldToSection(
  definition: FormSchema,
  fieldId: string,
  toSectionId: string,
): FormSchema {
  const found = findField(definition, fieldId);
  if (!found || found.sectionId === toSectionId) return definition;
  const without = removeField(definition, fieldId);
  return mapSections(without, (s) =>
    s.id === toSectionId ? { ...s, fields: [...s.fields, found.field] } : s,
  );
}

// --- What a publish changes ------------------------------------------------------

export interface FieldChange {
  field: FieldDefinition;
  changes: string[];
}

export interface DefinitionDiff {
  added: FieldDefinition[];
  removed: FieldDefinition[];
  changed: FieldChange[];
  structureChanged: boolean;
}

const sameJson = (a: unknown, b: unknown) =>
  JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Field-level differences between the published version and the draft, matched by field id. */
export function diffDefinitions(published: FormSchema | null, draft: FormSchema): DefinitionDiff {
  const before = new Map(published ? listFields(published).map((l) => [l.field.id, l]) : []);
  const after = new Map(listFields(draft).map((l) => [l.field.id, l]));

  const added = [...after.values()].filter((l) => !before.has(l.field.id)).map((l) => l.field);
  const removed = [...before.values()].filter((l) => !after.has(l.field.id)).map((l) => l.field);
  const changed: FieldChange[] = [];

  for (const [id, now] of after) {
    const old = before.get(id);
    if (!old) continue;
    const a = old.field;
    const b = now.field;
    const changes: string[] = [];
    if (a.label !== b.label) changes.push(`label "${a.label}" → "${b.label}"`);
    if (a.name !== b.name) changes.push(`name ${a.name} → ${b.name}`);
    if (a.type !== b.type)
      changes.push(`type ${FIELD_TYPE_INFO[a.type].label} → ${FIELD_TYPE_INFO[b.type].label}`);
    if (a.required !== b.required) changes.push(b.required ? 'now required' : 'now optional');
    if (!sameJson(a.options, b.options)) changes.push('options changed');
    if (!sameJson(a.validation, b.validation)) changes.push('rules changed');
    if (!sameJson(a.file, b.file)) changes.push('file rules changed');
    if (a.helpText !== b.helpText || a.placeholder !== b.placeholder)
      changes.push('help text changed');
    if (old.stepId !== now.stepId || old.sectionId !== now.sectionId) changes.push('moved');
    if (changes.length > 0) changed.push({ field: b, changes });
  }

  const shape = (d: FormSchema | null) =>
    d?.steps.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      sections: s.sections.map((c) => ({
        id: c.id,
        title: c.title,
        description: c.description,
        fields: c.fields.map((f) => f.id),
      })),
    })) ?? [];
  const structureChanged = !sameJson(shape(published), shape(draft));

  return { added, removed, changed, structureChanged };
}
