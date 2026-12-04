import { Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import type { Coordinates } from '../shipments/dto/create-shipment.dto';

@Injectable()
export class RoadDistanceService {
  get monthlyLimit(): number {
    const raw = process.env.GOOGLE_ROUTES_MONTHLY_LIMIT ?? (this.travelMode === 'TWO_WHEELER' ? '800' : '8000');
    if (!/^\d+$/.test(raw) || !Number.isSafeInteger(Number(raw)) || Number(raw) > 1000000) throw new ApiProblem(503, 'ROUTING_NOT_CONFIGURED', 'Invalid routing quota');
    return Number(raw);
  }
  get travelMode(): 'DRIVE' | 'TWO_WHEELER' {
    const mode = process.env.GOOGLE_ROUTES_TRAVEL_MODE ?? 'DRIVE';
    if (mode !== 'DRIVE' && mode !== 'TWO_WHEELER') throw new ApiProblem(503, 'ROUTING_NOT_CONFIGURED', 'Invalid routing travel mode');
    return mode;
  }
  get source(): 'GOOGLE_ROUTES_DRIVE' | 'GOOGLE_ROUTES_TWO_WHEELER' {
    return this.travelMode === 'DRIVE' ? 'GOOGLE_ROUTES_DRIVE' : 'GOOGLE_ROUTES_TWO_WHEELER';
  }
  async distance(pickup: Coordinates, dropoff: Coordinates): Promise<number> {
    const key = process.env.GOOGLE_MAPS_SERVER_API_KEY?.trim();
    if (!key) throw new ApiProblem(503, 'ROUTING_NOT_CONFIGURED', 'Google Routes server key must be configured');
    const travelMode = this.travelMode;
    try {
      const response = await fetch('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST', signal: AbortSignal.timeout(7000), redirect: 'error', credentials: 'omit',
        headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': 'routes.distanceMeters' },
        body: JSON.stringify({ origin: { location: { latLng: { latitude: pickup.lat, longitude: pickup.lng } } },
          destination: { location: { latLng: { latitude: dropoff.lat, longitude: dropoff.lng } } },
          travelMode, computeAlternativeRoutes: false, languageCode: 'vi', units: 'METRIC' }),
      });
      if (!response.ok || !response.body) throw new Error();
      const reader = response.body.getReader(), chunks: Uint8Array[] = []; let size = 0;
      try {
        for (;;) {
          const { done, value } = await reader.read(); if (done) break;
          size += value.byteLength; if (size > 65536) throw new Error(); chunks.push(value);
        }
      } finally { await reader.cancel().catch(() => {}); reader.releaseLock(); }
      const value = JSON.parse(Buffer.concat(chunks).toString('utf8')) as { routes?: { distanceMeters?: number }[] };
      const distance = value.routes?.[0]?.distanceMeters;
      if (typeof distance !== 'number' || !Number.isFinite(distance) || distance < 0 || distance > 50_000_000) throw new Error();
      return distance;
    } catch { throw new ApiProblem(503, 'ROUTE_UNAVAILABLE', 'Cannot calculate a road route; please retry or select another point'); }
  }
}
