import { afterEach, expect, it, vi } from 'vitest';
import { RoadDistanceService } from './road-distance.service';
const pickup = { lat: 21, lng: 105 }, dropoff = { lat: 21.01, lng: 105.01 };
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it('does not send coordinates anywhere without a configured Google server key', async () => {
  vi.stubEnv('GOOGLE_MAPS_SERVER_API_KEY', undefined); const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  await expect(new RoadDistanceService().distance(pickup, dropoff)).rejects.toMatchObject({ status: 503 });
  expect(fetcher).not.toHaveBeenCalled();
});
it('reads road distance from the configured provider rather than straight-line coordinates', async () => {
  vi.stubEnv('GOOGLE_MAPS_SERVER_API_KEY', 'server-fixture-key');
  const fetcher = vi.fn().mockResolvedValue(Response.json({ routes: [{ distanceMeters: 4321 }] }));
  vi.stubGlobal('fetch', fetcher);
  expect(await new RoadDistanceService().distance(pickup, dropoff)).toBe(4321);
  expect(String(fetcher.mock.calls[0][0])).toBe('https://routes.googleapis.com/directions/v2:computeRoutes');
  const options = fetcher.mock.calls[0][1];
  expect(options.headers['X-Goog-Api-Key']).toBe('server-fixture-key');
  expect(options.headers['X-Goog-FieldMask']).toBe('routes.distanceMeters');
  expect(JSON.parse(options.body)).toEqual({
    origin: { location: { latLng: { latitude: pickup.lat, longitude: pickup.lng } } },
    destination: { location: { latLng: { latitude: dropoff.lat, longitude: dropoff.lng } } },
    travelMode: 'DRIVE', computeAlternativeRoutes: false, languageCode: 'vi', units: 'METRIC',
  });
});
it('sets conservative quotas for each travel mode and rejects invalid configuration', () => {
  vi.stubEnv('GOOGLE_ROUTES_MONTHLY_LIMIT', undefined); vi.stubEnv('GOOGLE_ROUTES_TRAVEL_MODE', 'DRIVE');
  const service = new RoadDistanceService(); expect(service.monthlyLimit).toBe(8000);
  vi.stubEnv('GOOGLE_ROUTES_TRAVEL_MODE', 'TWO_WHEELER');
  expect(service.source).toBe('GOOGLE_ROUTES_TWO_WHEELER'); expect(service.monthlyLimit).toBe(800);
  vi.stubEnv('GOOGLE_ROUTES_MONTHLY_LIMIT', '0'); expect(service.monthlyLimit).toBe(0);
  vi.stubEnv('GOOGLE_ROUTES_MONTHLY_LIMIT', '-1'); expect(() => service.monthlyLimit).toThrow();
});
it.each([{ routes: [] }, { routes: [{ distanceMeters: -1 }] },
  { routes: [{ distanceMeters: 50000001 }] }])('does not invent a price on an unusable route', async body => {
  vi.stubEnv('GOOGLE_MAPS_SERVER_API_KEY', 'server-fixture-key'); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));
  await expect(new RoadDistanceService().distance(pickup, dropoff)).rejects.toMatchObject({ status: 503 });
});
