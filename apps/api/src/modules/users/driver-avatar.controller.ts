import { Controller, Get, Header, Inject, Put, Query, Req, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiProblem } from '../../common/api-problem';
import { MAX_AVATAR_BYTES, normalizeAvatar, type AvatarUpload } from '../../common/avatar';
import { driverTrustEnabled } from '../driver-trust/driver-trust.rules';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from './business-user.guard';
import { UsersRepository } from './users.repository';

function noQuery(query: Record<string, unknown>): void {
  if (Object.keys(query).length) {
    throw new ApiProblem(400, 'VALIDATION_ERROR', 'Tham số truy vấn không được hỗ trợ');
  }
}

@Controller('drivers/me/avatar')
@Roles(UserRole.DRIVER)
@UseGuards(BusinessUserGuard)
export class DriverAvatarController {
  constructor(@Inject(UsersRepository) private readonly users: UsersRepository) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async read(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>): Promise<StreamableFile> {
    noQuery(query);
    const image = await this.users.findDriverAvatar(request.businessUser!.id);
    if (!image) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Chưa có ảnh đại diện');
    return new StreamableFile(image, { type: 'image/webp' });
  }

  @Put()
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  // Busboy signals the size limit when the byte count reaches it.
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES + 1, files: 1, fields: 0 } }))
  async replace(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>, @UploadedFile() file?: AvatarUpload): Promise<StreamableFile> {
    if (driverTrustEnabled()) throw new ApiProblem(409,'AVATAR_REVIEW_REQUIRED','Gửi ảnh mới để quản trị viên duyệt trước khi sử dụng');
    noQuery(query);
    const image = await normalizeAvatar(file);
    await this.users.saveDriverAvatar(request.businessUser!.id, image);
    return new StreamableFile(image, { type: 'image/webp' });
  }
}
