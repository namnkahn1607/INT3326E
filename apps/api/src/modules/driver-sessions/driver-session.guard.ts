import { CanActivate, ExecutionContext, Inject, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { UsersService } from '../users/users.service';
import { DRIVER_SESSION_EXEMPT } from './driver-session.decorator';
import { DriverSessionsService } from './driver-sessions.service';

@Injectable()
export class DriverSessionGuard implements CanActivate {
  constructor(@Inject(Reflector) private readonly reflector: Reflector,
    @Inject(DriverSessionsService) private readonly sessions: DriverSessionsService,
    @Inject(UsersService) private readonly users: UsersService) {}
  async canActivate(context: ExecutionContext) {
    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!this.sessions.enabled || request.user?.role !== UserRole.DRIVER ||
      this.reflector.getAllAndOverride<boolean>(DRIVER_SESSION_EXEMPT, [context.getHandler(), context.getClass()])) return true;
    const driver = await this.users.requireBusinessUser(request.user);
    await this.sessions.renew(driver.id, request.headers['x-driver-session']);
    return true;
  }
}
