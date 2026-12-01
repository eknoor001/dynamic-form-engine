import {
  convertValue,
  deepEqualJson,
  getFieldMap,
  type AnswerValue,
  type Answers,
  type FormSchema,
} from '@dfe/shared';

/**
 * After a new version was published while the user was typing, the server
 * has migrated the last *saved* answers. This re-applies the user's edits
 * that were not saved yet, for fields that still exist and whose edit still
 * fits the field (using the same conversion rules as the migration engine).
 */
export function carryUnsavedEdits(
  oldDefinition: FormSchema,
  newDefinition: FormSchema,
  lastSaved: Answers,
  unsaved: Answers,
  migrated: Answers,
): { answers: Answers; carried: string[] } {
  const oldFields = getFieldMap(oldDefinition);
  const newFields = getFieldMap(newDefinition);
  const answers: Answers = { ...migrated };
  const carried: string[] = [];

  const ids = new Set([...Object.keys(unsaved), ...Object.keys(lastSaved)]);
  for (const id of ids) {
    const value: AnswerValue | undefined = unsaved[id];
    if (deepEqualJson(value ?? null, lastSaved[id] ?? null)) continue; // not an unsaved edit
    const from = oldFields.get(id);
    const to = newFields.get(id);
    if (from === undefined || to === undefined) continue;

    const conversion = convertValue(value, from, to);
    if (!conversion.ok) continue;
    if (conversion.value === undefined) delete answers[id];
    else answers[id] = conversion.value;
    carried.push(id);
  }
  return { answers, carried };
}
