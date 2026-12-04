import { Body, Controller, Get, Header, HttpCode, Inject, Post, Query, Req } from '@nestjs/common';
import { CustomerRegistration } from './decorators/customer-registration.decorator';
import { DriverSessionExempt } from '../driver-sessions/driver-session.decorator';
import { Roles } from './decorators/roles.decorator';
import { UserRole } from './enums/user-role.enum';
import { CustomerRegistrationService } from './customer-registration.service';

import { AuthenticatedRequest } from './interfaces/authenticated-request.interface';

@Controller('auth')
export class AuthController {
  constructor(@Inject(CustomerRegistrationService) private readonly registration: CustomerRegistrationService) {}

  @Post('register-customer')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @CustomerRegistration()
  @Roles(UserRole.CUSTOMER)
  register(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    return this.registration.register(request.user!, body, query);
  }

  @Get('me')
  @DriverSessionExempt()
  @Header('Cache-Control', 'no-store')
  me(@Req() request: AuthenticatedRequest) {
    return request.user;
  }
}
