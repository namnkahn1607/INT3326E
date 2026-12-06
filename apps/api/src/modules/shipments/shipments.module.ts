import { Module } from '@nestjs/common';

import { parseEtaSpeedKmh } from '../../config/env.validation';
import { ShipmentsController } from './shipments.controller';
import { ShipmentsService, shipmentIdempotencyTtlProvider } from './shipments.service';
import { ShipmentsRepository } from './shipments.repository';
import { ETA_SPEED_KMH, ShipmentsReadRepository } from './shipments-read.repository';
import { UsersModule } from '../users/users.module';
import { AutoDispatchModule } from '../auto-dispatch/auto-dispatch.module';
import { PricingController } from '../pricing/pricing.controller';
import { PricingService, pricingRequiredProvider, priceTariffProvider } from '../pricing/pricing.service';
import { RoadDistanceService } from '../pricing/road-distance.service';

export const etaSpeedKmhProvider = {
  provide: ETA_SPEED_KMH,
  useFactory: (): number => parseEtaSpeedKmh(process.env.ETA_SPEED_KMH),
};

@Module({
  imports: [UsersModule, AutoDispatchModule],
  controllers: [PricingController, ShipmentsController],
  providers: [ShipmentsService, ShipmentsRepository, ShipmentsReadRepository, shipmentIdempotencyTtlProvider, etaSpeedKmhProvider,
    PricingService, RoadDistanceService, pricingRequiredProvider, priceTariffProvider],
})
export class ShipmentsModule {}
