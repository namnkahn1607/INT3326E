import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { ApiProblem } from '../../common/api-problem';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { USER_DATABASE } from '../users/user-database.provider';
import { RoadDistanceService } from './road-distance.service';
import { PRICE_TARIFF, PRICING_REQUIRED, PricingService } from './pricing.service';
import { DEFAULT_TARIFF } from './pricing-calculator';

const uid = (n: number) => 'usr_' + String(n).padStart(26, '0');
const actors = { customer: 'CUSTOMER', other: 'CUSTOMER', admin: 'ADMIN', driver: 'DRIVER', driver2: 'DRIVER' };
const payload = () => ({ pickupAddress: '144 Xuan Thuy', pickupLocation: { lat: 21, lng: 105 },
  dropoffAddress: '1 Dai Co Viet', dropoffLocation: { lat: 21.01, lng: 105.01 }, recipientName: 'Recipient', recipientPhone: '0901234567',
  packageWeightKg: 3, packageDimensionsCm: { length: 10, width: 10, height: 10 } });
let app: INestApplication, db: PGlite, base: string, failNotifications = false;
const route = vi.fn();
const distance = vi.fn(), tariff = { ...DEFAULT_TARIFF };
async function request(path: string, method = 'GET', body?: unknown, actor: string | null = 'customer', key = randomUUID()) {
  return fetch(base + path, { method, headers: { ...(actor ? { Authorization: 'Bearer ' + actor } : {}),
    'Idempotency-Key': key, ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
}
async function quote() {
  const response = await request('/shipments/quotes', 'POST', payload()); expect(response.status).toBe(200);
  return response.json() as Promise<{ id: string; price: Record<string, unknown>; expiresAt: string }>;
}
beforeAll(async () => {
  db = new PGlite();
  for (const file of ['001-create-shipment.sql', '003-auto-dispatch.sql', '005-manual-dispatch-offers.sql', '009-shipment-pricing.sql']) {
    await db.exec(await readFile(resolve('../../packages/database/sql/' + file), 'utf8'));
  }
  let tail = Promise.resolve();
  async function acquire() { const previous = tail; let release!: () => void; tail = new Promise<void>(done => { release = done; }); await previous; return release; }
  const query = (sql: string, params?: unknown[]) => {
    if (failNotifications && sql.includes('INSERT INTO notifications')) throw new Error('Isolated notification failure');
    return db.query(sql, params);
  };
  const module = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(USER_DATABASE).useValue({ end: async () => {}, query: async (sql: string, params?: unknown[]) => {
      const release = await acquire(); try { return await query(sql, params); } finally { release(); }
    }, connect: async () => { const release = await acquire(); return { query, release }; } })
    .overrideProvider(PRICING_REQUIRED).useValue(true)
    .overrideProvider(PRICE_TARIFF).useValue(tariff)
    .overrideProvider(RoadDistanceService).useValue({ distance, route, source: 'VIETMAP_MOTORCYCLE' })
    .overrideProvider(FIREBASE_AUTH).useValue({ verifyIdToken: async (token: keyof typeof actors) => {
      if (!actors[token]) throw Object.assign(new Error('invalid'), { code: 'auth/id-token-expired' }); return { uid: token, role: actors[token] };
    }, getUser: async (token: keyof typeof actors) => ({ disabled: false, customClaims: { role: actors[token] } }) }).compile();
  app = module.createNestApplication({ logger: false }); configureApp(app); await app.listen(0, '127.0.0.1'); base = await app.getUrl() + '/v1';
}, 30000);
beforeEach(async () => {
  app.get(PricingService)['routeCache'].clear();
  app.get(PricingService)['directionsCache'].clear();
  route.mockReset().mockResolvedValue({ distanceMeters: 2500, durationSeconds: 300, points: [payload().pickupLocation, payload().dropoffLocation] });
  failNotifications = false; distance.mockReset().mockResolvedValue(2500); Object.assign(tariff, DEFAULT_TARIFF);
  await db.exec(`TRUNCATE users CASCADE; UPDATE shipment_routing_budget SET "nextAllowedAt"='1970-01-01T00:00:00Z', period='', requests=0`);
  for (const [i, [actor, role]] of Object.entries(actors).entries()) {
    await db.query('INSERT INTO users (id,"firebaseUid",email,name,role) VALUES ($1,$2,$3,$2,$4)', [uid(i + 1), actor, actor + '@pricing.test', role]);
  }
});
afterAll(async () => { await app?.close(); await db?.close(); });
it('quotes without creating, notifying or assigning; confirmation creates exactly the quoted order and split', async () => {
  const value = await quote();
  expect(value.price).toMatchObject({ totalVnd: 21000, platformFeeVnd: 4200, driverEarningsVnd: 16800 });
  expect((await db.query('SELECT * FROM shipments')).rows).toHaveLength(0);
  expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(0);
  const created = await request('/shipments', 'POST', { quoteId: value.id }); expect(created.status).toBe(201);
  const order = await created.json() as { id: string; status: string };
  expect(order.status).toBe('CREATED');
  expect((await request('/shipments/' + order.id + '/pricing', 'GET', undefined, 'admin')).status).toBe(200);
  const price = await (await request('/shipments/' + order.id + '/pricing')).json();
  expect(price.price).toEqual(value.price); expect(distance).toHaveBeenCalledTimes(1);
});
it('requires a server quote and rejects forged totals, distances and identities', async () => {
  expect((await request('/shipments', 'POST', payload())).status).toBe(409);
  for (const patch of [{ totalVnd: 1 }, { distanceMeters: 1 }, { customerId: uid(2) }, { platformPercent: 0 }]) {
    expect((await request('/shipments/quotes', 'POST', { ...payload(), ...patch })).status).toBe(400);
  }
  expect(distance).not.toHaveBeenCalled();
});
it('restricts quotes to the Customer and confirms only the owning Customer', async () => {
  for (const actor of [null, 'invalid', 'admin', 'driver']) {
    expect((await request('/shipments/quotes', 'POST', payload(), actor)).status).toBe(actor === null || actor === 'invalid' ? 401 : 403);
  }
  const value = await quote();
  expect((await request('/shipments', 'POST', { quoteId: value.id }, 'other')).status).toBe(404);
});
it('reuses an identical live quote without another provider call and limits distinct calls globally', async () => {
  const first = await quote(); const second = await quote(); expect(second.id).toBe(first.id); expect(distance).toHaveBeenCalledTimes(1);
  expect((await request('/shipments/quotes', 'POST', { ...payload(), dropoffLocation: { lat: 21.03, lng: 105 } })).status).toBe(429);
  expect(distance).toHaveBeenCalledTimes(1);
});
it('recalculates weight and contact edits without another Google route call for the same two points', async () => {
  const first = await quote();
  const response = await request('/shipments/quotes', 'POST', { ...payload(), recipientName: 'Updated recipient', packageWeightKg: 4 });
  expect(response.status).toBe(200);
  const next = await response.json();
  expect(next.id).not.toBe(first.id); expect(next.price.totalVnd).toBe(24000);
  expect(distance).toHaveBeenCalledTimes(1);
  expect((await db.query<{ requests: number }>('SELECT requests FROM shipment_routing_budget')).rows[0].requests).toBe(1);
});
it('does not reuse a route after five minutes', async () => {
  await quote();
  for (const entry of app.get(PricingService)['routeCache'].values()) entry.expires = Date.now() - 1;
  await db.exec(`UPDATE shipment_routing_budget SET "nextAllowedAt"='epoch'`);
  expect((await request('/shipments/quotes', 'POST', { ...payload(), packageWeightKg: 4 })).status).toBe(200);
  expect(distance).toHaveBeenCalledTimes(2);
});
it('does not fabricate distance or create a quote/order when routing fails', async () => {
  distance.mockRejectedValueOnce(new ApiProblem(503, 'ROUTE_UNAVAILABLE', 'Isolated route failure'));
  expect((await request('/shipments/quotes', 'POST', payload())).status).toBe(503);
  expect((await db.query('SELECT * FROM shipment_quotes')).rows).toHaveLength(0);
  expect((await db.query('SELECT * FROM shipments')).rows).toHaveLength(0);
});
it('blocks routing at the monthly cap before any provider call', async () => {
  await db.exec(`UPDATE shipment_routing_budget SET period=to_char(clock_timestamp() AT TIME ZONE 'UTC','YYYY-MM'),requests=8000`);
  expect((await request('/shipments/quotes', 'POST', payload())).status).toBe(429);
  expect(distance).not.toHaveBeenCalled();
  expect((await db.query('SELECT * FROM shipment_quotes')).rows).toHaveLength(0);
});
it('rejects expired quotes but replays an already committed confirmation even after quote expiry', async () => {
  const value = await quote(); const key = randomUUID();
  const response = await request('/shipments', 'POST', { quoteId: value.id }, 'customer', key); const order = await response.json();
  await db.exec(`UPDATE shipment_quotes SET "createdAt"=clock_timestamp()-interval '20 minutes',"expiresAt"=clock_timestamp()-interval '10 minutes'`);
  const replay = await request('/shipments', 'POST', { quoteId: value.id }, 'customer', key);
  expect(replay.status).toBe(201); expect(await replay.json()).toEqual(order);
  expect((await db.query('SELECT * FROM shipments')).rows).toHaveLength(1);
  await db.exec(`TRUNCATE shipment_pricing,shipment_quotes`);
  await db.exec(`UPDATE shipment_routing_budget SET "nextAllowedAt"='1970-01-01T00:00:00Z'`);
  const expired = await quote();
  await db.exec(`UPDATE shipment_quotes SET "createdAt"=clock_timestamp()-interval '20 minutes',"expiresAt"=clock_timestamp()-interval '10 minutes'`);
  const rejected = await request('/shipments', 'POST', { quoteId: expired.id });
  expect(rejected.status).toBe(409); expect((await rejected.json()).code).toBe('QUOTE_EXPIRED');
});
it('serializes two confirmation keys to one order and never consumes a quote twice', async () => {
  const value = await quote();
  const responses = await Promise.all([request('/shipments', 'POST', { quoteId: value.id }), request('/shipments', 'POST', { quoteId: value.id })]);
  expect(responses.map(r => r.status).sort((a, b) => a - b)).toEqual([201, 409]);
  expect((await db.query('SELECT * FROM shipments')).rows).toHaveLength(1);
  expect((await db.query('SELECT * FROM shipment_pricing')).rows).toHaveLength(1);
});
it('freezes the tariff and road distance at quote time', async () => {
  const value = await quote(); tariff.baseFareVnd = 999999; tariff.version = 'changed'; distance.mockResolvedValue(100000);
  const order = await (await request('/shipments', 'POST', { quoteId: value.id })).json();
  const saved = await (await request('/shipments/' + order.id + '/pricing')).json();
  expect(saved.price).toEqual(value.price); expect(distance).toHaveBeenCalledTimes(1);
});
it('rolls back quote consumption, price, order and notifications together and allows retry', async () => {
  const value = await quote(), key = randomUUID(); failNotifications = true;
  expect((await request('/shipments', 'POST', { quoteId: value.id }, 'customer', key)).status).toBe(503);
  expect((await db.query('SELECT * FROM shipment_pricing')).rows).toHaveLength(0);
  expect((await db.query<{ shipmentId: string | null }>('SELECT "shipmentId" FROM shipment_quotes')).rows[0].shipmentId).toBeNull();
  failNotifications = false;
  expect((await request('/shipments', 'POST', { quoteId: value.id }, 'customer', key)).status).toBe(201);
});
it('shows price only to owner/Admin/current Driver or the Driver holding a live offer', async () => {
  const value = await quote(), order = await (await request('/shipments', 'POST', { quoteId: value.id })).json();
  expect((await request('/shipments/' + order.id + '/pricing', 'GET', undefined, 'other')).status).toBe(403);
  expect((await request('/shipments/' + order.id + '/pricing', 'GET', undefined, 'driver')).status).toBe(403);
  await db.query(`INSERT INTO auto_dispatch_offers (id,"shipmentId","driverId","actorUserId","distanceMeters","expiresAt")
    VALUES ($1,$2,$3,$4,0,clock_timestamp()+interval '30 seconds')`, [randomUUID(), order.id, uid(4), uid(3)]);
  expect((await request('/shipments/' + order.id + '/pricing', 'GET', undefined, 'driver')).status).toBe(200);
  expect((await request('/shipments/' + order.id + '/pricing', 'GET', undefined, 'driver2')).status).toBe(403);
});

async function assignedShipment() {
  const value = await quote();
  const created = await request('/shipments', 'POST', { quoteId: value.id });
  expect(created.status).toBe(201);
  const shipment = await created.json() as { id: string };
  await db.query(`UPDATE shipments SET status='ASSIGNED',"driverId"=$2 WHERE id=$1`, [shipment.id, uid(4)]);
  await db.exec(`UPDATE shipment_routing_budget SET "nextAllowedAt"='1970-01-01T00:00:00Z'`);
  return shipment.id;
}
it('restricts directions to the assigned driver and validates origin before routing', async () => {
  const id = await assignedShipment();
  for (const actor of [null, 'invalid', 'customer', 'admin', 'driver2']) {
    expect((await request(`/shipments/${id}/directions`, 'POST', { lat: 21, lng: 105 }, actor)).status)
      .toBe(actor === null || actor === 'invalid' ? 401 : 403);
  }
  for (const origin of [{ lat: '21', lng: 105 }, { lat: 91, lng: 105 }, { lat: 21, lng: 105, destination: payload().dropoffLocation }]) {
    expect((await request(`/shipments/${id}/directions`, 'POST', origin, 'driver')).status).toBe(400);
  }
  expect(route).not.toHaveBeenCalled();
});
it('routes to server pickup/dropoff by status, caches repeated opens and rejects completed orders', async () => {
  const id = await assignedShipment(); const origin = { lat: 21.02, lng: 105.02 };
  const open = () => request(`/shipments/${id}/directions`, 'POST', origin, 'driver');
  const response = await open(); expect(response.status).toBe(200);
  expect(response.headers.get('cache-control')).toBe('no-store');
  expect(route).toHaveBeenLastCalledWith(origin, payload().pickupLocation);
  expect((await open()).status).toBe(200); expect(route).toHaveBeenCalledTimes(1);
  await db.query(`UPDATE shipments SET status='PICKED_UP' WHERE id=$1`, [id]);
  await db.exec(`UPDATE shipment_routing_budget SET "nextAllowedAt"='1970-01-01T00:00:00Z'`);
  expect((await open()).status).toBe(200); expect(route).toHaveBeenLastCalledWith(origin, payload().dropoffLocation);
  await db.query(`UPDATE shipments SET status='DELIVERED' WHERE id=$1`, [id]);
  expect((await open()).status).toBe(409); expect(route).toHaveBeenCalledTimes(2);
});
it('does not cache unavailable directions and shares the persisted route budget with pricing', async () => {
  const id = await assignedShipment();
  route.mockRejectedValueOnce(new ApiProblem(503, 'ROUTE_UNAVAILABLE', 'Unavailable'));
  const open = () => request(`/shipments/${id}/directions`, 'POST', { lat: 21.02, lng: 105.02 }, 'driver');
  expect((await open()).status).toBe(503);
  expect((await open()).status).toBe(429);
  await db.exec(`UPDATE shipment_routing_budget SET "nextAllowedAt"='1970-01-01T00:00:00Z'`);
  expect((await open()).status).toBe(200); expect(route).toHaveBeenCalledTimes(2);
});
