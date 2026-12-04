import { Body, Controller, Delete, Header, HttpCode, Inject, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { DriverSessionExempt } from './driver-session.decorator';
import { DriverSessionsService } from './driver-sessions.service';

@Controller('auth/driver-session')
@Roles(UserRole.DRIVER)
@UseGuards(BusinessUserGuard)
@DriverSessionExempt()
export class DriverSessionsController {
  constructor(@Inject(DriverSessionsService) private readonly sessions: DriverSessionsService) {}
  private validate(body: unknown, query: Record<string, unknown>) {
    if (Object.keys(query).length || (body !== undefined && (body === null || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length))) {
      throw new ApiProblem(400, 'VALIDATION_ERROR', 'Session requests do not accept identity overrides');
    }
  }
  @Post()
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  claim(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    this.validate(body, query);
    return this.sessions.claim(request.businessUser!.id, request.headers['x-driver-session']);
  }
  @Patch()
  @Header('Cache-Control', 'no-store')
  renew(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    this.validate(body, query);
    return this.sessions.renew(request.businessUser!.id, request.headers['x-driver-session']);
  }
  @Delete()
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  async release(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    this.validate(body, query);
    await this.sessions.release(request.businessUser!.id, request.headers['x-driver-session']);
  }
}
