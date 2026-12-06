import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { USER_DATABASE } from '../users/user-database.provider';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { SHIPMENT_STATUSES, type ShipmentStatus } from '../shipments/dto/shipment-response.dto';
import type { CustomerOverview } from './customer.dto';
import { CustomerService } from './customer.service';

const uid = (n: number) => 'usr_' + String(n).padStart(26, '0');
const sid = (n: number) => 'sh_' + String(n).padStart(26, '0');
for (const enumSchema of [false, true]) describe(`Customer upgrade HTTP/SQL (PGlite${enumSchema ? ', distinct status/action enums' : ''}; Firebase fixture)`, () => {
  let db: PGlite, app: INestApplication, base: string;
  let unavailable = false;
  const accounts: Record<string, [number, string]> = { alice: [1, 'CUSTOMER'], bob: [2, 'CUSTOMER'], driver: [3, 'DRIVER'], admin: [4, 'ADMIN'], empty: [5, 'CUSTOMER'], missing: [6, 'CUSTOMER'] };
  const call = (path: string, token = 'alice', body?: unknown) => fetch(base + path, { method: body === undefined ? 'GET' : 'PATCH',
    headers: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': 'application/json' },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  beforeAll(async () => {
    db = new PGlite();
    let sql = await readFile(resolve('../../packages/database/sql/001-create-shipment.sql'), 'utf8');
    if (enumSchema) sql = `CREATE TYPE shipment_status AS ENUM ('CREATED','ASSIGNED','PICKED_UP','DELIVERED','DELIVERY_FAILED');
      CREATE TYPE shipment_action AS ENUM ('CREATED','ASSIGNED','REASSIGNED','PICKED_UP','DELIVERED','DELIVERY_FAILED');\n` + sql
      .replace('status text NOT NULL', 'status shipment_status NOT NULL').replace('action text NOT NULL', 'action shipment_action NOT NULL')
      .replace('"fromStatus" text CHECK', '"fromStatus" shipment_status CHECK').replace('"toStatus" text NOT NULL', '"toStatus" shipment_status NOT NULL');
    await db.exec(sql);
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(USER_DATABASE).useValue({
      query: async (text: string, values: unknown[]) => {
        if (unavailable) throw Object.assign(new Error('private database details'), { code: 'ECONNREFUSED' });
        return db.query(text, values);
      }, end: async () => {},
    }).overrideProvider(FIREBASE_AUTH).useValue({
      verifyIdToken: async (token: string) => {
        if (!accounts[token]) throw Object.assign(new Error('private auth details'), { code: 'auth/invalid-id-token' });
        return { uid: token, email: token + '@customer.test', role: accounts[token][1] };
      }, getUser: async (token: string) => ({ disabled: false, customClaims: { role: accounts[token][1] } }),
    }).compile();
    app = module.createNestApplication({ logger: false }); configureApp(app); await app.listen(0, '127.0.0.1'); base = await app.getUrl() + '/v1';
  }, 30000);
  beforeEach(async () => {
    unavailable = false; await db.exec('TRUNCATE users CASCADE');
    for (const [name, [n, role]] of Object.entries(accounts)) if (name !== 'missing') {
      await db.query('INSERT INTO users (id,"firebaseUid",name,email,phone,role) VALUES ($1,$2,$3,$4,$5,$6)',
        [uid(n), name, name + ' real name', name + '@customer.test', '0900000000', role]);
    }
  });
  afterAll(async () => { await app?.close(); await db?.close(); });
  async function shipment(n: number, status: ShipmentStatus, owner = 1, created = '2026-01-01T00:00:00Z', deadline: string | null = null) {
    const failed = status === 'DELIVERY_FAILED';
    await db.query(`INSERT INTO shipments (id,"trackingCode","senderId","driverId",status,"pickupAddress","pickupLat","pickupLng",
      "deliveryAddress","deliveryLat","deliveryLng","recipientName","recipientPhone","createdAt","updatedAt",
      "failureReason","failedByUserId","failedByRole","expectedDeliveryAt")
      VALUES ($1,$2,$3,$4,$5,'Pickup address',21,105,'Delivery address',21.1,105.1,'Recipient','0900000000',$6,$6,$7,$8,$9,$10)`,
    [sid(n), 'PF20260101' + String(n).padStart(6, '0'), uid(owner), status === 'CREATED' ? null : uid(3), status, created,
      failed ? 'Recipient unavailable' : null, failed ? uid(3) : null, failed ? 'DRIVER' : null, deadline]);
  }
  it('reads the real business profile and only exposes documented fields', async () => {
    const response = await call('/customer/profile'); expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json(); expect(Object.keys(body).sort()).toEqual(['id','name','email','phone','createdAt','updatedAt'].sort());
    expect(body).toMatchObject({ id: uid(1), name: 'alice real name', phone: '0900000000', email: 'alice@customer.test' });
    expect(Number.isFinite(Date.parse(body.createdAt))).toBe(true);
  });
  it('patches only supplied fields, clears phone explicitly, preserves identity and other customers', async () => {
    const old = await (await call('/customer/profile')).json();
    let response = await call('/customer/profile', 'alice', { name: '  Tên khách mới  ' }); expect(response.status).toBe(200);
    let body = await response.json(); expect(body).toMatchObject({ name: 'Tên khách mới', phone: old.phone, email: old.email, id: old.id });
    expect(Date.parse(body.updatedAt)).toBeGreaterThan(Date.parse(old.updatedAt));
    response = await call('/customer/profile', 'alice', { phone: null }); body = await response.json();
    expect(body).toMatchObject({ name: 'Tên khách mới', phone: null });
    const bob = await (await call('/customer/profile', 'bob')).json(); expect(bob.name).toBe('bob real name');
    expect((await db.query('SELECT role,"firebaseUid" FROM users WHERE id=$1', [uid(1)])).rows[0]).toEqual({ role: 'CUSTOMER', firebaseUid: 'alice' });
  });
  it.each([null, [], {}, { email: 'steal@test.test' }, { role: 'ADMIN' }, { id: uid(2) }, { firebaseUid: 'bob' },
    { name: ' ' }, { name: null }, { name: 'x'.repeat(101) }, { phone: '123' }, { phone: 123 }, { phone: '' }])('rejects invalid or privileged profile changes: %j', async body => {
    const response = await call('/customer/profile', 'alice', body); expect(response.status).toBe(400);
    expect((await response.json()).code).toBe('VALIDATION_ERROR');
    expect((await db.query('SELECT name FROM users WHERE id=$1', [uid(1)])).rows[0]).toEqual({ name: 'alice real name' });
  });
  it('stores quotes as literal data with parameterized SQL', async () => {
    const name = "O'Neil; --"; expect((await call('/customer/profile', 'alice', { name })).status).toBe(200);
    expect((await (await call('/customer/profile')).json()).name).toBe(name);
  });
  it('has zero counters and an empty active list for a new customer', async () => {
    const response = await call('/customer/overview', 'empty'); expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ counts: { total: 0, active: 0, completed: 0, overdue: 0, CREATED: 0, ASSIGNED: 0, PICKED_UP: 0, DELIVERED: 0, DELIVERY_FAILED: 0 },
      activeShipments: { data: [], limit: 5, hasMore: false } });
  });
  it('counts all orders while finding older active orders beyond twenty newer terminal orders', async () => {
    await shipment(1, 'PICKED_UP', 1, '2025-01-01T00:00:00Z', '2025-01-02T00:00:00Z');
    await shipment(2, 'ASSIGNED'); await shipment(3, 'CREATED'); await shipment(4, 'DELIVERY_FAILED');
    for (let n = 10; n < 35; n++) await shipment(n, 'DELIVERED');
    await shipment(40, 'PICKED_UP', 2);
    const response = await call('/customer/overview?activeLimit=1'); expect(response.status).toBe(200);
    const body = await response.json() as CustomerOverview;
    expect(body.counts).toEqual({ total: 29, active: 3, completed: 26, overdue: 1, CREATED: 1, ASSIGNED: 1, PICKED_UP: 1, DELIVERED: 25, DELIVERY_FAILED: 1 });
    expect(body.activeShipments).toMatchObject({ limit: 1, hasMore: true });
    expect(body.activeShipments.data.map(s => s.id)).toEqual([sid(1)]);
    expect(body.activeShipments.data[0]).toMatchObject({ customerId: uid(1), isLate: true });
    expect(Object.keys(body.activeShipments.data[0])).not.toContain('priority');
    const bob = await (await call('/customer/overview', 'bob')).json(); expect(bob.counts.total).toBe(1);
  });
  it('prioritizes picked-up orders, then assigned, then created, by deadline and deterministic tie-breaks', async () => {
    await shipment(1, 'CREATED'); await shipment(2, 'ASSIGNED');
    await shipment(3, 'PICKED_UP', 1, undefined, '2025-02-01T00:00:00Z');
    await shipment(4, 'PICKED_UP', 1, undefined, '2025-01-01T00:00:00Z');
    await shipment(5, 'PICKED_UP', 1, undefined, '2025-01-01T00:00:00Z');
    const body = await (await call('/customer/overview')).json();
    expect(body.activeShipments.data.map((s: { id: string }) => s.id)).toEqual([sid(5),sid(4),sid(3),sid(2),sid(1)]);
    expect(body.activeShipments.hasMore).toBe(false);
  });
  it.each(['/customer/profile?customerId=bob','/customer/profile?role=ADMIN','/customer/overview?customerId=bob',
    '/customer/overview?activeLimit=0','/customer/overview?activeLimit=21','/customer/overview?activeLimit=1.5',
    '/customer/overview?activeLimit=01','/customer/overview?activeLimit=1&activeLimit=2'])('rejects scope overrides and invalid query %s', async path => {
    expect((await call(path)).status).toBe(400);
  });
  it.each(['/customer/profile','/customer/overview'])('enforces authentication, roles and provisioning for %s', async path => {
    expect((await call(path, '')).status).toBe(401); expect((await call(path, 'invalid')).status).toBe(401);
    expect((await call(path, 'driver')).status).toBe(403); expect((await call(path, 'admin')).status).toBe(403);
    expect((await call(path, 'missing')).status).toBe(409);
  });
  it('rejects cross-role mutations', async () => { expect((await call('/customer/profile', 'admin', { name: 'Changed' })).status).toBe(403); });
  it('reports dependency errors as 503 without exposing SQL or silently zeroing counters', async () => {
    unavailable = true;
    for (const path of ['/customer/profile','/customer/overview']) {
      const response = await call(path); expect(response.status).toBe(503); expect(await response.text()).not.toContain('private');
    }
    unavailable = false;
    const service = app.get(CustomerService);
    const query = db.query.bind(db); db.query = async () => { throw new Error('private query'); };
    try { await expect(service.overview(uid(1), 5)).rejects.toMatchObject({ status: 503 }); }
    finally { db.query = query; }
  });
  it('supports every existing shipment status without redefining the lifecycle', async () => {
    let n = 1; for (const status of SHIPMENT_STATUSES) await shipment(n++, status);
    const body = await (await call('/customer/overview')).json(); expect(body.counts.total).toBe(5);
    for (const status of SHIPMENT_STATUSES) expect(body.counts[status]).toBe(1);
  });
});
