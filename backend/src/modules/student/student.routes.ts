import { Router } from 'express';
import { authenticate } from '../../shared/middleware/authenticate';
import { requireRole } from '../../shared/middleware/require-role';
import * as AttemptsController from '../attempts/attempts.controller';
import * as StudentController from './student.controller';

const router = Router();

router.use(authenticate, requireRole('STUDENT'));

// Existing
router.get('/tests', AttemptsController.listScheduledTests);
router.get('/dashboard', AttemptsController.getStudentDashboard);

// Student V2
router.get('/batches', StudentController.listBatches);
router.get('/batches/:batchId', StudentController.getBatch);
router.get('/profile', StudentController.getProfile);
router.get('/attempts', StudentController.listAttempts);

// Institutes the student is enrolled in (Profile page).
router.get('/organisations', StudentController.listMyOrganisations);

// Join Community — a student can only ever enrol or unenrol THEMSELVES:
// the student id comes from the session, never the request. PUT/DELETE are
// idempotent: joining twice or leaving twice is not an error.
router.get('/institutes', StudentController.listInstitutes);
router.put('/institutes/:organisationId/membership', StudentController.joinInstitute);
router.delete('/institutes/:organisationId/membership', StudentController.leaveInstitute);

export default router;
