import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { UsersService } from '../users/users.service';
import { USER_DATABASE } from '../users/user-database.provider';
import { FIREBASE_AUTH } from './providers/firebase-auth.provider';
import { UserRole } from './enums/user-role.enum';

describe('Customer registration: Nest HTTP and PGlite SQL, Firebase fixture', () => {
  let app: INestApplication, base: string, db: PGlite;
  let claims: Record<string, unknown>, disabled = false, sqlUnavailable = false;
  const profile = { uid: 'new-customer', email: 'new@customer.test' };
  const fields = { name: 'Khách hàng mới', phone: '0900000000' };
  const setClaims = vi.fn();
  const request = (body: unknown = fields, token = 'unassigned', suffix = '') => fetch(base + '/auth/register-customer' + suffix, {
    method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}) }, body: JSON.stringify(body),
  });
  beforeAll(async () => {
    db = new PGlite();
    await db.exec(await readFile(resolve('../../packages/database/sql/001-create-shipment.sql'), 'utf8'));
    const adapter = { query: async (sql: string, params: unknown[]) => {
      if (sqlUnavailable) throw Object.assign(new Error('private SQL details'), { code: 'ECONNREFUSED' });
      return db.query(sql, params);
    }, end: async () => {}, connect: async () => ({ query: (sql: string, params: unknown[]) => db.query(sql, params), release: () => {} }) };
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(USER_DATABASE).useValue(adapter)
      .overrideProvider(FIREBASE_AUTH).useValue({
        verifyIdToken: async (token: string) => {
          if (token === 'invalid') throw Object.assign(new Error('private token details'), { code: 'auth/id-token-expired' });
          return { ...profile, ...(token === 'unassigned' ? {} : { role: token }) };
        },
        getUser: async () => ({ ...profile, disabled, customClaims: claims }),
        setCustomUserClaims: setClaims,
      }).compile();
    app = module.createNestApplication(); configureApp(app); await app.listen(0, '127.0.0.1'); base = await app.getUrl() + '/v1';
  }, 30000);
  beforeEach(async () => {
    await db.exec('TRUNCATE users CASCADE'); claims = { feature: true }; disabled = false; sqlUnavailable = false;
    setClaims.mockReset().mockImplementation(async (_uid: string, value: Record<string, unknown>) => { claims = value; });
  });
  afterAll(async () => { await app?.close(); await db?.close(); });

  it('provisions only CUSTOMER and immediately resolves the correct business user after token refresh', async () => {
    const response = await request(); expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({ ...profile, role: 'CUSTOMER' });
    expect(setClaims).toHaveBeenCalledExactlyOnceWith(profile.uid, { feature: true, role: 'CUSTOMER' });
    const rows = await db.query('SELECT * FROM users');
    expect(rows.rows).toHaveLength(1);
    expect(rows.rows[0]).toMatchObject({ firebaseUid: profile.uid, email: profile.email, ...fields, role: 'CUSTOMER' });
    expect((rows.rows[0] as { id: string }).id).toMatch(/^usr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/);
    expect(await app.get(UsersService).requireBusinessUser({ ...profile, role: UserRole.CUSTOMER })).toMatchObject({ role: 'CUSTOMER' });
    expect((await fetch(base + '/auth/me', { headers: { Authorization: 'Bearer CUSTOMER' } })).status).toBe(200);
    expect((await fetch(base + '/admin/customers', { headers: { Authorization: 'Bearer CUSTOMER' } })).status).toBe(403);
  });
  it('does not make role-less tokens valid on any other endpoint', async () => {
    expect((await fetch(base + '/auth/me', { headers: { Authorization: 'Bearer unassigned' } })).status).toBe(401);
    expect((await fetch(base + '/shipments', { headers: { Authorization: 'Bearer unassigned' } })).status).toBe(401);
  });
  it.each(['', 'invalid', 'ADMIN', 'DRIVER', 'DISPATCHER'])('rejects missing, invalid and privileged tokens: %s', async token => {
    expect((await request(fields, token)).status).toBe(401);
    expect(setClaims).not.toHaveBeenCalled(); expect((await db.query('SELECT * FROM users')).rows).toHaveLength(0);
  });
  it.each(['ADMIN', 'DRIVER', 'DISPATCHER'])('cannot replace current Firebase role %s using an old role-less token', async role => {
    claims = { role }; expect((await request()).status).toBe(401); expect(setClaims).not.toHaveBeenCalled();
  });
  it('rejects disabled accounts', async () => { disabled = true; expect((await request()).status).toBe(401); });
  it.each([null, [], {}, { ...fields, role: 'ADMIN' }, { ...fields, uid: 'other' }, { ...fields, email: 'other@test.test' },
    { ...fields, password: 'private' }, { ...fields, name: ' ' }, { ...fields, phone: 'invalid' }])('validates the complete body before writing %j', async body => {
    expect((await request(body)).status).toBe(400); expect(setClaims).not.toHaveBeenCalled();
    expect((await db.query('SELECT * FROM users')).rows).toHaveLength(0);
  });
  it('rejects query overrides', async () => { expect((await request(fields, 'unassigned', '?role=ADMIN')).status).toBe(400); });
  it('retries an interrupted claims update without duplicating or modifying the business account', async () => {
    setClaims.mockRejectedValueOnce(new Error('private Firebase configuration'));
    const failed = await request(); expect(failed.status).toBe(503); expect(await failed.text()).not.toContain('private');
    const first = (await db.query('SELECT id FROM users')).rows[0];
    expect((await request()).status).toBe(200);
    expect((await db.query('SELECT id FROM users')).rows).toEqual([first]);
    expect((await request({ ...fields, name: 'Different name' }, 'CUSTOMER')).status).toBe(200);
    expect((await db.query('SELECT name FROM users')).rows[0]).toEqual({ name: fields.name });
  });
  it('does not grant claims when SQL is unavailable', async () => {
    sqlUnavailable = true; const response = await request(); expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('private'); expect(setClaims).not.toHaveBeenCalled();
  });
  it('handles duplicate concurrent submissions with a single business user', async () => {
    expect((await Promise.all([request(), request()])).map(response => response.status)).toEqual([200, 200]);
    expect((await db.query('SELECT * FROM users')).rows).toHaveLength(1);
  });
  it('recovers when Firebase accepted the claims update but its response was lost', async () => {
    setClaims.mockImplementationOnce(async (_uid: string, value: Record<string, unknown>) => { claims = value; throw new Error('Lost response'); });
    expect((await request()).status).toBe(503); expect((await request()).status).toBe(200);
    expect(setClaims).toHaveBeenCalledTimes(1); expect((await db.query('SELECT * FROM users')).rows).toHaveLength(1);
  });
  it.each(['ADMIN', 'DRIVER'])('cannot take over a pre-existing %s business record', async role => {
    await db.query('INSERT INTO users (id,"firebaseUid",email,name,role) VALUES ($1,$2,$3,$4,$5)',
      ['usr_01ARZ3NDEKTSV4RRFFQ69G5FAV', profile.uid, profile.email, 'Existing', role]);
    expect((await request()).status).toBe(409); expect(setClaims).not.toHaveBeenCalled();
    expect((await db.query('SELECT role FROM users')).rows[0]).toEqual({ role });
  });
  it('does not link a different UID merely because its email matches', async () => {
    await db.query('INSERT INTO users (id,"firebaseUid",email,name,role) VALUES ($1,$2,$3,$4,$5)',
      ['usr_01ARZ3NDEKTSV4RRFFQ69G5FAV', 'other-uid', profile.email, 'Existing', 'CUSTOMER']);
    expect((await request()).status).toBe(409); expect(setClaims).not.toHaveBeenCalled();
  });
});
