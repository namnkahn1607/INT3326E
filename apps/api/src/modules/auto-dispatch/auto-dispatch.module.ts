import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AutoDispatchController, DriverDispatchAvailabilityController, ManualDispatchOfferController } from './auto-dispatch.controller';
import { AutoDispatchRepository } from './auto-dispatch.repository';
import { AutoDispatchService, autoDispatchRuntimeProvider } from './auto-dispatch.service';

@Module({ imports: [UsersModule], controllers: [AutoDispatchController, DriverDispatchAvailabilityController, ManualDispatchOfferController],
  providers: [AutoDispatchRepository, AutoDispatchService, autoDispatchRuntimeProvider], exports: [AutoDispatchService] })
export class AutoDispatchModule {}
