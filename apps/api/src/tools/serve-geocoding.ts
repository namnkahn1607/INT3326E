import 'reflect-metadata';
import { loadEnvFile } from 'node:process';
import { Module } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, NestFactory } from '@nestjs/core';
import { ApiExceptionFilter } from '../common/api-exception.filter';
import { configureApp } from '../config/app.config';
import { HealthController } from '../health/health.controller';
import { FirebaseAuthGuard } from '../modules/auth/guards/firebase-auth.guard';
import { RolesGuard } from '../modules/auth/guards/roles.guard';
import { TOKEN_VERIFIER } from '../modules/auth/interfaces/token-verifier.interface';
import { GeocodingModule } from '../modules/geocoding/geocoding.module';
import { LocalGeocodingTokenVerifier } from './local-geocoding-auth';

// Dev only: no business endpoints or database; Cloud still validates revocation and roles.
@Module({
  imports: [GeocodingModule],
  controllers: [HealthController],
  providers: [
    { provide: TOKEN_VERIFIER, useFactory: () => new LocalGeocodingTokenVerifier() },
    { provide: APP_GUARD, useClass: FirebaseAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: ApiExceptionFilter },
  ],
})
export class LocalGeocodingModule {}

async function bootstrap(): Promise<void> {
  try { loadEnvFile(); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error; }
  if (process.env.NODE_ENV === 'production') throw new Error('Local geocoding is for development only');
  if (!process.env.VIETMAP_API_KEY?.trim()) throw new Error('VIETMAP_API_KEY is required');
  const app = await NestFactory.create(LocalGeocodingModule);
  configureApp(app);
  app.enableShutdownHooks();
  await app.listen(3001, '127.0.0.1');
}

if (require.main === module) {
  void bootstrap().catch(() => {
    console.error('Local geocoding startup failed. Check VIETMAP_API_KEY and port 3001.');
    process.exitCode = 1;
  });
}
