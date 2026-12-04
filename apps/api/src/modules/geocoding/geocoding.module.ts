import { Module } from '@nestjs/common';
import { GeocodingController } from './geocoding.controller';
import { GeocodingService, GOOGLE_MAPS_SERVER_KEY } from './geocoding.service';

@Module({
  controllers: [GeocodingController],
  providers: [GeocodingService, { provide: GOOGLE_MAPS_SERVER_KEY, useFactory: () => process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim() ?? '' }],
})
export class GeocodingModule {}
