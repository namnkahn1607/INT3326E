import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { AutoDispatchController, DriverDispatchAvailabilityController } from './auto-dispatch.controller';
import { AutoDispatchRepository } from './auto-dispatch.repository';
import { AutoDispatchService, autoDispatchRuntimeProvider } from './auto-dispatch.service';

@Module({ imports: [UsersModule], controllers: [AutoDispatchController, DriverDispatchAvailabilityController],
  providers: [AutoDispatchRepository, AutoDispatchService, autoDispatchRuntimeProvider], exports: [AutoDispatchService] })
export class AutoDispatchModule {}
