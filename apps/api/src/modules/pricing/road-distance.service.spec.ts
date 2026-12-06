import { afterEach, expect, it, vi } from 'vitest';
import { RoadDistanceService } from './road-distance.service';
const pickup = { lat: 21, lng: 105 }, dropoff = { lat: 21.01, lng: 105.01 };
const valid = () => ({ code: 'OK', paths: [{ distance: 4321, time: 120000,
  points: { type: 'LineString', coordinates: [[105, 21], [105.01, 21.01]] } }] });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });
it('does not send coordinates anywhere without a configured server key', async () => {
  vi.stubEnv('VIETMAP_API_KEY', undefined); const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  await expect(new RoadDistanceService().distance(pickup, dropoff)).rejects.toMatchObject({ status: 503 });
  expect(fetcher).not.toHaveBeenCalled();
});
it('requests the motorcycle road route with ordered waypoints and server-only credentials', async () => {
  vi.stubEnv('VIETMAP_API_KEY', 'server-fixture-key');
  const fetcher = vi.fn().mockResolvedValue(Response.json(valid())); vi.stubGlobal('fetch', fetcher);
  expect(await new RoadDistanceService().route(pickup, dropoff)).toEqual({ distanceMeters: 4321, durationSeconds: 120, points: [pickup, dropoff] });
  const [url, options] = fetcher.mock.calls[0];
  expect(url.origin + url.pathname).toBe('https://maps.vietmap.vn/api/route/v4');
  expect(url.searchParams.getAll('point')).toEqual(['21,105', '21.01,105.01']);
  expect(url.searchParams.get('vehicle')).toBe('motorcycle');
  expect(url.searchParams.get('points_encoded')).toBe('false');
  expect(url.searchParams.get('apikey')).toBe('server-fixture-key');
  expect(options.credentials).toBe('omit'); expect(options.redirect).toBe('error');
  expect(options.headers).toEqual({ Accept: 'application/json' });
});
it('keeps pricing based on provider road distance even when geometry is not needed', async () => {
  vi.stubEnv('VIETMAP_API_KEY', 'fixture'); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(valid())));
  expect(await new RoadDistanceService().distance(pickup, dropoff)).toBe(4321);
});
it('sets a conservative quota and supports disabling paid requests with zero', () => {
  vi.stubEnv('VIETMAP_ROUTES_MONTHLY_LIMIT', undefined);
  const service = new RoadDistanceService(); expect(service.monthlyLimit).toBe(1000); expect(service.source).toBe('VIETMAP_MOTORCYCLE');
  vi.stubEnv('VIETMAP_ROUTES_MONTHLY_LIMIT', '0'); expect(service.monthlyLimit).toBe(0);
  for (const raw of ['-1', '1.5', '1000001', 'invalid']) { vi.stubEnv('VIETMAP_ROUTES_MONTHLY_LIMIT', raw); expect(() => service.monthlyLimit).toThrow(); }
});
it.each([{ code: 'OK', paths: [] }, { code: 'OK', paths: [{ distance: -1 }] },
  { code: 'OK', paths: [{ distance: 50000001 }] }, { code: 'ERROR', paths: [{ distance: 10 }] }])('does not invent a price for an invalid route', async body => {
  vi.stubEnv('VIETMAP_API_KEY', 'fixture'); vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));
  await expect(new RoadDistanceService().distance(pickup, dropoff)).rejects.toMatchObject({ status: 503 });
});
it('rejects malformed or missing geometry for driver directions', async () => {
  vi.stubEnv('VIETMAP_API_KEY', 'fixture');
  for (const points of [null, { type: 'LineString', coordinates: [[105, 91], [105, 21]] }, { type: 'Point', coordinates: [105, 21] }]) {
    const body = valid(); Object.assign(body.paths[0], { points });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(body)));
    await expect(new RoadDistanceService().route(pickup, dropoff)).rejects.toMatchObject({ status: 503 });
  }
});
it('limits payload size and sanitizes upstream errors containing credentials', async () => {
  vi.stubEnv('VIETMAP_API_KEY', 'private-key'); const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher);
  for (const response of [new Response('x'.repeat(1048577)), new Response('private-key', { status: 403 }), Response.json({})]) {
    fetcher.mockResolvedValue(response);
    try { await new RoadDistanceService().route(pickup, dropoff); expect.fail(); }
    catch (error) { expect(error).toMatchObject({ status: 503 }); expect(JSON.stringify(error)).not.toContain('private-key'); }
  }
});
