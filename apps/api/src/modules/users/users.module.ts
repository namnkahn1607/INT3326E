import { Module } from '@nestjs/common';
import { BusinessUserGuard } from './business-user.guard';
import { DriverAvatarController } from './driver-avatar.controller';
import { DriverProfileController } from './driver-profile.controller';
import { USER_DATABASE, userDatabaseProvider } from './user-database.provider';
import { UsersRepository } from './users.repository';
import { UsersService } from './users.service';

@Module({
  controllers: [DriverAvatarController, DriverProfileController],
  providers: [userDatabaseProvider, UsersRepository, UsersService, BusinessUserGuard],
  exports: [UsersService, BusinessUserGuard, USER_DATABASE],
})
export class UsersModule {}
