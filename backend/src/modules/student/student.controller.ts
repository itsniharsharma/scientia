import { Request, Response, NextFunction } from 'express';
import * as StudentService from './student.service';
import * as OrganisationsService from '../organisations/organisations.service';
import * as CommunityService from './community.service';

// ─── Join Community ───────────────────────────────────────────────────────────
// The student is always req.user (verified session); :organisationId is
// validated against the database inside the service.

export async function listInstitutes(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await CommunityService.listCommunityInstitutes(req.user!.userId));
  } catch (err) { next(err); }
}

export async function joinInstitute(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await CommunityService.joinInstitute(req.user!.userId, req.params.organisationId));
  } catch (err) { next(err); }
}

export async function leaveInstitute(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    await CommunityService.leaveInstitute(req.user!.userId, req.params.organisationId);
    res.status(204).end();
  } catch (err) { next(err); }
}

export async function listBatches(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await StudentService.listStudentBatches(req.user!.userId);
    res.json(result);
  } catch (err) { next(err); }
}

export async function getBatch(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await StudentService.getStudentBatch(req.params.batchId, req.user!.userId);
    res.json(result);
  } catch (err) { next(err); }
}

export async function getProfile(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await StudentService.getStudentProfile(req.user!.userId);
    res.json(result);
  } catch (err) { next(err); }
}

export async function listAttempts(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const result = await StudentService.listStudentAttempts(req.user!.userId);
    res.json(result);
  } catch (err) { next(err); }
}

export async function listMyOrganisations(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    // req.user.userId comes only from the verified JWT — never from the
    // request body/params — so a student can never ask for another
    // student's organisation assignments through this endpoint.
    const result = await OrganisationsService.listMyStudentOrganisations(req.user!.userId);
    res.json(result);
  } catch (err) { next(err); }
}
