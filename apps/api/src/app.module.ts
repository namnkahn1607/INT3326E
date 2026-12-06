import { Module } from '@nestjs/common';
import { APP_FILTER } from '@nestjs/core';
import { ApiExceptionFilter } from './common/api-exception.filter';

import { HealthController } from './health/health.controller';
import { AdminModule } from './modules/admin/admin.module';
import { AuthModule } from './modules/auth/auth.module';
import { GeocodingModule } from './modules/geocoding/geocoding.module';
import { ShipmentsModule } from './modules/shipments/shipments.module';
import { AssignmentsModule } from './modules/assignments/assignments.module';
import { LocationModule } from './modules/location/location.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { CustomerModule } from './modules/customer/customer.module';
import { CustomerAccountModule } from './modules/customer-account/customer-account.module';
import { DriverTrustModule } from './modules/driver-trust/driver-trust.module';

@Module({
  imports: [AuthModule, AdminModule, ShipmentsModule, AssignmentsModule, GeocodingModule, LocationModule, NotificationsModule, CustomerModule, CustomerAccountModule, DriverTrustModule],
  controllers: [HealthController],
  providers: [{ provide: APP_FILTER, useClass: ApiExceptionFilter }],
})
export class AppModule {}
