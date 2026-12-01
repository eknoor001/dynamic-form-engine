import { checkFormSchema, listFields, type FieldDefinition, type FormSchema } from '@dfe/shared';
import { describe, expect, it } from 'vitest';
import {
  addField,
  addSection,
  addStep,
  changeFieldType,
  diffDefinitions,
  duplicateField,
  moveFieldToSection,
  moveFieldWithinSection,
  moveSectionToStep,
  moveStep,
  removeField,
  removeStep,
  setFieldLabel,
  toFieldName,
  uniqueFieldName,
} from './model';

const field = (id: string, extra: Partial<FieldDefinition> = {}): FieldDefinition => ({
  id,
  name: id.replace('fld_', ''),
  label: id,
  type: 'text',
  required: false,
  ...extra,
});

const base = (): FormSchema => ({
  steps: [
    {
      id: 'stp_1',
      title: 'One',
      sections: [
        { id: 'sec_a', title: 'A', fields: [field('fld_a1'), field('fld_a2')] },
        { id: 'sec_b', title: 'B', fields: [field('fld_b1')] },
      ],
    },
    { id: 'stp_2', title: 'Two', sections: [{ id: 'sec_c', title: 'C', fields: [] }] },
  ],
});

const ids = (d: FormSchema) => listFields(d).map((l) => l.field.id);

describe('names', () => {
  it('derives a valid machine name from a label', () => {
    expect(toFieldName('Company VAT no.')).toBe('company_vat_no');
    expect(toFieldName('  2nd   address!! ')).toBe('nd_address');
    expect(toFieldName('???')).toBe('field');
  });

  it('keeps names unique, ignoring case', () => {
    const d = base();
    expect(uniqueFieldName(d, 'A1')).toBe('A1_2');
    expect(uniqueFieldName(d, 'a1', 'fld_a1')).toBe('a1');
    expect(uniqueFieldName(d, 'fresh')).toBe('fresh');
  });

  it('keeps an auto-generated name in step with the label, but not a hand-written one', () => {
    const added = addField(base(), 'sec_a', 'text');
    const { id } = added;
    const definition = setFieldLabel(added.definition, id, 'Trading name');
    expect(listFields(definition).find((l) => l.field.id === id)?.field.name).toBe('trading_name');

    const handWritten = setFieldLabel(base(), 'fld_a1', 'Something else');
    expect(listFields(handWritten)[0]?.field).toMatchObject({
      label: 'Something else',
      name: 'a1',
    });
  });
});

describe('adding, removing and reordering', () => {
  it('adds steps and sections and fields that make a publishable form', () => {
    let d: FormSchema = { steps: [] };
    const step = addStep(d);
    d = step.definition;
    const section = addSection(d, step.id);
    d = section.definition;
    d = addField(d, section.id, 'select').definition;
    d = addField(d, section.id, 'select').definition;

    expect(d.steps).toHaveLength(1);
    expect(d.steps[0]?.sections).toHaveLength(2);
    expect(checkFormSchema(d, 'publish').map((i) => i.code)).toEqual(['EMPTY_SECTION']);
    const names = listFields(d).map((l) => l.field.name);
    expect(new Set(names).size).toBe(2);
  });

  it('removes and reorders without touching other items', () => {
    expect(ids(removeField(base(), 'fld_a1'))).toEqual(['fld_a2', 'fld_b1']);
    expect(removeStep(base(), 'stp_2').steps.map((s) => s.id)).toEqual(['stp_1']);
    expect(moveStep(base(), 1, 0).steps.map((s) => s.id)).toEqual(['stp_2', 'stp_1']);
    expect(ids(moveFieldWithinSection(base(), 'sec_a', 0, 1))).toEqual([
      'fld_a2',
      'fld_a1',
      'fld_b1',
    ]);
  });

  it('moves fields and sections across the tree, keeping ids', () => {
    const moved = moveFieldToSection(base(), 'fld_a1', 'sec_c');
    expect(moved.steps[1]?.sections[0]?.fields.map((f) => f.id)).toEqual(['fld_a1']);
    expect(ids(moved)).toHaveLength(3);

    const section = moveSectionToStep(base(), 'sec_b', 'stp_2');
    expect(section.steps[1]?.sections.map((s) => s.id)).toEqual(['sec_c', 'sec_b']);
  });

  it('duplicates a field with new ids right after the original', () => {
    const d = changeFieldType(base(), 'fld_a1', 'radio');
    const { definition, id } = duplicateField(d, 'fld_a1');
    const fields = definition.steps[0]?.sections[0]?.fields ?? [];
    expect(fields.map((f) => f.id)).toEqual(['fld_a1', id, 'fld_a2']);
    expect(fields[1]?.name).toBe('a1_copy');
    expect(fields[1]?.options?.[0]?.id).not.toBe(fields[0]?.options?.[0]?.id);
  });

  it('never mutates its input', () => {
    const d = base();
    const snapshot = structuredClone(d);
    removeField(d, 'fld_a1');
    moveStep(d, 0, 1);
    changeFieldType(d, 'fld_a1', 'checkboxGroup');
    expect(d).toEqual(snapshot);
  });
});

describe('changing a field type', () => {
  it('adds options for choice types and upload rules for files, dropping rules that no longer apply', () => {
    let d = changeFieldType(base(), 'fld_a1', 'select');
    let f = listFields(d)[0]?.field;
    expect(f?.options).toHaveLength(2);
    expect(f?.id).toBe('fld_a1');

    d = changeFieldType(d, 'fld_a1', 'file');
    f = listFields(d)[0]?.field;
    expect(f?.options).toBeUndefined();
    expect(f?.file?.accept.length).toBeGreaterThan(0);

    const withRules = changeFieldType(
      {
        steps: [
          {
            id: 's',
            title: 'S',
            sections: [
              { id: 'c', title: '', fields: [field('fld_x', { validation: { maxLength: 5 } })] },
            ],
          },
        ],
      },
      'fld_x',
      'number',
    );
    expect(listFields(withRules)[0]?.field.validation).toBeUndefined();
  });
});

describe('diffDefinitions', () => {
  it('lists added, removed and changed fields by id', () => {
    const published = base();
    let draft = removeField(base(), 'fld_b1');
    draft = setFieldLabel(draft, 'fld_a1', 'Company');
    draft = changeFieldType(draft, 'fld_a2', 'number');
    const added = addField(draft, 'sec_c', 'email');
    draft = added.definition;

    const diff = diffDefinitions(published, draft);
    expect(diff.added.map((f) => f.id)).toEqual([added.id]);
    expect(diff.removed.map((f) => f.id)).toEqual(['fld_b1']);
    expect(diff.changed.map((c) => [c.field.id, c.changes])).toEqual([
      ['fld_a1', ['label "fld_a1" → "Company"']],
      ['fld_a2', ['type Short text → Number']],
    ]);
    expect(diff.structureChanged).toBe(true);
  });

  it('reports nothing for identical definitions, and everything as new before the first publish', () => {
    expect(diffDefinitions(base(), base())).toEqual({
      added: [],
      removed: [],
      changed: [],
      structureChanged: false,
    });
    expect(diffDefinitions(null, base()).added).toHaveLength(3);
  });
});
