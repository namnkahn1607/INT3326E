import { Body, Controller, Get, Header, HttpCode, Inject, Param, Patch, Post, Put, Query, Req, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ApiProblem } from '../../common/api-problem';
import { MAX_AVATAR_BYTES, normalizeAvatar, type AvatarUpload } from '../../common/avatar';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import type { AuthenticatedRequest } from '../auth/interfaces/authenticated-request.interface';
import { BusinessUserGuard } from '../users/business-user.guard';
import { AvatarReviewService } from './avatar-review.service';
import { DriverAccessService } from './driver-access.service';
import { DriverReportsService } from './driver-reports.service';
import { ShipmentEvidenceService } from './shipment-evidence.service';
import { driverTrustEnabled } from './driver-trust.rules';
import { trustBody } from './driver-trust.store';
import { MAX_PROOF_UPLOAD_BYTES, normalizeProofImage } from './proof-image';

function queryFields(query: Record<string,unknown>, allowed: string[]=[]) {
  if (Object.entries(query).some(([key,value])=>!allowed.includes(key)||typeof value!=='string')) throw new ApiProblem(400,'VALIDATION_ERROR','Tham số truy vấn không hợp lệ');
  return query as Record<string,string>;
}
const stream=(data: Buffer)=>new StreamableFile(data,{type:'image/webp'});

@Controller('driver-trust')
@Roles(UserRole.CUSTOMER,UserRole.DRIVER,UserRole.ADMIN)
@UseGuards(BusinessUserGuard)
export class DriverTrustController {
  constructor(@Inject(AvatarReviewService) private readonly avatars: AvatarReviewService) {}
  @Get('config') @Header('Cache-Control','no-store')
  config(@Query() query: Record<string,unknown>) { queryFields(query); return {enabled:driverTrustEnabled()}; }
  @Get('avatars/:id/content') @Header('Cache-Control','private, no-store') @Header('X-Content-Type-Options','nosniff')
  async avatar(@Req() request: AuthenticatedRequest,@Param('id') id: string,@Query() query: Record<string,unknown>) {
    queryFields(query); return stream(await this.avatars.image(request.businessUser!,id));
  }
}
@Controller('drivers/me')
@Roles(UserRole.DRIVER)
@UseGuards(BusinessUserGuard)
export class DriverAvatarReviewController {
  constructor(@Inject(AvatarReviewService) private readonly avatars: AvatarReviewService) {}
  @Get('avatar-review') @Header('Cache-Control','no-store')
  state(@Req() request: AuthenticatedRequest,@Query() query: Record<string,unknown>) { queryFields(query); return this.avatars.state(request.businessUser!.id); }
  @Post('avatar-submissions') @Header('Cache-Control','no-store')
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:MAX_AVATAR_BYTES+1,files:1,fields:0}}))
  async submit(@Req() request: AuthenticatedRequest,@Query() query: Record<string,unknown>,@UploadedFile() file?: AvatarUpload) {
    queryFields(query); return this.avatars.submit(request.businessUser!.id,await normalizeAvatar(file));
  }
}
@Controller('shipments/:shipmentId')
@Roles(UserRole.CUSTOMER,UserRole.DRIVER,UserRole.ADMIN)
@UseGuards(BusinessUserGuard)
export class ShipmentEvidenceController {
  constructor(@Inject(ShipmentEvidenceService) private readonly evidence: ShipmentEvidenceService,
    @Inject(DriverReportsService) private readonly reports: DriverReportsService) {}
  @Get('evidence') @Header('Cache-Control','no-store')
  summary(@Req() request: AuthenticatedRequest,@Param('shipmentId') id: string,@Query() query: Record<string,unknown>) {
    const parsed=queryFields(query,['cursor']); return this.evidence.summary(request.businessUser!,id,parsed.cursor);
  }
  @Get('evidence/:id/content') @Header('Cache-Control','private, no-store') @Header('X-Content-Type-Options','nosniff')
  async image(@Req() request: AuthenticatedRequest,@Param('shipmentId') shipmentId: string,@Param('id') id: string,@Query() query: Record<string,unknown>) {
    queryFields(query); return stream(await this.evidence.image(request.businessUser!,shipmentId,id));
  }
  @Put('evidence/:kind') @Roles(UserRole.DRIVER) @Header('Cache-Control','no-store')
  @UseInterceptors(FileInterceptor('file',{limits:{fileSize:MAX_PROOF_UPLOAD_BYTES+1,files:1,fields:0}}))
  async upload(@Req() request: AuthenticatedRequest,@Param('shipmentId') shipmentId: string,@Param('kind') kind: string,@Query() query: Record<string,unknown>,@UploadedFile() file?: AvatarUpload) {
    queryFields(query); return this.evidence.upload(request.businessUser!,shipmentId,kind,await normalizeProofImage(file));
  }
  @Post('handover-receipt') @Roles(UserRole.DRIVER) @HttpCode(200) @Header('Cache-Control','no-store')
  receipt(@Req() request: AuthenticatedRequest,@Param('shipmentId') id: string,@Query() query: Record<string,unknown>,@Body() body: unknown) {
    queryFields(query); trustBody(body??{},[]); return this.evidence.receipt(request.businessUser!,id);
  }
  @Post('driver-reports') @Roles(UserRole.CUSTOMER) @Header('Cache-Control','no-store')
  report(@Req() request: AuthenticatedRequest,@Param('shipmentId') id: string,@Query() query: Record<string,unknown>,@Body() body: unknown) {
    queryFields(query); return this.reports.create(request.businessUser!,id,body);
  }
}
@Controller('admin/driver-trust')
@Roles(UserRole.ADMIN)
@UseGuards(BusinessUserGuard)
export class AdminDriverTrustController {
  constructor(@Inject(AvatarReviewService) private readonly avatars: AvatarReviewService,
    @Inject(DriverReportsService) private readonly reports: DriverReportsService,
    @Inject(DriverAccessService) private readonly access: DriverAccessService) {}
  @Get('avatar-submissions') @Header('Cache-Control','no-store')
  photos(@Query() query: Record<string,unknown>) { const parsed=queryFields(query,['status','cursor']); return this.avatars.list(parsed.status??'PENDING',parsed.cursor); }
  @Post('avatar-submissions/:id/review') @HttpCode(200) @Header('Cache-Control','no-store')
  review(@Req() request: AuthenticatedRequest,@Param('id') id: string,@Query() query: Record<string,unknown>,@Body() body: unknown) {
    queryFields(query); return this.avatars.review(request.businessUser!.id,id,body);
  }
  @Get('reports') @Header('Cache-Control','no-store')
  cases(@Query() query: Record<string,unknown>) { const parsed=queryFields(query,['state','cursor']); return this.reports.list(parsed.state??'OPEN',parsed.cursor); }
  @Get('reports/:id') @Header('Cache-Control','no-store')
  caseDetail(@Param('id') id: string,@Query() query: Record<string,unknown>) { queryFields(query); return this.reports.detail(id); }
  @Patch('reports/:id') @Header('Cache-Control','no-store')
  updateCase(@Req() request: AuthenticatedRequest,@Param('id') id: string,@Query() query: Record<string,unknown>,@Body() body: unknown) {
    queryFields(query); return this.reports.update(request.businessUser!.id,id,body);
  }
  @Get('drivers/:id') @Header('Cache-Control','no-store')
  driver(@Param('id') id: string,@Query() query: Record<string,unknown>) { queryFields(query); return this.access.details(id); }
  @Get('drivers/:id/avatar-review') @Header('Cache-Control','no-store')
  driverAvatar(@Param('id') id: string,@Query() query: Record<string,unknown>) { queryFields(query); return this.avatars.state(id); }
  @Get('eligible-drivers') @Header('Cache-Control','no-store')
  eligible(@Query() query: Record<string,unknown>) { const parsed=queryFields(query,['cursor']); return this.access.eligible(parsed.cursor); }
  @Patch('drivers/:id/access') @Header('Cache-Control','no-store')
  restrict(@Req() request: AuthenticatedRequest,@Param('id') id: string,@Query() query: Record<string,unknown>,@Body() body: unknown) {
    queryFields(query); return this.access.set(request.businessUser!.id,id,body);
  }
  @Post('drivers/:id/access-sync') @HttpCode(200) @Header('Cache-Control','no-store')
  retry(@Param('id') id: string,@Query() query: Record<string,unknown>,@Body() body: unknown) { queryFields(query); trustBody(body??{},[]); return this.access.retrySync(id); }
  @Post('drivers/:id/handovers') @HttpCode(200) @Header('Cache-Control','no-store')
  transfer(@Req() request: AuthenticatedRequest,@Param('id') id: string,@Query() query: Record<string,unknown>,@Body() body: unknown) {
    queryFields(query); return this.access.transfer(request.businessUser!.id,id,body);
  }
}
