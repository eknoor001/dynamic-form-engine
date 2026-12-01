import path from 'node:path';
import {
  UPLOAD_MIME_TYPES,
  getFieldMap,
  getFileConfig,
  isUploadMimeType,
  type FileRef,
} from '@dfe/shared';
import { fileTypeFromBuffer } from 'file-type';
import { Types } from 'mongoose';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { HttpError } from '../../middleware/errors.js';
import type { AuthUser } from '../auth/auth.types.js';
import { DraftModel } from '../drafts/draft.model.js';
import { getAvailableForm } from '../forms/available-forms.js';
import { storage } from './storage.js';
import { UploadModel, type UploadDocument } from './upload.model.js';

type UploadDoc = UploadDocument;

const MB = 1024 * 1024;
const uploadNotFound = () => new HttpError(404, 'UPLOAD_NOT_FOUND', 'File not found');

export function toFileRef(upload: UploadDoc): FileRef {
  return {
    uploadId: upload.id as string,
    name: upload.originalName,
    size: upload.size,
    mimeType: upload.mimeType,
  };
}

/** Keep only the base name, without control characters. */
export function sanitizeFileName(name: string): string {
  const base = path.posix.basename(name.replace(/\\/g, '/'));
  const clean = [...base]
    .filter((char) => {
      const code = char.charCodeAt(0);
      return code >= 0x20 && code !== 0x7f;
    })
    .join('')
    .trim();
  return clean.slice(0, 255) || 'file';
}

/**
 * Store a file for a file field of the latest published version. The type is
 * detected from the file's content (magic bytes), never from its name or the
 * browser's claim, and must be one the field allows.
 */
export async function createUpload(input: {
  user: AuthUser;
  formId: Types.ObjectId;
  fieldId: string;
  file: { buffer: Buffer; originalName: string; size: number };
}): Promise<FileRef> {
  const { definition } = await getAvailableForm(input.formId);
  const field = getFieldMap(definition).get(input.fieldId);
  if (field === undefined || field.type !== 'file') {
    throw new HttpError(400, 'INVALID_FIELD', 'This question does not accept files');
  }

  const config = getFileConfig(field);
  if (input.file.size > config.maxSizeMB * MB) {
    throw new HttpError(413, 'FILE_TOO_LARGE', `Files must be at most ${config.maxSizeMB} MB`);
  }

  const detected = await fileTypeFromBuffer(input.file.buffer);
  const mime = detected?.mime;
  if (mime === undefined || !isUploadMimeType(mime) || !config.accept.includes(mime)) {
    const allowed = config.accept.map((type) => UPLOAD_MIME_TYPES[type].label).join(', ');
    throw new HttpError(415, 'UNSUPPORTED_FILE_TYPE', `Allowed file types: ${allowed}`);
  }

  const storageKey = await storage.save(input.file.buffer);
  try {
    const upload = await UploadModel.create({
      ownerId: input.user.id,
      formId: input.formId,
      fieldId: input.fieldId,
      storageKey,
      originalName: sanitizeFileName(input.file.originalName),
      mimeType: mime,
      size: input.file.size,
    });
    return toFileRef(upload);
  } catch (err) {
    await storage.remove(storageKey);
    throw err;
  }
}

function parseUploadId(id: string): Types.ObjectId {
  if (!/^[0-9a-f]{24}$/i.test(id)) throw uploadNotFound();
  return new Types.ObjectId(id);
}

/** An upload the user may read: their own, or any for admins. Others get 404. */
export async function getReadableUpload(uploadId: string, user: AuthUser): Promise<UploadDoc> {
  const upload = await UploadModel.findById(parseUploadId(uploadId));
  if (upload === null) throw uploadNotFound();
  if (user.role !== 'admin' && String(upload.ownerId) !== user.id) throw uploadNotFound();
  return upload;
}

export function openUpload(upload: UploadDoc) {
  return storage.read(upload.storageKey);
}

/** Delete one of the user's own uploads that is not part of a submission yet. */
export async function deleteUpload(uploadId: string, user: AuthUser): Promise<void> {
  const upload = await UploadModel.findOne({ _id: parseUploadId(uploadId), ownerId: user.id });
  if (upload === null) throw uploadNotFound();
  if (upload.status !== 'temp') {
    throw new HttpError(409, 'UPLOAD_SUBMITTED', 'Files in a submitted form cannot be deleted');
  }
  await upload.deleteOne();
  await storage.remove(upload.storageKey);
}

/**
 * Turn file answers sent by the client ({ uploadId } items) into trusted
 * FileRefs read from the database. Every upload must belong to this user,
 * form and field; otherwise the request is rejected.
 */
export async function resolveFileRefs(
  refs: { uploadId: string }[],
  scope: { userId: string; formId: Types.ObjectId; fieldId: string },
): Promise<FileRef[]> {
  if (refs.length === 0) return [];
  const ids = refs.map((ref) => ref.uploadId);
  if (!ids.every((id) => /^[0-9a-f]{24}$/i.test(id)) || new Set(ids).size !== ids.length) {
    throw invalidFiles(scope.fieldId);
  }
  const uploads = await UploadModel.find({
    _id: { $in: ids },
    ownerId: scope.userId,
    formId: scope.formId,
    fieldId: scope.fieldId,
  });
  if (uploads.length !== ids.length) throw invalidFiles(scope.fieldId);
  const byId = new Map(uploads.map((u) => [u.id as string, u]));
  return ids.map((id) => toFileRef(byId.get(id) as UploadDoc));
}

const invalidFiles = (fieldId: string) =>
  new HttpError(400, 'VALIDATION_ERROR', 'Some files are not available', [
    { path: `answers.${fieldId}`, message: 'Upload the file again' },
  ]);

/**
 * Delete temporary uploads older than the TTL that no draft refers to (the
 * user uploaded a file and then replaced it, removed it or abandoned the form).
 */
export async function cleanupStaleUploads(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - env.UPLOAD_TEMP_TTL_HOURS * 60 * 60 * 1000);
  const stale = await UploadModel.find({ status: 'temp', createdAt: { $lt: cutoff } }).limit(500);
  let removed = 0;
  for (const upload of stale) {
    const inUse = await DraftModel.exists({
      userId: upload.ownerId,
      formId: upload.formId,
      [`answers.${upload.fieldId}.uploadId`]: upload.id as string,
    });
    if (inUse) continue;
    await UploadModel.deleteOne({ _id: upload._id, status: 'temp' });
    await storage.remove(upload.storageKey);
    removed += 1;
  }
  if (removed > 0) logger.info({ removed }, 'Removed stale uploads');
  return removed;
}
