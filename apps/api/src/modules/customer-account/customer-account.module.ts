import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { CustomerAccountController } from './customer-account.controller';
import { CustomerAccountRepository } from './customer-account.repository';
import { CustomerNotificationReceiptsController } from './customer-notification-receipts.controller';

@Module({
  imports: [UsersModule],
  controllers: [CustomerAccountController, CustomerNotificationReceiptsController],
  providers: [CustomerAccountRepository],
})
export class CustomerAccountModule {}
