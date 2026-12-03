import { Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { CustomerController } from './customer.controller';
import { CustomerService } from './customer.service';

@Module({ imports: [UsersModule], controllers: [CustomerController], providers: [CustomerService] })
export class CustomerModule {}
