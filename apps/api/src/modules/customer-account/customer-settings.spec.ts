import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { USER_DATABASE } from '../users/user-database.provider';

const id = (n: number) => 'usr_' + String(n).padStart(26, '0');
const roles: Record<string, string> = { customer: 'CUSTOMER', other: 'CUSTOMER', driver: 'DRIVER', admin: 'ADMIN' };
const routes = [['GET', '/settings'], ['PATCH', '/settings'], ['GET', '/avatar'], ['PUT', '/avatar'], ['DELETE', '/avatar']] as const;
describe('Customer settings and avatar: Nest HTTP/PGlite with Firebase fixture', () => {
  let app: INestApplication, db: PGlite, base: string;
  async function request(path: string, method = 'GET', body?: unknown, actor: string | null = 'customer') {
    return fetch(base + '/customers/me' + path, { method, headers: { ...(actor ? { Authorization: 'Bearer ' + actor } : {}),
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}) }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  }
  async function upload(data: Uint8Array, type = 'image/png', actor = 'customer', name = 'avatar.png') {
    const form = new FormData(); form.set('file', new Blob([new Uint8Array(data)], { type }), name);
    return fetch(base + '/customers/me/avatar', { method: 'PUT', headers: { Authorization: 'Bearer ' + actor }, body: form });
  }
  beforeAll(async () => {
    db = new PGlite();
    for (const file of ['001-create-shipment.sql', '003-customer-account.sql', '004-customer-profile-settings.sql']) {
      await db.exec(await readFile(resolve('../../packages/database/sql/' + file), 'utf8'));
    }
    const query = (sql: string, params?: unknown[]) => db.query(sql, params);
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(USER_DATABASE).useValue({ query, end: async () => {}, connect: async () => ({ query, release: () => {} }) })
      .overrideProvider(FIREBASE_AUTH).useValue({
        verifyIdToken: async (token: string) => {
          if (!(token in roles)) throw new Error('invalid');
          return { uid: token, role: roles[token], email: token + '@example.test' };
        }, getUser: async (uid: string) => ({ disabled: false, customClaims: { role: roles[uid] } }),
      }).compile();
    app = module.createNestApplication(); configureApp(app); await app.listen(0, '127.0.0.1'); base = await app.getUrl() + '/v1';
  }, 30000);
  beforeEach(async () => {
    await db.exec('TRUNCATE users CASCADE');
    for (const [index, actor] of Object.keys(roles).entries()) {
      await db.query(`INSERT INTO users (id,"firebaseUid",email,name,role,"createdAt") VALUES ($1,$2,$3,$4,$5,'2026-01-02T00:00:00Z')`,
        [id(index + 1), actor, actor + '@example.test', actor === 'customer' ? 'Nguyễn Minh Anh' : actor, roles[actor]]);
    }
  });
  afterAll(async () => { await app?.close(); await db?.close(); });
  it.each(routes)('%s %s requires the Customer identity and rejects other roles/query overrides', async (method, path) => {
    expect((await request(path, method, undefined, null)).status).toBe(401);
    for (const actor of ['driver', 'admin']) expect((await request(path, method, undefined, actor)).status).toBe(403);
    expect((await request(path + '?customerId=' + id(2), method)).status).toBe(400);
  });
  it('returns real signup date/count with empty settings and preserves the older profile contract', async () => {
    const response = await request('/settings'); expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ fullName: 'Nguyễn Minh Anh', email: 'customer@example.test', phone: null,
      companyName: null, createdAt: '2026-01-02T00:00:00.000Z', shipmentCount: 0, avatarVersion: null });
    const created = await fetch(base + '/shipments', { method: 'POST', headers: { Authorization: 'Bearer customer', 'Content-Type': 'application/json',
      'Idempotency-Key': randomUUID() }, body: JSON.stringify({ pickupAddress: '144 Xuân Thủy', pickupLocation: { lat: 21, lng: 105 },
      dropoffAddress: '1 Đại Cồ Việt', dropoffLocation: { lat: 21, lng: 105 }, recipientName: 'Người nhận', recipientPhone: '0901234567' }) });
    expect(created.status).toBe(201);
    expect(await (await request('/settings')).json()).toMatchObject({ shipmentCount: 1 });
    expect(await (await request('/settings', 'GET', undefined, 'other')).json()).toMatchObject({ shipmentCount: 0 });
    expect(await (await request('')).json()).toEqual({ fullName: 'Nguyễn Minh Anh', email: 'customer@example.test', phone: null });
  });
  it('saves profile/company atomically, preserves omitted fields and permits clearing the company name', async () => {
    const saved = await request('/settings', 'PATCH', { fullName: ' Phương Em ', phone: '0987654321', companyName: ' PE Studio Hà Nội ' });
    expect(saved.status).toBe(200); expect(await saved.json()).toMatchObject({ fullName: 'Phương Em', phone: '0987654321', companyName: 'PE Studio Hà Nội' });
    expect(await (await request('/settings', 'PATCH', { fullName: 'Minh Anh' })).json()).toMatchObject({ fullName: 'Minh Anh', companyName: 'PE Studio Hà Nội' });
    expect(await (await request('/settings', 'PATCH', { companyName: '' })).json()).toMatchObject({ fullName: 'Minh Anh', companyName: null });
    expect(await (await request('/settings', 'GET', undefined, 'other')).json()).toMatchObject({ fullName: 'other', companyName: null });
  });
  it.each([{}, null, { companyName: 'x'.repeat(101) }, { fullName: 'Changed', role: 'ADMIN' }, { companyName: 'OK', email: 'forged@test' }, { shipmentCount: 19 }])(
    'rejects invalid or privileged settings %# without partial writes', async body => {
      expect((await request('/settings', 'PATCH', body)).status).toBe(400);
      expect(await (await request('/settings')).json()).toMatchObject({ fullName: 'Nguyễn Minh Anh', companyName: null });
    });
  it.each(['png', 'jpeg', 'webp'] as const)('stores a sanitized 256px WebP from %s, scopes reads and keeps company settings', async format => {
    await request('/settings', 'PATCH', { companyName: 'PE Studio' });
    const raw = await sharp({ create: { width: 400, height: 200, channels: 3, background: '#7146ab' } }).withMetadata().toFormat(format).toBuffer();
    const response = await upload(raw, 'image/' + format, 'customer', '../../untrusted-name.' + format);
    expect(response.status).toBe(200); const saved = await response.json(); expect(saved.avatarVersion).toMatch(/^[0-9a-f-]{36}$/);
    const image = await request('/avatar'); expect(image.status).toBe(200);
    expect(image.headers.get('content-type')).toContain('image/webp'); expect(image.headers.get('cache-control')).toBe('no-store');
    expect(image.headers.get('x-content-type-options')).toBe('nosniff');
    const bytes = Buffer.from(await image.arrayBuffer()), metadata = await sharp(bytes).metadata();
    expect(metadata).toMatchObject({ format: 'webp', width: 256, height: 256 }); expect(metadata.exif).toBeUndefined();
    expect(bytes.length).toBeLessThanOrEqual(524288);
    expect((await request('/avatar', 'GET', undefined, 'other')).status).toBe(404);
    expect(await (await request('/settings')).json()).toMatchObject({ companyName: 'PE Studio', avatarVersion: saved.avatarVersion });
    await request('/settings', 'PATCH', { phone: '0987654321' });
    expect(await (await request('/settings')).json()).toMatchObject({ avatarVersion: saved.avatarVersion });
    for (let n = 0; n < 2; n++) expect((await request('/avatar', 'DELETE')).status).toBe(204);
    expect((await request('/avatar')).status).toBe(404);
    expect(await (await request('/settings')).json()).toMatchObject({ companyName: 'PE Studio', avatarVersion: null });
  });
  it('rejects invalid/oversized content and never overwrites an existing avatar on failure', async () => {
    const raw = await sharp({ create: { width: 16, height: 16, channels: 3, background: '#666' } }).png().toBuffer();
    const saved = await (await upload(raw)).json();
    expect((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'image/svg+xml')).status).toBe(415);
    expect((await upload(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>'), 'image/png')).status).toBe(400);
    expect((await upload(Buffer.from('not an image'))).status).toBe(400);
    expect((await upload(new Uint8Array(2 * 1024 * 1024 + 1))).status).toBe(413);
    expect(await (await request('/settings')).json()).toMatchObject({ avatarVersion: saved.avatarVersion });
  });
  it('rejects empty uploads and additional form fields/files', async () => {
    expect((await request('/avatar', 'PUT')).status).toBe(400);
    const raw = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#666' } }).png().toBuffer();
    const form = new FormData(); form.set('file', new Blob([new Uint8Array(raw)], { type: 'image/png' }), 'a.png'); form.set('customerId', id(2));
    expect((await fetch(base + '/customers/me/avatar', { method: 'PUT', headers: { Authorization: 'Bearer customer' }, body: form })).status).toBe(400);
  });
});
