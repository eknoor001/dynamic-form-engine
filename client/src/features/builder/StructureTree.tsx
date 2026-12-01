import { FIELD_TYPES, FIELD_TYPE_INFO, type FieldType, type FormSchema } from '@dfe/shared';
import {
  ActionIcon,
  Badge,
  Button,
  Group,
  Menu,
  Paper,
  Stack,
  Text,
  UnstyledButton,
} from '@mantine/core';
import {
  IconArrowDown,
  IconArrowUp,
  IconArrowsMove,
  IconCopy,
  IconDots,
  IconPlus,
  IconTrash,
} from '@tabler/icons-react';
import type { ReactNode } from 'react';
import {
  addField,
  addSection,
  addStep,
  duplicateField,
  moveFieldToSection,
  moveFieldWithinSection,
  moveSection,
  moveSectionToStep,
  moveStep,
  removeField,
  removeSection,
  removeStep,
  type Selection,
} from './model';
import { SortableItem, SortableList } from './Sortable';

export interface StructureTreeProps {
  definition: FormSchema;
  selection: Selection;
  /** Fields and other items that have a problem blocking publish. */
  problemIds: Set<string>;
  onSelect: (selection: Selection) => void;
  onChange: (definition: FormSchema, select?: Selection) => void;
}

const selectedStyle = (selected: boolean, problem: boolean) => ({
  borderColor: selected
    ? 'var(--mantine-color-indigo-6)'
    : problem
      ? 'var(--mantine-color-orange-5)'
      : undefined,
  borderWidth: selected ? 2 : undefined,
});

function ItemMenu({ label, children }: { label: string; children: ReactNode }) {
  return (
    <Menu position="bottom-end" withinPortal shadow="md">
      <Menu.Target>
        <ActionIcon variant="subtle" color="gray" size="sm" aria-label={`Actions for ${label}`}>
          <IconDots size={16} />
        </ActionIcon>
      </Menu.Target>
      <Menu.Dropdown>{children}</Menu.Dropdown>
    </Menu>
  );
}

function AddQuestionMenu({ onAdd }: { onAdd: (type: FieldType) => void }) {
  return (
    <Menu position="bottom-start" withinPortal shadow="md">
      <Menu.Target>
        <Button size="xs" variant="subtle" leftSection={<IconPlus size={14} />}>
          Add question
        </Button>
      </Menu.Target>
      <Menu.Dropdown>
        {FIELD_TYPES.map((type) => (
          <Menu.Item key={type} onClick={() => onAdd(type)}>
            {FIELD_TYPE_INFO[type].label}
          </Menu.Item>
        ))}
      </Menu.Dropdown>
    </Menu>
  );
}

/** The form's steps → sections → questions, with drag-and-drop and per-item menus. */
export function StructureTree({
  definition,
  selection,
  problemIds,
  onSelect,
  onChange,
}: StructureTreeProps) {
  const isSelected = (kind: string, id: string) => selection?.kind === kind && selection.id === id;
  const allSections = definition.steps.flatMap((step, si) =>
    step.sections.map((section, ci) => ({
      id: section.id,
      label: `${step.title || `Step ${si + 1}`} › ${section.title || `Section ${ci + 1}`}`,
    })),
  );

  return (
    <Stack gap="sm">
      <SortableList
        ids={definition.steps.map((s) => s.id)}
        onMove={(from, to) => onChange(moveStep(definition, from, to))}
      >
        {definition.steps.map((step, stepIndex) => (
          <SortableItem key={step.id} id={step.id} label={step.title || `step ${stepIndex + 1}`}>
            {(stepHandle) => (
              <Paper
                withBorder
                radius="md"
                p="sm"
                style={selectedStyle(isSelected('step', step.id), problemIds.has(step.id))}
              >
                <Group gap={6} wrap="nowrap" mb="xs">
                  {stepHandle}
                  <UnstyledButton
                    style={{ flex: 1, minWidth: 0 }}
                    onClick={() => onSelect({ kind: 'step', id: step.id })}
                  >
                    <Text size="xs" c="dimmed">
                      Step {stepIndex + 1}
                    </Text>
                    <Text fw={600} truncate>
                      {step.title || 'Untitled step'}
                    </Text>
                  </UnstyledButton>
                  <ItemMenu label={step.title || `step ${stepIndex + 1}`}>
                    <Menu.Item
                      leftSection={<IconPlus size={14} />}
                      onClick={() => {
                        const added = addSection(definition, step.id);
                        onChange(added.definition, { kind: 'section', id: added.id });
                      }}
                    >
                      Add section
                    </Menu.Item>
                    <Menu.Item
                      leftSection={<IconArrowUp size={14} />}
                      disabled={stepIndex === 0}
                      onClick={() => onChange(moveStep(definition, stepIndex, stepIndex - 1))}
                    >
                      Move up
                    </Menu.Item>
                    <Menu.Item
                      leftSection={<IconArrowDown size={14} />}
                      disabled={stepIndex === definition.steps.length - 1}
                      onClick={() => onChange(moveStep(definition, stepIndex, stepIndex + 1))}
                    >
                      Move down
                    </Menu.Item>
                    <Menu.Divider />
                    <Menu.Item
                      color="red"
                      leftSection={<IconTrash size={14} />}
                      onClick={() => onChange(removeStep(definition, step.id), null)}
                    >
                      Delete step
                    </Menu.Item>
                  </ItemMenu>
                </Group>

                <Stack gap="xs" pl="md">
                  <SortableList
                    ids={step.sections.map((s) => s.id)}
                    onMove={(from, to) => onChange(moveSection(definition, step.id, from, to))}
                  >
                    {step.sections.map((section, sectionIndex) => (
                      <SortableItem
                        key={section.id}
                        id={section.id}
                        label={section.title || `section ${sectionIndex + 1}`}
                      >
                        {(sectionHandle) => (
                          <Paper
                            withBorder
                            radius="sm"
                            p="xs"
                            bg="var(--mantine-color-default-hover)"
                            style={selectedStyle(
                              isSelected('section', section.id),
                              problemIds.has(section.id),
                            )}
                          >
                            <Group gap={6} wrap="nowrap">
                              {sectionHandle}
                              <UnstyledButton
                                style={{ flex: 1, minWidth: 0 }}
                                onClick={() => onSelect({ kind: 'section', id: section.id })}
                              >
                                <Text
                                  size="sm"
                                  fw={500}
                                  truncate
                                  c={section.title ? undefined : 'dimmed'}
                                >
                                  {section.title || `Section ${sectionIndex + 1} (no title)`}
                                </Text>
                              </UnstyledButton>
                              <ItemMenu label={section.title || `section ${sectionIndex + 1}`}>
                                <Menu.Item
                                  leftSection={<IconArrowUp size={14} />}
                                  disabled={sectionIndex === 0}
                                  onClick={() =>
                                    onChange(
                                      moveSection(
                                        definition,
                                        step.id,
                                        sectionIndex,
                                        sectionIndex - 1,
                                      ),
                                    )
                                  }
                                >
                                  Move up
                                </Menu.Item>
                                <Menu.Item
                                  leftSection={<IconArrowDown size={14} />}
                                  disabled={sectionIndex === step.sections.length - 1}
                                  onClick={() =>
                                    onChange(
                                      moveSection(
                                        definition,
                                        step.id,
                                        sectionIndex,
                                        sectionIndex + 1,
                                      ),
                                    )
                                  }
                                >
                                  Move down
                                </Menu.Item>
                                {definition.steps.length > 1 && (
                                  <Menu.Label>Move to step</Menu.Label>
                                )}
                                {definition.steps
                                  .filter((s) => s.id !== step.id)
                                  .map((target) => (
                                    <Menu.Item
                                      key={target.id}
                                      leftSection={<IconArrowsMove size={14} />}
                                      onClick={() =>
                                        onChange(
                                          moveSectionToStep(definition, section.id, target.id),
                                        )
                                      }
                                    >
                                      {target.title || 'Untitled step'}
                                    </Menu.Item>
                                  ))}
                                <Menu.Divider />
                                <Menu.Item
                                  color="red"
                                  leftSection={<IconTrash size={14} />}
                                  onClick={() =>
                                    onChange(removeSection(definition, section.id), null)
                                  }
                                >
                                  Delete section
                                </Menu.Item>
                              </ItemMenu>
                            </Group>

                            <Stack gap={4} mt={6} pl="md">
                              <SortableList
                                ids={section.fields.map((f) => f.id)}
                                onMove={(from, to) =>
                                  onChange(moveFieldWithinSection(definition, section.id, from, to))
                                }
                              >
                                {section.fields.map((field, fieldIndex) => (
                                  <SortableItem key={field.id} id={field.id} label={field.label}>
                                    {(fieldHandle) => (
                                      <Paper
                                        withBorder
                                        radius="sm"
                                        px={6}
                                        py={4}
                                        style={selectedStyle(
                                          isSelected('field', field.id),
                                          problemIds.has(field.id),
                                        )}
                                      >
                                        <Group gap={6} wrap="nowrap">
                                          {fieldHandle}
                                          <UnstyledButton
                                            style={{ flex: 1, minWidth: 0 }}
                                            onClick={() =>
                                              onSelect({ kind: 'field', id: field.id })
                                            }
                                            aria-label={`Edit question ${field.label}`}
                                          >
                                            <Group gap={6} wrap="nowrap">
                                              <Text size="sm" truncate>
                                                {field.label || 'Untitled question'}
                                              </Text>
                                              {field.required && (
                                                <Text size="sm" c="red" aria-label="required">
                                                  *
                                                </Text>
                                              )}
                                            </Group>
                                          </UnstyledButton>
                                          <Badge
                                            size="xs"
                                            variant="light"
                                            color="gray"
                                            style={{ flexShrink: 0 }}
                                          >
                                            {FIELD_TYPE_INFO[field.type].label}
                                          </Badge>
                                          <ItemMenu label={field.label}>
                                            <Menu.Item
                                              leftSection={<IconCopy size={14} />}
                                              onClick={() => {
                                                const copy = duplicateField(definition, field.id);
                                                onChange(copy.definition, {
                                                  kind: 'field',
                                                  id: copy.id,
                                                });
                                              }}
                                            >
                                              Duplicate
                                            </Menu.Item>
                                            <Menu.Item
                                              leftSection={<IconArrowUp size={14} />}
                                              disabled={fieldIndex === 0}
                                              onClick={() =>
                                                onChange(
                                                  moveFieldWithinSection(
                                                    definition,
                                                    section.id,
                                                    fieldIndex,
                                                    fieldIndex - 1,
                                                  ),
                                                )
                                              }
                                            >
                                              Move up
                                            </Menu.Item>
                                            <Menu.Item
                                              leftSection={<IconArrowDown size={14} />}
                                              disabled={fieldIndex === section.fields.length - 1}
                                              onClick={() =>
                                                onChange(
                                                  moveFieldWithinSection(
                                                    definition,
                                                    section.id,
                                                    fieldIndex,
                                                    fieldIndex + 1,
                                                  ),
                                                )
                                              }
                                            >
                                              Move down
                                            </Menu.Item>
                                            {allSections.length > 1 && (
                                              <Menu.Label>Move to section</Menu.Label>
                                            )}
                                            {allSections
                                              .filter((s) => s.id !== section.id)
                                              .map((target) => (
                                                <Menu.Item
                                                  key={target.id}
                                                  leftSection={<IconArrowsMove size={14} />}
                                                  onClick={() =>
                                                    onChange(
                                                      moveFieldToSection(
                                                        definition,
                                                        field.id,
                                                        target.id,
                                                      ),
                                                    )
                                                  }
                                                >
                                                  {target.label}
                                                </Menu.Item>
                                              ))}
                                            <Menu.Divider />
                                            <Menu.Item
                                              color="red"
                                              leftSection={<IconTrash size={14} />}
                                              onClick={() =>
                                                onChange(removeField(definition, field.id), null)
                                              }
                                            >
                                              Delete question
                                            </Menu.Item>
                                          </ItemMenu>
                                        </Group>
                                      </Paper>
                                    )}
                                  </SortableItem>
                                ))}
                              </SortableList>
                              <div>
                                <AddQuestionMenu
                                  onAdd={(type) => {
                                    const added = addField(definition, section.id, type);
                                    onChange(added.definition, { kind: 'field', id: added.id });
                                  }}
                                />
                              </div>
                            </Stack>
                          </Paper>
                        )}
                      </SortableItem>
                    ))}
                  </SortableList>
                  <div>
                    <Button
                      size="xs"
                      variant="subtle"
                      color="gray"
                      leftSection={<IconPlus size={14} />}
                      onClick={() => {
                        const added = addSection(definition, step.id);
                        onChange(added.definition, { kind: 'section', id: added.id });
                      }}
                    >
                      Add section
                    </Button>
                  </div>
                </Stack>
              </Paper>
            )}
          </SortableItem>
        ))}
      </SortableList>

      <Button
        variant="light"
        leftSection={<IconPlus size={16} />}
        onClick={() => {
          const added = addStep(definition);
          onChange(added.definition, { kind: 'step', id: added.id });
        }}
      >
        Add step
      </Button>
    </Stack>
  );
}
