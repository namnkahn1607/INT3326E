import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { invalidField } from '../shipments/dto/create-shipment.dto';
import { parseShipmentId } from '../shipments/dto/shipment-list-query';
import { reverseInput } from '../geocoding/dto/geocoding.dto';
import { PricingService } from './pricing.service';

@Controller('shipments')
@UseGuards(BusinessUserGuard)
export class PricingController {
  constructor(@Inject(PricingService) private readonly pricing: PricingService) {}
  @Post('quotes')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.CUSTOMER)
  quote(@Req() request: AuthenticatedRequest, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    if (Object.keys(query).length) invalidField('query', 'Query fields are not supported');
    return this.pricing.quote(request.businessUser!, body);
  }
  @Post(':id/directions')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.DRIVER)
  directions(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Body() body: unknown, @Query() query: Record<string, unknown>) {
    if (Object.keys(query).length) invalidField('query', 'Query fields are not supported');
    return this.pricing.directions(request.businessUser!, parseShipmentId(id), reverseInput(body));
  }
  @Get(':id/pricing')
  @Header('Cache-Control', 'no-store')
  @Roles(UserRole.CUSTOMER, UserRole.ADMIN, UserRole.DRIVER)
  price(@Req() request: AuthenticatedRequest, @Param('id') id: string, @Query() query: Record<string, unknown>) {
    if (Object.keys(query).length) invalidField('query', 'Query fields are not supported');
    return this.pricing.shipmentPrice(request.businessUser!, parseShipmentId(id));
  }
}
