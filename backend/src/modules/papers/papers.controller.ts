import { Request, Response, NextFunction } from 'express';
import * as PapersService from './papers.service';

export async function listPapers(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    res.json(await PapersService.listPapers(req.user!.userId));
  } catch (err) {
    next(err);
  }
}

export async function createTestFromPaper(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const test = await PapersService.createTestFromPaper(req.user!.userId, req.params.paperId, req.body);
    res.status(201).json(test);
  } catch (err) {
    next(err);
  }
}
