import { calculateHaversineDistance, type Coordinates } from '@parcelflow/types';

export const DISPATCH_RULES = { radiusMeters: 5000, gpsMaxAgeSeconds: 30, maxActiveShipments: 3, availabilityTtlSeconds: 45, offerTtlSeconds: 30 } as const;
export type DispatchMode = 'AUTO' | 'CONFIRM' | 'PAUSED';
export interface DispatchCandidate {
  id: string; lat: number; lng: number; activeCount: number;
  clientTimestamp: Date | string; receivedAt: Date | string; expiresAt: Date | string;
  lastAssignedAt: Date | string | null;
  mode?: DispatchMode;
}
export function rankDrivers(pickup: Coordinates, drivers: DispatchCandidate[], now: number) {
  return drivers.flatMap(driver => {
    const client = new Date(driver.clientTimestamp).getTime(), received = new Date(driver.receivedAt).getTime();
    if (![driver.lat, driver.lng].every(Number.isFinite) || Math.abs(driver.lat) > 90 || Math.abs(driver.lng) > 180 ||
      !Number.isSafeInteger(driver.activeCount) || driver.activeCount < 0 || driver.activeCount >= DISPATCH_RULES.maxActiveShipments ||
      !Number.isFinite(client) || !Number.isFinite(received) || client > received || received > now ||
      now - client > DISPATCH_RULES.gpsMaxAgeSeconds * 1000 || now - received > DISPATCH_RULES.gpsMaxAgeSeconds * 1000 ||
      !(new Date(driver.expiresAt).getTime() > now)) return [];
    const distanceMeters = calculateHaversineDistance(pickup, driver);
    return distanceMeters <= DISPATCH_RULES.radiusMeters ? [{ ...driver, distanceMeters }] : [];
  }).sort((a, b) => a.distanceMeters - b.distanceMeters || a.activeCount - b.activeCount ||
    (a.lastAssignedAt ? new Date(a.lastAssignedAt).getTime() : 0) - (b.lastAssignedAt ? new Date(b.lastAssignedAt).getTime() : 0) ||
    a.id.localeCompare(b.id));
}
