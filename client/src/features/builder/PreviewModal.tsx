import type { FormSchema } from '@dfe/shared';
import { Alert, Modal, Text } from '@mantine/core';
import { notifications } from '@mantine/notifications';
import { IconEye } from '@tabler/icons-react';
import { FormRenderer } from '../renderer/FormRenderer';
import { PreviewModeContext } from '../renderer/RendererMode';

/** Shows a definition exactly as users will see it, without saving anything. */
export function PreviewModal({
  opened,
  onClose,
  title,
  definition,
}: {
  opened: boolean;
  onClose: () => void;
  title: string;
  definition: FormSchema | null;
}) {
  return (
    <Modal opened={opened} onClose={onClose} title={title} size="xl" centered>
      {definition && (
        <PreviewModeContext.Provider value={true}>
          <FormRenderer
            formId=""
            definition={definition}
            initialAnswers={{}}
            initialStepId={null}
            notices={[]}
            toolbar={
              <Alert color="indigo" variant="light" icon={<IconEye size={18} />} p="xs">
                <Text size="sm">
                  Preview: try the form as a user would. Nothing is saved or submitted.
                </Text>
              </Alert>
            }
            onSubmit={async () => {
              notifications.show({
                message: 'Preview only: everything is valid, nothing was submitted.',
              });
            }}
          />
        </PreviewModeContext.Provider>
      )}
    </Modal>
  );
}
