import { Injectable } from '@nestjs/common';
import sharp from 'sharp';
import { ApiProblem } from '../../common/api-problem';

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
export interface AvatarUpload { buffer: Buffer; mimetype: string; size: number }

@Injectable()
export class CustomerAvatarService {
  async normalize(file?: AvatarUpload): Promise<Buffer> {
    if (!file?.buffer?.length) throw new ApiProblem(400, 'VALIDATION_ERROR', 'Chọn ảnh đại diện để tải lên');
    if (file.size > MAX_AVATAR_BYTES || file.buffer.length > MAX_AVATAR_BYTES) throw new ApiProblem(413, 'PAYLOAD_TOO_LARGE', 'Ảnh vượt quá 2 MB');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.mimetype)) {
      throw new ApiProblem(415, 'UNSUPPORTED_MEDIA_TYPE', 'Chỉ nhận ảnh JPG, PNG hoặc WebP');
    }
    try {
      const image = sharp(file.buffer, { limitInputPixels: 16_777_216, failOn: 'warning' });
      const metadata = await image.metadata();
      if (!metadata.format || !['jpeg', 'png', 'webp'].includes(metadata.format) || (metadata.pages ?? 1) > 1) throw new Error();
      // Re-encode raster pixels; filenames and embedded location/EXIF metadata never reach storage or the response.
      return await image.rotate().resize(256, 256, { fit: 'cover' }).webp({ quality: 85 }).toBuffer();
    } catch {
      throw new ApiProblem(400, 'VALIDATION_ERROR', 'Ảnh không hợp lệ hoặc quá lớn để xử lý. Vui lòng chọn ảnh khác.');
    }
  }
}
