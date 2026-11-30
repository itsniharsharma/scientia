import { Router } from 'express';
import { createTestFromPaperSchema } from '@scientia/validators';
import { validate } from '../../shared/middleware/validate';
import { authenticate } from '../../shared/middleware/authenticate';
import { requireRole } from '../../shared/middleware/require-role';
import * as PapersController from './papers.controller';

// Teachers' uploaded papers (imported with scripts/import-paper.ts).
const router = Router();

router.use(authenticate, requireRole('TEACHER'));

// GET /papers — the teacher's uploaded papers, with photos still pending
router.get('/', PapersController.listPapers);

// POST /papers/:paperId/tests — create a DRAFT test from an uploaded paper
router.post('/:paperId/tests', validate(createTestFromPaperSchema), PapersController.createTestFromPaper);

export default router;
