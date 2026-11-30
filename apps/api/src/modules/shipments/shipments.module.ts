import { Module } from '@nestjs/common';

import { parseEtaSpeedKmh } from '../../config/env.validation';
import { ShipmentsController } from './shipments.controller';
import { ShipmentsService, shipmentIdempotencyTtlProvider } from './shipments.service';
import { ShipmentsRepository } from './shipments.repository';
import { ETA_SPEED_KMH, ShipmentsReadRepository } from './shipments-read.repository';
import { UsersModule } from '../users/users.module';

export const etaSpeedKmhProvider = {
  provide: ETA_SPEED_KMH,
  useFactory: (): number => parseEtaSpeedKmh(process.env.ETA_SPEED_KMH),
};

@Module({
  imports: [UsersModule],
  controllers: [ShipmentsController],
  providers: [ShipmentsService, ShipmentsRepository, ShipmentsReadRepository, shipmentIdempotencyTtlProvider, etaSpeedKmhProvider],
})
export class ShipmentsModule {}
