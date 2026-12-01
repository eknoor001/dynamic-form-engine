import { Router } from 'express';
import { z } from 'zod';
import { parseObjectId } from '../../lib/ids.js';
import { currentUser } from '../../middleware/authenticate.js';
import { parseBody } from '../../middleware/validate.js';
import { deleteDraft, openDraft, saveDraft } from '../drafts/drafts.service.js';
import { submitDraft } from '../submissions/submissions.service.js';
import { formNotAvailable } from './available-forms.js';
import { getFormForUser, listAvailableForms } from './user-forms.service.js';

const revision = z.number().int().min(0);
const saveBody = z.object({
  answers: z.unknown(),
  currentStepId: z.string().max(64).nullable().default(null),
  versionId: z.string(),
  revision,
});
const submitBody = z.object({ versionId: z.string(), revision });

/** Endpoints for anyone signed in: browse published forms, fill them in, submit. */
export const userFormsRouter = Router();

const formIdOf = (params: Record<string, string | string[] | undefined>) =>
  parseObjectId(params.formId, formNotAvailable);

userFormsRouter.get('/', async (req, res) => {
  res.json({ forms: await listAvailableForms(currentUser(req)) });
});

userFormsRouter.get('/:formId', async (req, res) => {
  res.json(await getFormForUser(formIdOf(req.params)));
});

userFormsRouter.get('/:formId/draft', async (req, res) => {
  res.json(await openDraft(currentUser(req), formIdOf(req.params)));
});

userFormsRouter.put('/:formId/draft', async (req, res) => {
  const body = parseBody(saveBody, req.body);
  res.json({ draft: await saveDraft(currentUser(req), formIdOf(req.params), body) });
});

userFormsRouter.delete('/:formId/draft', async (req, res) => {
  await deleteDraft(currentUser(req), formIdOf(req.params));
  res.status(204).end();
});

userFormsRouter.post('/:formId/submit', async (req, res) => {
  const body = parseBody(submitBody, req.body);
  res
    .status(201)
    .json({ submission: await submitDraft(currentUser(req), formIdOf(req.params), body) });
});
