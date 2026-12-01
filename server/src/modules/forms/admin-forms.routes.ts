import { Router } from 'express';
import { z } from 'zod';
import { parseObjectId } from '../../lib/ids.js';
import { currentUser } from '../../middleware/authenticate.js';
import { HttpError } from '../../middleware/errors.js';
import { parseBody } from '../../middleware/validate.js';
import { listFormSubmissions } from '../submissions/submissions.service.js';
import {
  createForm,
  discardDraft,
  formNotFound,
  getDraft,
  getFormDetail,
  getVersion,
  listForms,
  listVersions,
  publishDraft,
  saveDraft,
  setArchived,
  updateFormDetails,
} from './forms.service.js';

const title = z.string().trim().min(1, 'Title is required').max(200);
const description = z.string().trim().max(2000);
const revision = z.number().int().min(0);

const createBody = z.object({ title, description: description.optional() });
const updateBody = z
  .object({ title: title.optional(), description: description.optional() })
  .refine((v) => v.title !== undefined || v.description !== undefined, 'Nothing to update');
const saveDraftBody = z.object({ definition: z.unknown(), revision });
const revisionBody = z.object({ revision });

/** Admin-only form template endpoints. Mounted behind authenticate + requireRole('admin'). */
export const adminFormsRouter = Router();

const formIdOf = (params: Record<string, string | string[] | undefined>) =>
  parseObjectId(params.formId, formNotFound);

adminFormsRouter.get('/', async (req, res) => {
  const forms = await listForms({ includeArchived: req.query.includeArchived === 'true' });
  res.json({ forms });
});

adminFormsRouter.post('/', async (req, res) => {
  const body = parseBody(createBody, req.body);
  res.status(201).json(await createForm(body, currentUser(req).id));
});

adminFormsRouter.get('/:formId', async (req, res) => {
  res.json(await getFormDetail(formIdOf(req.params)));
});

adminFormsRouter.patch('/:formId', async (req, res) => {
  const body = parseBody(updateBody, req.body);
  res.json({ form: await updateFormDetails(formIdOf(req.params), body) });
});

adminFormsRouter.post('/:formId/archive', async (req, res) => {
  res.json({ form: await setArchived(formIdOf(req.params), true) });
});

adminFormsRouter.post('/:formId/unarchive', async (req, res) => {
  res.json({ form: await setArchived(formIdOf(req.params), false) });
});

adminFormsRouter.get('/:formId/draft', async (req, res) => {
  res.json({ draft: await getDraft(formIdOf(req.params)) });
});

adminFormsRouter.put('/:formId/draft', async (req, res) => {
  const body = parseBody(saveDraftBody, req.body);
  res.json({ draft: await saveDraft(formIdOf(req.params), body, currentUser(req).id) });
});

adminFormsRouter.post('/:formId/draft/discard', async (req, res) => {
  const body = parseBody(revisionBody, req.body);
  res.json({ draft: await discardDraft(formIdOf(req.params), body.revision, currentUser(req).id) });
});

adminFormsRouter.post('/:formId/publish', async (req, res) => {
  const body = parseBody(revisionBody, req.body);
  res
    .status(201)
    .json(await publishDraft(formIdOf(req.params), body.revision, currentUser(req).id));
});

adminFormsRouter.get('/:formId/submissions', async (req, res) => {
  const formId = formIdOf(req.params);
  await getFormDetail(formId); // 404 for unknown forms
  res.json({ submissions: await listFormSubmissions(formId) });
});

adminFormsRouter.get('/:formId/versions', async (req, res) => {
  res.json({ versions: await listVersions(formIdOf(req.params)) });
});

adminFormsRouter.get('/:formId/versions/:versionNumber', async (req, res) => {
  const versionNumber = Number(req.params.versionNumber);
  if (!Number.isInteger(versionNumber) || versionNumber < 1) {
    throw new HttpError(404, 'VERSION_NOT_FOUND', 'Form version not found');
  }
  res.json({ version: await getVersion(formIdOf(req.params), versionNumber) });
});
