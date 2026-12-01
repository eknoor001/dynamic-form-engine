import { Router } from 'express';
import { currentUser } from '../../middleware/authenticate.js';
import { getSubmission, listMySubmissions } from './submissions.service.js';

/** The signed-in user's submissions. Admins can open any submission by id. */
export const submissionsRouter = Router();

submissionsRouter.get('/', async (req, res) => {
  res.json({ submissions: await listMySubmissions(currentUser(req)) });
});

submissionsRouter.get('/:submissionId', async (req, res) => {
  res.json(await getSubmission(req.params.submissionId, currentUser(req)));
});
