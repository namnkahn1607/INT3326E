import { Body, Controller, Get, Header, HttpCode, Inject, Param, Patch, Post, Query, Req, UseGuards } from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { invalidField } from '../shipments/dto/create-shipment.dto';
import { parseShipmentId } from '../shipments/dto/shipment-list-query';
import { AutoDispatchRepository } from './auto-dispatch.repository';
import { AutoDispatchService } from './auto-dispatch.service';
import type { DispatchMode } from './dispatch-algorithm';
import { ServiceUnavailableException } from '@nestjs/common';

function noQuery(query: Record<string, unknown>) { if (Object.keys(query).length) invalidField('query', 'Query fields are not supported'); }
function flag(body: unknown, key: string): boolean {
  if (!body || typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length !== 1 ||
      !Object.hasOwn(body, key) || typeof (body as Record<string, unknown>)[key] !== 'boolean') invalidField('body', `Only boolean ${key} is accepted`);
  return (body as Record<string, boolean>)[key];
}
@Controller('admin/auto-dispatch')
@Roles(UserRole.ADMIN)
@UseGuards(BusinessUserGuard)
export class AutoDispatchController {
  constructor(@Inject(AutoDispatchService) private readonly service: AutoDispatchService,
    @Inject(AutoDispatchRepository) private readonly repository: AutoDispatchRepository) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  policy(@Query() query: Record<string, unknown>) { noQuery(query); return this.service.policy(); }
  @Patch()
  @Header('Cache-Control', 'no-store')
  setPolicy(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>, @Body() body: unknown) {
    noQuery(query); return this.service.setPolicy(request.businessUser!.id, flag(body, 'enabled'));
  }
  @Post('runs')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  run(@Query() query: Record<string, unknown>, @Body() body: unknown) {
    noQuery(query); if (body && (typeof body !== 'object' || Array.isArray(body) || Object.keys(body).length)) invalidField('body', 'Body must be empty');
    return this.service.run();
  }
  @Get('shipments/:id/candidates')
  @Header('Cache-Control', 'no-store')
  preview(@Param('id') id: string, @Query() query: Record<string, unknown>) { noQuery(query); return this.repository.preview(parseShipmentId(id)); }
  @Get('offers')
  @Header('Cache-Control', 'no-store')
  offers(@Query() query: Record<string, unknown>) { noQuery(query); return this.repository.offers(); }
}
@Controller('driver/dispatch-availability')
@Roles(UserRole.DRIVER)
@UseGuards(BusinessUserGuard)
export class DriverDispatchAvailabilityController {
  constructor(@Inject(AutoDispatchRepository) private readonly repository: AutoDispatchRepository,
    @Inject(AutoDispatchService) private readonly service: AutoDispatchService) {}
  @Get()
  @Header('Cache-Control', 'no-store')
  read(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) { noQuery(query); return this.repository.availability(request.businessUser!.id); }
  @Patch()
  @Header('Cache-Control', 'no-store')
  write(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>, @Body() body: unknown) {
    noQuery(query);
    const value = body as Record<string, unknown> | null;
    if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== 2 ||
      !['AUTO','CONFIRM','PAUSED'].includes(value.mode as string) || typeof value.sharingLocation !== 'boolean')
      invalidField('body', 'Only mode and sharingLocation are accepted');
    return this.repository.availability(request.businessUser!.id, { mode: value.mode as DispatchMode, sharingLocation: value.sharingLocation as boolean });
  }
  @Get('offers')
  @Header('Cache-Control', 'no-store')
  offers(@Req() request: AuthenticatedRequest, @Query() query: Record<string, unknown>) { noQuery(query); return this.repository.offers(request.businessUser!.id); }
  @Post('offers/:offerId/response')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  respond(@Req() request: AuthenticatedRequest, @Param('offerId') id: string, @Query() query: Record<string, unknown>, @Body() body: unknown) {
    noQuery(query);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) invalidField('offerId', 'Invalid offer ID');
    const accept = flag(body, 'accept');
    if (accept && !this.service.runtimeEnabled) throw new ServiceUnavailableException();
    return this.repository.respond(request.businessUser!.id, id, accept);
  }
}
