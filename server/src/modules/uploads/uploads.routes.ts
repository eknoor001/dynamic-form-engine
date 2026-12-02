import { LIMITS } from '@dfe/shared';
import { Router, type RequestHandler } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { parseObjectId } from '../../lib/ids.js';
import { currentUser } from '../../middleware/authenticate.js';
import { HttpError } from '../../middleware/errors.js';
import { parseBody } from '../../middleware/validate.js';
import { formNotAvailable } from '../forms/available-forms.js';
import { createUpload, deleteUpload, getReadableUpload, openUpload } from './uploads.service.js';

/** Files are kept in memory only long enough to sniff their type and store them. */
const multipart = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: LIMITS.fileMaxSizeMB * 1024 * 1024, files: 1, fields: 5, fieldSize: 1024 },
});

/**
 * Run multer and turn its errors into API errors. Any parsing failure (limits,
 * or a malformed multipart body such as control characters in a header) is
 * the client's fault: 400, or 413 for oversized files.
 */
const singleFile: RequestHandler = (req, res, next) => {
  multipart.single('file')(req, res, (err: unknown) => {
    if (err === undefined || err === null) {
      next();
    } else if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      next(
        new HttpError(413, 'FILE_TOO_LARGE', `Files must be at most ${LIMITS.fileMaxSizeMB} MB`),
      );
    } else {
      next(new HttpError(400, 'INVALID_UPLOAD', 'The upload could not be read'));
    }
  });
};

const uploadBody = z.object({ formId: z.string(), fieldId: z.string().min(1).max(64) });

/** Each account may upload at most 60 files per 10 minutes (protects disk space). */
const uploadLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  limit: 60,
  keyGenerator: (req) => currentUser(req).id,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  handler: (_req, _res, next) => {
    next(new HttpError(429, 'TOO_MANY_UPLOADS', 'Too many uploads. Please wait a few minutes.'));
  },
});

export const uploadsRouter = Router();

uploadsRouter.post('/', uploadLimiter, singleFile, async (req, res) => {
  const body = parseBody(uploadBody, req.body);
  if (req.file === undefined) throw new HttpError(400, 'NO_FILE', 'Choose a file to upload');
  const file = await createUpload({
    user: currentUser(req),
    formId: parseObjectId(body.formId, formNotAvailable),
    fieldId: body.fieldId,
    file: { buffer: req.file.buffer, originalName: req.file.originalname, size: req.file.size },
  });
  res.status(201).json({ file });
});

uploadsRouter.get('/:uploadId', async (req, res) => {
  const upload = await getReadableUpload(req.params.uploadId, currentUser(req));
  const stream = openUpload(upload);
  stream.once('error', () => {
    if (!res.headersSent) {
      res.status(404).json({ error: { code: 'UPLOAD_NOT_FOUND', message: 'File not found' } });
    } else {
      res.destroy();
    }
  });
  stream.once('open', () => {
    res.attachment(upload.originalName);
    res.type(upload.mimeType);
    res.setHeader('Content-Length', String(upload.size));
    res.setHeader('Cache-Control', 'private, no-store');
    stream.pipe(res);
  });
});

uploadsRouter.delete('/:uploadId', async (req, res) => {
  await deleteUpload(req.params.uploadId, currentUser(req));
  res.status(204).end();
});
