import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { CustomerAccountController } from './customer-account.controller';
import { CustomerAccountRepository } from './customer-account.repository';
import { CustomerNotificationReceiptsController } from './customer-notification-receipts.controller';
import { CustomerSettingsController } from './customer-settings.controller';

@Module({
  imports: [UsersModule],
  controllers: [CustomerAccountController, CustomerNotificationReceiptsController, CustomerSettingsController],
  providers: [CustomerAccountRepository],
})
export class CustomerAccountModule {}
