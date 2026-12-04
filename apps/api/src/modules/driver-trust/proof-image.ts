import sharp from 'sharp';
import { ApiProblem } from '../../common/api-problem';
import type { AvatarUpload } from '../../common/avatar';

export const MAX_PROOF_UPLOAD_BYTES = 8 * 1024 * 1024;
export async function normalizeProofImage(file?: AvatarUpload) {
  if (!file?.buffer?.length) throw new ApiProblem(400,'VALIDATION_ERROR','Chụp ảnh minh chứng để tiếp tục');
  if (file.size>MAX_PROOF_UPLOAD_BYTES || file.buffer.length>MAX_PROOF_UPLOAD_BYTES) throw new ApiProblem(413,'PAYLOAD_TOO_LARGE','Ảnh vượt quá 8 MB');
  if (!['image/jpeg','image/png','image/webp'].includes(file.mimetype)) throw new ApiProblem(415,'UNSUPPORTED_MEDIA_TYPE','Chỉ nhận ảnh JPG, PNG hoặc WebP');
  let data: Buffer;
  try {
    const image=sharp(file.buffer,{limitInputPixels:24_000_000,failOn:'warning'});
    const info=await image.metadata();
    if (!['jpeg','png','webp'].includes(info.format??'') || (info.pages??1)>1) throw new Error('Unsupported image');
    if (Math.min(info.width??0,info.height??0)<240 || Math.max(info.width??0,info.height??0)<320) throw new Error('Image is too small');
    data=await image.rotate().resize({width:1600,height:1600,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();
  } catch { throw new ApiProblem(400,'VALIDATION_ERROR','Ảnh không hợp lệ. Vui lòng chụp lại'); }
  if (data.length>1048576) throw new ApiProblem(413,'PAYLOAD_TOO_LARGE','Ảnh sau xử lý còn quá lớn. Vui lòng chụp lại');
  return data;
}
