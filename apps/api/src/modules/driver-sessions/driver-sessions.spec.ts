import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Controller, Get, Logger, type INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { AuthModule } from '../auth/auth.module';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/enums/user-role.enum';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { USER_DATABASE } from '../users/user-database.provider';
import { configureApp } from '../../config/app.config';
import { DRIVER_SINGLE_SESSION_ENABLED } from './driver-sessions.service';

@Controller('session-probe')
class Probe {
  @Get() @Roles(UserRole.DRIVER) read() { return { ok: true }; }
}
const first = 'a'.repeat(64), second = 'b'.repeat(64);
let app: INestApplication, db: PGlite, base: string, unavailable = false, disabled = false;
const actors = { driver: 'DRIVER', other: 'DRIVER', admin: 'ADMIN', customer: 'CUSTOMER' };
async function request(path: string, method = 'GET', secret?: string, actor = 'driver', body?: unknown) {
  return fetch(base + path, { method, headers: { Authorization: 'Bearer ' + actor,
    ...(secret ? { 'X-Driver-Session': secret } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}) });
}
beforeAll(async () => {
  db = new PGlite();
  for (const file of ['001-create-shipment.sql', '006-driver-auth-sessions.sql']) {
    await db.exec(await readFile(resolve('../../packages/database/sql/' + file), 'utf8'));
  }
  const module = await Test.createTestingModule({ imports: [AuthModule], controllers: [Probe] })
    .overrideProvider(USER_DATABASE).useValue({ query: (sql: string, params: unknown[]) => {
      if (unavailable) throw new Error('private database details');
      return db.query(sql, params);
    }, end: async () => {} })
    .overrideProvider(DRIVER_SINGLE_SESSION_ENABLED).useValue(true)
    .overrideProvider(FIREBASE_AUTH).useValue({
      verifyIdToken: async (token: keyof typeof actors) => {
        if (!actors[token]) throw new Error('invalid');
        return { uid: token, role: actors[token] };
      },
      getUser: async (uid: keyof typeof actors) => ({ disabled, customClaims: { role: actors[uid] } }),
    }).compile();
  app = module.createNestApplication(); configureApp(app); await app.listen(0, '127.0.0.1');
  base = await app.getUrl() + '/v1';
}, 30000);
beforeEach(async () => {
  unavailable = false; disabled = false;
  await db.exec('TRUNCATE users CASCADE');
  for (const [i, [actor, role]] of Object.entries(actors).entries()) {
    await db.query('INSERT INTO users (id,"firebaseUid",email,name,phone,role) VALUES ($1,$2,$3,$2,$4,$5)',
      ['usr_' + String(i).padStart(26, '0'), actor, actor + '@test.local', '0901234567', role]);
  }
});
afterAll(async () => { await app?.close(); await db?.close(); });

it('keeps the first login and refuses a second browser without evicting it', async () => {
  expect((await request('/auth/driver-session', 'POST', first)).status).toBe(200);
  const conflict = await request('/auth/driver-session', 'POST', second);
  expect(conflict.status).toBe(409);
  expect(await conflict.text()).not.toContain(first);
  expect((await request('/session-probe', 'GET', first)).status).toBe(200);
  expect((await request('/session-probe', 'GET', second)).status).toBe(401);
  const rows = await db.query<{ tokenHash: string }>('SELECT "tokenHash" FROM driver_auth_sessions');
  expect(rows.rows).toHaveLength(1); expect(rows.rows[0].tokenHash).not.toBe(first);
});
it('serializes competing claims to exactly one owner', async () => {
  const results = await Promise.all([request('/auth/driver-session', 'POST', first), request('/auth/driver-session', 'POST', second)]);
  expect(results.map(r => r.status).sort((a, b) => a - b)).toEqual([200, 409]);
});
it('resumes the same browser, renews and releases only its own credential', async () => {
  await request('/auth/driver-session', 'POST', first);
  expect((await request('/auth/driver-session', 'POST', first)).status).toBe(200);
  expect((await request('/auth/driver-session', 'PATCH', first)).status).toBe(200);
  expect((await request('/auth/driver-session', 'DELETE', second)).status).toBe(204);
  expect((await request('/auth/driver-session', 'POST', second)).status).toBe(409);
  expect((await request('/auth/driver-session', 'DELETE', first)).status).toBe(204);
  expect((await request('/auth/driver-session', 'POST', second)).status).toBe(200);
  await request('/auth/driver-session', 'DELETE', first);
  expect((await request('/session-probe', 'GET', second)).status).toBe(200);
});
it('recovers after expiry and blocks the stale browser from heartbeat and business routes', async () => {
  await request('/auth/driver-session', 'POST', first);
  await db.exec('UPDATE driver_auth_sessions SET "expiresAt" = clock_timestamp() - interval \'1 second\'');
  expect((await request('/auth/driver-session', 'PATCH', first)).status).toBe(401);
  expect((await request('/auth/driver-session', 'POST', second)).status).toBe(200);
  expect((await request('/session-probe', 'GET', first)).status).toBe(401);
  expect((await request('/auth/driver-session', 'POST', first)).status).toBe(409);
});
it('isolates drivers and rejects role or identity overrides', async () => {
  await request('/auth/driver-session', 'POST', first);
  expect((await request('/auth/driver-session', 'POST', second, 'other')).status).toBe(200);
  for (const actor of ['admin', 'customer']) expect((await request('/auth/driver-session', 'POST', second, actor)).status).toBe(403);
  expect((await request('/auth/driver-session?driverId=other', 'POST', first)).status).toBe(400);
  expect((await request('/auth/driver-session', 'POST', first, 'driver', { driverId: 'other' })).status).toBe(400);
  expect((await request('/auth/driver-session', 'POST', 'invalid')).status).toBe(401);
  expect((await request('/session-probe')).status).toBe(401);
});
it('keeps Firebase revocation checks and fails closed when the database is down', async () => {
  await request('/auth/driver-session', 'POST', first);
  disabled = true;
  expect((await request('/session-probe', 'GET', first)).status).toBe(401);
  disabled = false; unavailable = true;
  const response = await request('/session-probe', 'GET', first);
  expect(response.status).toBe(503); expect(await response.text()).not.toContain('private');
});
it('logs the SQLSTATE for a missing session table and allows a retry after the table is restored', async () => {
  await db.exec('ALTER TABLE driver_auth_sessions RENAME TO driver_auth_sessions_saved');
  const log = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {});
  try {
    expect((await request('/auth/me')).status).toBe(200);
    const response = await request('/auth/driver-session', 'POST', first);
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain('driver_auth_sessions');
    expect(log.mock.calls).toContainEqual([JSON.stringify({
      event: 'dependency_failure', stage: 'driver.session', code: '42P01',
    })]);
  } finally {
    log.mockRestore();
    await db.exec('ALTER TABLE driver_auth_sessions_saved RENAME TO driver_auth_sessions');
  }
  expect((await request('/auth/driver-session', 'POST', first)).status).toBe(200);
});
it('allows auth/me before claiming and includes the session header in CORS', async () => {
  expect((await request('/auth/me')).status).toBe(200);
  const response = await fetch(base + '/auth/driver-session', { method: 'OPTIONS', headers: { Origin: 'http://localhost:5173',
    'Access-Control-Request-Method': 'POST', 'Access-Control-Request-Headers': 'authorization,x-driver-session' } });
  expect(response.headers.get('access-control-allow-headers')?.toLowerCase()).toContain('x-driver-session');
});
