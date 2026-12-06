import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';

import { AuthController } from './auth.controller';
import { UsersModule } from '../users/users.module';
import { CustomerRegistrationService } from './customer-registration.service';
import { DriverSessionsController } from '../driver-sessions/driver-sessions.controller';
import { DriverSessionGuard } from '../driver-sessions/driver-session.guard';
import { DriverSessionsService, driverSessionEnabledProvider } from '../driver-sessions/driver-sessions.service';

import { FirebaseAuthGuard } from './guards/firebase-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { TOKEN_VERIFIER } from './interfaces/token-verifier.interface';
import { firebaseAuthProvider } from './providers/firebase-auth.provider';
import { FirebaseTokenVerifierService } from './services/firebase-token-verifier.service';

@Module({
  imports: [UsersModule],
  controllers: [AuthController, DriverSessionsController],
  providers: [
    CustomerRegistrationService,
    driverSessionEnabledProvider,
    DriverSessionsService,
    DriverSessionGuard,
    firebaseAuthProvider,
    FirebaseTokenVerifierService,
    {
      provide: TOKEN_VERIFIER,
      useExisting: FirebaseTokenVerifierService,
    },
    FirebaseAuthGuard,
    RolesGuard,
    { provide: APP_GUARD, useExisting: FirebaseAuthGuard },
    { provide: APP_GUARD, useExisting: RolesGuard },
    { provide: APP_GUARD, useExisting: DriverSessionGuard },
  ],
  exports: [
    TOKEN_VERIFIER,
    FirebaseAuthGuard,
    RolesGuard,
  ],
})
export class AuthModule {}
