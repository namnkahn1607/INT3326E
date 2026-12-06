import { Body, Controller, Get, Header, Headers, HttpCode, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { invalidField, normalizeCreateShipment, parseIdempotencyKey } from './dto/create-shipment.dto';
import { ShipmentsService } from './shipments.service';
import { ApiProblem } from '../../common/api-problem';
import { PricingService, quoteIdentifier } from '../pricing/pricing.service';

@Controller('shipments')
@UseGuards(BusinessUserGuard)
export class ShipmentsController {
  constructor(@Inject(ShipmentsService) private readonly shipments: ShipmentsService,
    @Inject(PricingService) private readonly pricing: PricingService) {}

  @Get()
  @Roles(UserRole.CUSTOMER, UserRole.DRIVER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  list(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.shipments.list(request.businessUser!, query);
  }

  @Post('search')
  @Roles(UserRole.DRIVER)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  search(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>, @Body() body: unknown) {
    return this.shipments.search(request.businessUser!, query, body);
  }

  @Get('history-summary')
  @Roles(UserRole.DRIVER)
  @Header('Cache-Control', 'no-store')
  historySummary(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) {
    return this.shipments.historySummary(request.businessUser!, query);
  }

  @Get(':id')
  @Roles(UserRole.CUSTOMER, UserRole.DRIVER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  detail(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Query() query: Record<string, unknown>) {
    return this.shipments.detail(request.businessUser!, id, query);
  }

  @Get(':id/tracking')
  @Roles(UserRole.CUSTOMER, UserRole.DRIVER, UserRole.ADMIN)
  @Header('Cache-Control', 'no-store')
  tracking(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Query() query: Record<string, unknown>) {
    return this.shipments.tracking(request.businessUser!, id, query);
  }

  @Post()
  @Roles(UserRole.CUSTOMER)
  create(@Req() request: AuthenticatedRequest, @Body() body: unknown,
    @Headers('idempotency-key') header: unknown, @Query() query: Record<string, unknown>) {
    if (Object.keys(query).length) invalidField('query', 'Query fields are not supported');
    const key = parseIdempotencyKey(header);
    if (body && typeof body === 'object' && !Array.isArray(body) && Object.keys(body).length === 1 && 'quoteId' in body) {
      return this.shipments.createQuoted(request.businessUser!, quoteIdentifier(body.quoteId), key);
    }
    if (this.pricing.required) throw new ApiProblem(409, 'PRICE_QUOTE_REQUIRED', 'Request and confirm a price quote before creating an order');
    return this.shipments.create(request.businessUser!, normalizeCreateShipment(body), key);
  }

  @Post(':id/pickup')
  @Roles(UserRole.DRIVER)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  pickup(@Req() request: AuthenticatedRequest, @Param('id') id: string,
    @Body() body: unknown, @Query() query: Record<string, unknown>) {
    return this.shipments.pickup(request.businessUser!, id, body, query);
  }

  @Post(':id/deliver')
  @Roles(UserRole.DRIVER)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  deliver(@Req() request: AuthenticatedRequest, @Param('id') id: string,
    @Body() body: unknown, @Query() query: Record<string, unknown>) {
    return this.shipments.deliver(request.businessUser!, id, body, query);
  }

  @Post(':id/fail')
  @Roles(UserRole.DRIVER, UserRole.ADMIN)
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  fail(@Req() request: AuthenticatedRequest, @Param('id') id: string,
    @Body() body: unknown, @Query() query: Record<string, unknown>) {
    return this.shipments.fail(request.businessUser!, id, body, query);
  }
}
