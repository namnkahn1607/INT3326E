import { Controller, Get, Header, Inject, Query, Req, UseGuards } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from './business-user.guard';
import { UsersRepository, type DriverProfile } from './users.repository';

@Controller('drivers/me')
@Roles(UserRole.DRIVER)
@UseGuards(BusinessUserGuard)
export class DriverProfileController {
  constructor(@Inject(UsersRepository) private readonly users: UsersRepository) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  async read(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>): Promise<DriverProfile> {
    if (Object.keys(query).length) {
      throw new ApiProblem(400, 'VALIDATION_ERROR', 'Tham số truy vấn không được hỗ trợ');
    }
    const profile = await this.users.findDriverProfile(request.businessUser!.id);
    if (!profile) {
      throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy hồ sơ tài xế');
    }
    return profile;
  }
}
