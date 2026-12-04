import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AuthModule } from '../auth/auth.module';
import { firebaseAuthProvider } from '../auth/providers/firebase-auth.provider';
import { UsersModule } from '../users/users.module';
import { AvatarReviewService } from './avatar-review.service';
import { DriverAccessService } from './driver-access.service';
import { DriverReportsService } from './driver-reports.service';
import { DriverTrustGuard } from './driver-trust.guard';
import { AdminDriverTrustController, DriverAvatarReviewController, DriverTrustController, ShipmentEvidenceController } from './driver-trust.controller';
import { DriverTrustStore } from './driver-trust.store';
import { ShipmentEvidenceService } from './shipment-evidence.service';

@Module({
  imports:[AuthModule,UsersModule],
  controllers:[DriverTrustController,DriverAvatarReviewController,ShipmentEvidenceController,AdminDriverTrustController],
  providers:[DriverTrustStore,AvatarReviewService,ShipmentEvidenceService,DriverReportsService,DriverAccessService,firebaseAuthProvider,
    DriverTrustGuard,{provide:APP_GUARD,useExisting:DriverTrustGuard}],
})
export class DriverTrustModule {}
