import { Body, Controller, Get, Header, Inject, Put, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { noQuery, parseNotificationReadReceipts } from './customer-account.dto';
import { CustomerAccountRepository } from './customer-account.repository';

@Controller('notifications')
@Roles(UserRole.CUSTOMER)
@UseGuards(BusinessUserGuard)
export class CustomerNotificationReceiptsController {
  constructor(@Inject(CustomerAccountRepository) private readonly account: CustomerAccountRepository) {}

  @Get('unread-count')
  @Header('Cache-Control', 'no-store')
  count(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.account.unreadCount(request.businessUser!.id);
  }

  @Put('read-receipts')
  @Header('Cache-Control', 'no-store')
  markRead(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.account.markRead(request.businessUser!.id, parseNotificationReadReceipts(body));
  }
}
