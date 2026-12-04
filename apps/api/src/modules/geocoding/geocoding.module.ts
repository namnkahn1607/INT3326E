import { Module } from '@nestjs/common';
import { GeocodingController } from './geocoding.controller';
import { GeocodingService, VIETMAP_SERVER_KEY } from './geocoding.service';

@Module({
  controllers: [GeocodingController],
  providers: [GeocodingService, { provide: VIETMAP_SERVER_KEY, useFactory: () => process.env.VIETMAP_API_KEY?.trim() ?? '' }],
})
export class GeocodingModule {}
