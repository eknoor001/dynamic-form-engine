import { parseFormSchema, type FormSchema } from '@dfe/shared';
import type { Selection } from './model';

export interface Problem {
  message: string;
  /** The tree item the problem belongs to, if any. */
  selection: Selection;
}

export interface Problems {
  /** Everything that blocks publishing, in tree order. */
  list: Problem[];
  /** Messages per step/section/field id. */
  byItem: Map<string, string[]>;
  /** Whether the draft can be saved at all (structure is valid). */
  canSave: boolean;
}

/** Turn an issue path such as ['steps', 0, 'sections', 1, 'fields', 2, 'name'] into the item it points at. */
function selectionForPath(definition: FormSchema, path: (string | number)[]): Selection {
  const [, si, , ci, , fi] = path;
  const step = typeof si === 'number' ? definition.steps[si] : undefined;
  const section = step && typeof ci === 'number' ? step.sections[ci] : undefined;
  const field = section && typeof fi === 'number' ? section.fields[fi] : undefined;
  if (field) return { kind: 'field', id: field.id };
  if (section) return { kind: 'section', id: section.id };
  if (step) return { kind: 'step', id: step.id };
  return null;
}

/** Problems that would block publishing, using the same checks as the server. */
export function collectProblems(definition: FormSchema): Problems {
  const publish = parseFormSchema(definition, 'publish');
  const list: Problem[] = publish.success
    ? []
    : publish.issues.map((issue) => ({
        message: issue.message,
        selection: selectionForPath(definition, issue.path),
      }));

  const byItem = new Map<string, string[]>();
  for (const problem of list) {
    if (!problem.selection) continue;
    const messages = byItem.get(problem.selection.id) ?? [];
    if (!messages.includes(problem.message)) messages.push(problem.message);
    byItem.set(problem.selection.id, messages);
  }

  return { list, byItem, canSave: parseFormSchema(definition, 'draft').success };
}
