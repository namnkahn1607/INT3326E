import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Patch, Put, Query, Req, StreamableFile,
  UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { noQuery, parseCustomerSettingsPatch } from './customer-account.dto';
import { CustomerAccountRepository } from './customer-account.repository';
import { CustomerAvatarService, MAX_AVATAR_BYTES, type AvatarUpload } from './customer-avatar.service';

@Controller('customers/me')
@Roles(UserRole.CUSTOMER)
@UseGuards(BusinessUserGuard)
export class CustomerSettingsController {
  constructor(@Inject(CustomerAccountRepository) private readonly account: CustomerAccountRepository,
    @Inject(CustomerAvatarService) private readonly images: CustomerAvatarService) {}

  @Get('settings')
  @Header('Cache-Control', 'no-store')
  settings(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noQuery(query); return this.account.settings(request.businessUser!.id);
  }

  @Patch('settings')
  @Header('Cache-Control', 'no-store')
  save(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    noQuery(query); return this.account.updateSettings(request.businessUser!.id, parseCustomerSettingsPatch(body));
  }

  @Get('avatar')
  @Header('Cache-Control', 'no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async avatar(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return new StreamableFile(await this.account.avatar(request.businessUser!.id), { type: 'image/webp', disposition: 'inline; filename="avatar.webp"' });
  }

  @Put('avatar')
  @Header('Cache-Control', 'no-store')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_AVATAR_BYTES, files: 1, fields: 0 } }))
  async upload(@Req() request: AuthenticatedRequest, @UploadedFile() file: AvatarUpload | undefined, @Query() query: Record<string, unknown>) {
    noQuery(query); return this.account.saveAvatar(request.businessUser!.id, await this.images.normalize(file));
  }

  @Delete('avatar')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  remove(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noQuery(query); return this.account.deleteAvatar(request.businessUser!.id);
  }
}
