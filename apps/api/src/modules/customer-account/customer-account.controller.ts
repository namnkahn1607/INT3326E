import { Body, Controller, Delete, Get, Header, HttpCode, Inject, Patch, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { noQuery, parseCustomerDefaultAddress, parseCustomerProfilePatch } from './customer-account.dto';
import { CustomerAccountRepository } from './customer-account.repository';

@Controller('customers/me')
@Roles(UserRole.CUSTOMER)
@UseGuards(BusinessUserGuard)
export class CustomerAccountController {
  constructor(@Inject(CustomerAccountRepository) private readonly account: CustomerAccountRepository) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  profile(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.account.profile(request.businessUser!.id);
  }

  @Patch()
  @Header('Cache-Control', 'no-store')
  update(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.account.updateProfile(request.businessUser!.id, parseCustomerProfilePatch(body));
  }

  @Get('default-address')
  @Header('Cache-Control', 'no-store')
  address(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.account.defaultAddress(request.businessUser!.id);
  }

  @Put('default-address')
  @Header('Cache-Control', 'no-store')
  saveAddress(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.account.saveDefaultAddress(request.businessUser!.id, parseCustomerDefaultAddress(body));
  }

  @Delete('default-address')
  @HttpCode(204)
  @Header('Cache-Control', 'no-store')
  deleteAddress(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.account.deleteDefaultAddress(request.businessUser!.id);
  }
}
