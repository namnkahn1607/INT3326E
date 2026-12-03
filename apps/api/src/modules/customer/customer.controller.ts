import { Body, Controller, Get, Header, Inject, Patch, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { noCustomerQuery, overviewLimit, profileUpdate } from './customer.dto';
import { CustomerService } from './customer.service';

@Controller('customer')
@Roles(UserRole.CUSTOMER)
@UseGuards(BusinessUserGuard)
export class CustomerController {
  constructor(@Inject(CustomerService) private readonly customer: CustomerService) {}
  @Get('profile')
  @Header('Cache-Control', 'no-store')
  profile(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noCustomerQuery(query); return this.customer.profile(request.businessUser!.id);
  }
  @Patch('profile')
  @Header('Cache-Control', 'no-store')
  updateProfile(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>, @Body() body: unknown) {
    noCustomerQuery(query); return this.customer.updateProfile(request.businessUser!.id, profileUpdate(body));
  }
  @Get('overview')
  @Header('Cache-Control', 'no-store')
  overview(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.customer.overview(request.businessUser!.id, overviewLimit(query));
  }
}
