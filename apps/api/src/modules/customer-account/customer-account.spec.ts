import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { USER_DATABASE } from '../users/user-database.provider';

const userId = (index: number) => 'usr_' + String(index).padStart(26, '0');
const shipmentId = (index: number) => 'sh_' + String(index).padStart(26, '0');
const uuid = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`;
const actors = { customer: 'CUSTOMER', other: 'CUSTOMER', driver: 'DRIVER', admin: 'ADMIN', unprovisioned: 'CUSTOMER' };
const address = { street: '144 Xuân Thủy', area: 'Cầu Giấy, Hà Nội', details: 'Cổng sau', point: { lat: 0, lng: 0 },
  divisions: { province: { code: 1, name: 'Hà Nội' }, district: { code: 5, name: 'Cầu Giấy' }, ward: { code: 160, name: 'Quan Hoa' } } };
const routes = [
  ['GET', '/customers/me'], ['PATCH', '/customers/me'], ['GET', '/customers/me/default-address'],
  ['PUT', '/customers/me/default-address'], ['DELETE', '/customers/me/default-address'],
  ['GET', '/notifications/unread-count'], ['PUT', '/notifications/read-receipts'],
] as const;

describe('Customer account API: Nest HTTP + PGlite SQL, Firebase fixture', () => {
  let app: INestApplication, db: PGlite, base: string;
  let unavailable = false;
  let accountUnavailable = false;
  async function request(path: string, method = 'GET', body?: unknown, actor: string | null = 'customer') {
    return fetch(base + path, { method, headers: { ...(actor ? { Authorization: 'Bearer ' + actor } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  }
  beforeAll(async () => {
    db = new PGlite();
    for (const file of ['001-create-shipment.sql', '003-customer-account.sql']) {
      await db.exec(await readFile(resolve('../../packages/database/sql/' + file), 'utf8'));
    }
    const query = async (sql: string, params?: unknown[]) => {
      if (unavailable || (accountUnavailable && !sql.includes('WHERE "firebaseUid" = $1'))) {
        throw Object.assign(new Error('private SQL detail'), { code: '08006' });
      }
      return db.query(sql, params);
    };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(USER_DATABASE).useValue({ query, end: async () => {},
        connect: async () => ({ query, release: () => {} }) })
      .overrideProvider(FIREBASE_AUTH).useValue({
        verifyIdToken: async (token: string) => {
          if (!(token in actors)) throw Object.assign(new Error('private token detail'), { code: 'auth/id-token-expired' });
          return { uid: token, role: actors[token as keyof typeof actors], email: token + '@example.test' };
        },
        getUser: async (uid: string) => ({ disabled: false, customClaims: { role: actors[uid as keyof typeof actors] } }),
      }).compile();
    app = module.createNestApplication(); configureApp(app); await app.listen(0, '127.0.0.1');
    base = await app.getUrl() + '/v1';
  }, 30000);
  beforeEach(async () => {
    unavailable = false;
    accountUnavailable = false;
    await db.exec('TRUNCATE users CASCADE');
    for (const [index, actor] of ['customer', 'other', 'driver', 'admin'].entries()) {
      await db.query(`INSERT INTO users (id, "firebaseUid", email, name, phone, role) VALUES ($1,$2,$3,$4,$5,$6)`,
        [userId(index + 1), actor, actor + '@example.test', actor === 'customer' ? 'Minh Anh' : actor, '0901234567', actors[actor as keyof typeof actors]]);
    }
  });
  afterAll(async () => { await app?.close(); await db?.close(); });

  async function seedOrder(index: number, owner = 1, name = 'Người nhận', phone = '0901234567', driver: number | null = null) {
    await db.query(`INSERT INTO shipments (id, "trackingCode", "senderId", "driverId", status,
      "pickupAddress", "pickupLat", "pickupLng", "deliveryAddress", "deliveryLat", "deliveryLng",
      "recipientName", "recipientPhone", "createdAt", "updatedAt")
      VALUES ($1,$2,$3,$4,$5,'144 Xuân Thủy',21,105,'1 Đại Cồ Việt',21,105,$6,$7,$8,$8)`,
    [shipmentId(index), 'PF20261204' + String(index).padStart(6, '0'), userId(owner), driver === null ? null : userId(driver),
      driver === null ? 'CREATED' : 'ASSIGNED', name, phone, new Date(1_800_000_000_000 + index)]);
    const eventId = randomUUID();
    await db.query(`INSERT INTO shipment_status_events (id,"shipmentId",action,"fromStatus","toStatus","actorUserId","actorRole","occurredAt")
      VALUES ($1,$2,'CREATED',NULL,'CREATED',$3,'CUSTOMER',clock_timestamp())`, [eventId, shipmentId(index), userId(owner)]);
    await db.query(`INSERT INTO notifications (id,"customerId","shipmentId","statusEventId",kind,title,body,"createdAt")
      VALUES ($1,$2,$3,$4,'CREATED','Đã tạo đơn','Đơn đã được tiếp nhận',clock_timestamp())`,
    [uuid(index), userId(owner), shipmentId(index), eventId]);
  }

  it.each(routes)('%s %s rejects missing/invalid authentication', async (method, path) => {
    expect((await request(path, method, undefined, null)).status).toBe(401);
    expect((await request(path, method, undefined, 'invalid')).status).toBe(401);
  });
  it.each(routes)('%s %s rejects Driver/Admin and unprovisioned Customers', async (method, path) => {
    for (const actor of ['driver', 'admin']) expect((await request(path, method, undefined, actor)).status).toBe(403);
    expect((await request(path, method, undefined, 'unprovisioned')).status).toBe(409);
  });
  it.each(routes)('%s %s rejects identity overrides and unknown query fields', async (method, path) => {
    expect((await request(path + '?customerId=' + userId(2), method)).status).toBe(400);
  });

  it('returns the stored friendly name and contact details with no-store, without internal account IDs', async () => {
    const response = await request('/customers/me');
    expect(response.status).toBe(200); expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ fullName: 'Minh Anh', email: 'customer@example.test', phone: '0901234567' });
  });
  it('patches only supplied profile fields, trims Unicode names and never changes Firebase identity or role', async () => {
    expect(await (await request('/customers/me', 'PATCH', { fullName: '  Phương Em  ' })).json())
      .toEqual({ fullName: 'Phương Em', email: 'customer@example.test', phone: '0901234567' });
    expect(await (await request('/customers/me', 'PATCH', { phone: null })).json()).toMatchObject({ fullName: 'Phương Em', phone: null });
    expect(await (await request('/customers/me', 'PATCH', { phone: '+84901234567' })).json()).toMatchObject({ phone: '+84901234567' });
    expect((await db.query('SELECT "firebaseUid",role FROM users WHERE id=$1', [userId(1)])).rows)
      .toEqual([{ firebaseUid: 'customer', role: 'CUSTOMER' }]);
    expect(await (await request('/customers/me', 'GET', undefined, 'other')).json()).toMatchObject({ fullName: 'other' });
  });
  it.each([{}, null, [], { email: 'forged@test' }, { role: 'ADMIN' }, { customerId: userId(2) },
    { fullName: null }, { fullName: ' ' }, { fullName: 'a'.repeat(101) }, { fullName: 'Minh\u0000Anh' }, { phone: 'abc' }, { phone: '' },
    { fullName: 'Updated', role: 'ADMIN' }])('rejects invalid/privileged profile mutation %# atomically', async body => {
    const response = await request('/customers/me', 'PATCH', body);
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(await (await request('/customers/me')).json()).toMatchObject({ fullName: 'Minh Anh' });
  });

  it('stores exactly one default address per Customer, survives reads and supports idempotent replacement/deletion', async () => {
    expect(await (await request('/customers/me/default-address')).json()).toEqual({ address: null });
    for (let count = 0; count < 2; count++) {
      const saved = await request('/customers/me/default-address', 'PUT', { ...address, street: '  ' + address.street + '  ' });
      expect(saved.status).toBe(200); expect(await saved.json()).toEqual({ address });
    }
    expect(await (await request('/customers/me/default-address')).json()).toEqual({ address });
    expect(await (await request('/customers/me/default-address', 'GET', undefined, 'other')).json()).toEqual({ address: null });
    expect((await db.query('SELECT count(*)::int AS count FROM customer_default_addresses')).rows[0]).toEqual({ count: 1 });
    for (let count = 0; count < 2; count++) {
      const removed = await request('/customers/me/default-address', 'DELETE');
      expect(removed.status).toBe(204); expect(await removed.text()).toBe('');
    }
    expect(await (await request('/customers/me/default-address')).json()).toEqual({ address: null });
  });
  it.each([null, [], { ...address, customerId: userId(2) }, { ...address, street: '' },
    { ...address, street: 'x', area: '', details: '' }, { ...address, street: 'x'.repeat(250) },
    { ...address, details: 'x'.repeat(501) }, { ...address, point: { lat: 91, lng: 0 } },
    { ...address, point: { lat: 0, lng: 181 } }, { ...address, point: { lat: '21', lng: 105 } },
    { ...address, divisions: { province: null } },
    { ...address, divisions: { ...address.divisions, ward: { code: -1, name: 'bad' } } },
    { ...address, point: { lat: 0, lng: 0, driverId: 'forged' } }])('rejects invalid address %# without overwriting the saved address', async body => {
    await request('/customers/me/default-address', 'PUT', address);
    expect((await request('/customers/me/default-address', 'PUT', body)).status).toBe(400);
    expect(await (await request('/customers/me/default-address')).json()).toEqual({ address });
  });

  it('counts only the caller’s unread notifications and keeps the legacy list response unchanged', async () => {
    await seedOrder(1); await seedOrder(2); await seedOrder(3, 2);
    expect(await (await request('/notifications/unread-count')).json()).toEqual({ unreadCount: 2 });
    expect(await (await request('/notifications/unread-count', 'GET', undefined, 'other')).json()).toEqual({ unreadCount: 1 });
    const list = await (await request('/notifications')).json();
    expect(list.data).toHaveLength(2); expect(list.data[0]).not.toHaveProperty('readAt');
    expect(await (await request('/notifications/read-receipts', 'PUT', { notificationIds: [uuid(1), uuid(1)] })).json()).toEqual({ markedCount: 1 });
    const firstRead = (await db.query('SELECT "readAt" FROM notification_read_receipts')).rows[0];
    expect(await (await request('/notifications/read-receipts', 'PUT', { notificationIds: [uuid(1)] })).json()).toEqual({ markedCount: 0 });
    expect((await db.query('SELECT "readAt" FROM notification_read_receipts')).rows[0]).toEqual(firstRead);
    expect(await (await request('/notifications/unread-count')).json()).toEqual({ unreadCount: 1 });
  });
  it('marks a page atomically and treats missing/foreign notification IDs identically', async () => {
    await seedOrder(1); await seedOrder(2, 2);
    for (const id of [uuid(2), uuid(999)]) {
      const response = await request('/notifications/read-receipts', 'PUT', { notificationIds: [uuid(1), id] });
      expect(response.status).toBe(404); expect(await response.json()).toMatchObject({ code: 'RESOURCE_NOT_FOUND' });
      expect((await db.query('SELECT count(*)::int AS count FROM notification_read_receipts')).rows[0]).toEqual({ count: 0 });
    }
  });
  it.each([null, {}, [], { notificationIds: [] }, { notificationIds: ['invalid'] },
    { notificationIds: [uuid(1)], customerId: userId(2) }, { notificationIds: Array(101).fill(uuid(1)) }])(
    'rejects invalid or unbounded receipts %#', async body => {
      expect((await request('/notifications/read-receipts', 'PUT', body)).status).toBe(400);
    });
  it('concurrent duplicate receipts preserve one row and do not repeat business side effects', async () => {
    await seedOrder(1);
    const responses = await Promise.all([1, 2].map(() => request('/notifications/read-receipts', 'PUT', { notificationIds: [uuid(1)] })));
    expect(responses.map(response => response.status)).toEqual([200, 200]);
    expect((await db.query('SELECT count(*)::int AS count FROM notification_read_receipts')).rows[0]).toEqual({ count: 1 });
    expect((await db.query('SELECT count(*)::int AS count FROM shipment_status_events')).rows[0]).toEqual({ count: 1 });
  });

  it('searches case-insensitive tracking/name fragments and formatted phone numbers without crossing ownership', async () => {
    await seedOrder(1, 1, 'Nguyễn Minh Anh', '0901234567'); await seedOrder(2, 2, 'Nguyễn Minh Anh', '0901234567');
    for (const search of ['minh anh', 'pf20261204000001', '090 123 4567', '234567']) {
      const response = await request('/shipments?search=' + encodeURIComponent(search));
      expect(response.status).toBe(200);
      expect((await response.json()).data.map((item: { id: string }) => item.id)).toEqual([shipmentId(1)]);
    }
    expect((await (await request('/shipments?search=minh', 'GET', undefined, 'other')).json()).data.map((item: { id: string }) => item.id)).toEqual([shipmentId(2)]);
  });
  it('treats SQL wildcard/injection characters as literals and combines search with existing filters', async () => {
    await seedOrder(1, 1, 'Khách 100%_đúng'); await seedOrder(2, 1, 'Khách 100ABđúng');
    expect((await (await request('/shipments?search=' + encodeURIComponent('%_'))).json()).data.map((item: { id: string }) => item.id)).toEqual([shipmentId(1)]);
    expect((await (await request('/shipments?search=' + encodeURIComponent("' OR 1=1 --"))).json()).data).toEqual([]);
    expect((await (await request('/shipments?search=Khách&status=ASSIGNED')).json()).data).toEqual([]);
    expect((await (await request('/shipments?search=Khách&trackingNumber=PF20261204000002')).json()).data.map((item: { id: string }) => item.id)).toEqual([shipmentId(2)]);
  });
  it('binds search cursors to the filter and account, preserving keyset ordering without duplicates', async () => {
    await seedOrder(1, 1, 'Minh Anh'); await seedOrder(2, 1, 'Minh Anh'); await seedOrder(3, 1, 'Minh Anh');
    const first = await (await request('/shipments?search=Minh&limit=2')).json();
    expect(first.data.map((item: { id: string }) => item.id)).toEqual([shipmentId(3), shipmentId(2)]);
    const suffix = '&cursor=' + first.pagination.nextCursor;
    expect((await (await request('/shipments?search=Minh&limit=2' + suffix)).json()).data.map((item: { id: string }) => item.id)).toEqual([shipmentId(1)]);
    for (const query of ['search=Anh', 'status=CREATED', 'search=Minh&status=CREATED']) {
      expect((await request('/shipments?' + query + suffix)).status).toBe(400);
    }
    expect((await request('/shipments?search=Minh' + suffix, 'GET', undefined, 'other')).status).toBe(400);
    const legacy = await (await request('/shipments?limit=2')).json();
    expect((await request('/shipments?limit=2&cursor=' + legacy.pagination.nextCursor)).status).toBe(200);
  });
  it('preserves the assigned Driver scope and does not assign orders while searching', async () => {
    await seedOrder(1, 1, 'Minh', '0901234567', 3); await seedOrder(2, 1, 'Minh');
    expect((await (await request('/shipments?search=Minh', 'GET', undefined, 'driver')).json()).data.map((item: { id: string }) => item.id)).toEqual([shipmentId(1)]);
    expect((await db.query('SELECT status,"driverId" FROM shipments WHERE id=$1', [shipmentId(2)])).rows[0])
      .toEqual({ status: 'CREATED', driverId: null });
  });
  it.each(['search=', 'search=%20', 'search=a&search=b', 'search=%00', 'search=' + 'x'.repeat(101)])('rejects invalid search %s', async query => {
    expect((await request('/shipments?' + query)).status).toBe(400);
  });
  it('returns safe 503 responses for SQL failure without exposing private diagnostics', async () => {
    unavailable = true;
    const response = await request('/customers/me');
    expect(response.status).toBe(503); expect(JSON.stringify(await response.json())).not.toContain('private');
  });
  it.each(routes)('%s %s returns safe 503 when account SQL fails after authentication/linkage', async (method, path) => {
    accountUnavailable = true;
    const body = method === 'PATCH' ? { fullName: 'Phương Em' } : method === 'PUT'
      ? path.includes('default-address') ? address : { notificationIds: [uuid(1)] } : undefined;
    const response = await request(path, method, body);
    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).not.toMatch(/private|SELECT|INSERT|UPDATE|08006/);
  });
});
