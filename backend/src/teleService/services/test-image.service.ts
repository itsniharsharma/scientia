import { pipeline } from 'stream/promises';
import { Readable } from 'stream';
import { ImageService } from './image.service';
import { CloudinaryService } from './cloudinary.service';
import { UploadImageError } from '../errors';
import { logger } from '../../shared/logger';

// Stores the photo of a question added to a test from Telegram: the same
// compress → Cloudinary streaming pipeline as every other upload. Saving the
// questions themselves is the caller's job, so it can save a whole set in one
// go and remove these images again if that fails.
export class TestImageService {
  constructor(
    private readonly image = new ImageService(),
    private readonly cloudinary = new CloudinaryService(),
  ) {}

  async upload(testId: string, imageStream: NodeJS.ReadableStream): Promise<{ url: string; publicId: string }> {
    const { writeStream, result } = this.cloudinary.createUploadStream(`scientia/tests/${testId}`);
    // A pipeline failure rejects `result` too; it is reported through the
    // pipeline error, so keep it from surfacing as an unhandled rejection.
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
    return { url: uploaded.secureUrl, publicId: uploaded.publicId };
  }

  /** Best effort: a leftover image costs storage, never correctness. */
  async removeAll(publicIds: string[]): Promise<void> {
    await Promise.all(
      publicIds.map((publicId) =>
        this.cloudinary.delete(publicId).catch((err: unknown) => {
          logger.error('TEST_IMAGE_ROLLBACK_FAILED', {
            publicId,
            error: err instanceof Error ? err.message : String(err),
          });
        }),
      ),
    );
  }
}

export const testImageService = new TestImageService();
