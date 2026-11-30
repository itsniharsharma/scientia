import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { logger } from '../../shared/logger';
import { ImageService } from './image.service';
import { CloudinaryService } from './cloudinary.service';
import { UploadImageError, UploadDatabaseError } from '../errors';
import { fillPictureQuestion } from '../../modules/papers/papers.service';
import type { QuestionContent } from '../../modules/papers/paper-file';

// Fills a picture question of an uploaded paper: the photo goes through the
// same compress → Cloudinary streaming pipeline as question-bank uploads, then
// is saved on the paper's slot together with the type and answer given in
// Telegram — never on a new bank question.
export class PaperImageService {
  constructor(
    private readonly image = new ImageService(),
    private readonly cloudinary = new CloudinaryService(),
  ) {}

  async save(params: {
    paperId: string;
    paperQuestionId: string;
    teacherId: string;
    content: QuestionContent;
    imageStream: NodeJS.ReadableStream;
  }): Promise<string> {
    const { paperId, paperQuestionId, teacherId, content, imageStream } = params;

    const { writeStream, result } = this.cloudinary.createUploadStream(`scientia/papers/${paperId}`);
    // If the pipeline fails, `result` rejects too; that is reported through
    // the pipeline error, so keep it from surfacing as an unhandled rejection.
    result.catch(() => undefined);

    try {
      await pipeline(Readable.from(imageStream as AsyncIterable<unknown>), this.image.createTransform(), writeStream);
    } catch (err) {
      throw new UploadImageError(
        `Streaming pipeline failed: ${err instanceof Error ? err.message : String(err)}`,
        err instanceof Error ? err : undefined,
      );
    }
    const uploaded = await result; // UploadCloudinaryError on failure

    try {
      await fillPictureQuestion(paperQuestionId, teacherId, { ...content, imageUrl: uploaded.secureUrl });
    } catch (err) {
      await this.cloudinary.delete(uploaded.publicId).catch((deleteErr: unknown) => {
        logger.error('PAPER_IMAGE_ROLLBACK_FAILED', {
          paperQuestionId,
          publicId: uploaded.publicId,
          error: deleteErr instanceof Error ? deleteErr.message : String(deleteErr),
        });
      });
      throw new UploadDatabaseError(
        'Failed to save the picture question',
        err instanceof Error ? err : new Error(String(err)),
      );
    }

    return uploaded.secureUrl;
  }
}

export const paperImageService = new PaperImageService();
