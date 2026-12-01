import { UPLOAD_MIME_TYPES, getFileConfig, type FieldDefinition, type FileRef } from '@dfe/shared';
import {
  ActionIcon,
  Anchor,
  Button,
  FileButton,
  Group,
  Input,
  Paper,
  Stack,
  Text,
} from '@mantine/core';
import { IconFile, IconTrash, IconUpload } from '@tabler/icons-react';
import { useState, type ReactNode } from 'react';
import { uploadsApi } from '../../api/endpoints';
import { ApiError } from '../../api/http';
import { usePreviewMode } from './RendererMode';

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * File question: uploads each chosen file straight away (the server checks
 * its real type), and stores the returned file references as the answer.
 */
export function FileFieldInput({
  field,
  formId,
  label,
  value,
  onChange,
  onBlur,
  error,
}: {
  field: FieldDefinition;
  formId: string;
  label: ReactNode;
  value: FileRef[];
  onChange: (files: FileRef[]) => void;
  onBlur: () => void;
  error?: string | undefined;
}) {
  const config = getFileConfig(field);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const accept = config.accept
    .flatMap((type) => [type, ...UPLOAD_MIME_TYPES[type].extensions])
    .join(',');
  const allowed = config.accept.map((type) => UPLOAD_MIME_TYPES[type].label).join(', ');
  const full = value.length >= config.maxFiles;
  const preview = usePreviewMode();

  const upload = async (file: File | null) => {
    if (!file) return;
    setUploadError(null);
    if (file.size > config.maxSizeMB * 1024 * 1024) {
      setUploadError(`"${file.name}" is larger than ${config.maxSizeMB} MB.`);
      return;
    }
    setUploading(true);
    try {
      const { file: ref } = await uploadsApi.upload({ formId, fieldId: field.id, file });
      onChange([...value, ref]);
    } catch (err) {
      setUploadError(err instanceof ApiError ? err.message : 'Upload failed. Please try again.');
    } finally {
      setUploading(false);
      onBlur();
    }
  };

  const remove = (uploadId: string) => {
    onChange(value.filter((f) => f.uploadId !== uploadId));
    onBlur();
    // The file is not part of a submission yet, so it can go. Failure is harmless:
    // unused uploads are also cleaned up by the server.
    uploadsApi.remove(uploadId).catch(() => undefined);
  };

  return (
    <Input.Wrapper
      label={label}
      description={
        field.helpText ??
        `${allowed}. Up to ${config.maxSizeMB} MB${config.maxFiles > 1 ? `, ${config.maxFiles} files` : ''}.`
      }
      error={uploadError ?? error}
      required={field.required}
    >
      <Stack gap={6} mt={6}>
        {value.map((file) => (
          <Paper key={file.uploadId} withBorder p="xs" radius="sm">
            <Group justify="space-between" wrap="nowrap">
              <Group gap="xs" wrap="nowrap" style={{ minWidth: 0 }}>
                <IconFile size={18} />
                <Anchor href={uploadsApi.downloadUrl(file.uploadId)} size="sm" truncate>
                  {file.name}
                </Anchor>
                <Text size="xs" c="dimmed">
                  {formatSize(file.size)}
                </Text>
              </Group>
              <ActionIcon
                variant="subtle"
                color="red"
                aria-label={`Remove ${file.name}`}
                onClick={() => remove(file.uploadId)}
              >
                <IconTrash size={16} />
              </ActionIcon>
            </Group>
          </Paper>
        ))}
        {preview && (
          <Text size="xs" c="dimmed">
            Uploads are switched off in preview.
          </Text>
        )}
        {!full && !preview && (
          <FileButton onChange={(f) => void upload(f)} accept={accept}>
            {(props) => (
              <Button
                {...props}
                variant="default"
                leftSection={<IconUpload size={16} />}
                loading={uploading}
                w="fit-content"
              >
                {value.length === 0 ? 'Choose file' : 'Add another file'}
              </Button>
            )}
          </FileButton>
        )}
      </Stack>
    </Input.Wrapper>
  );
}
