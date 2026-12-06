import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { USER_DATABASE } from './user-database.provider';

const roles: Record<string, string> = {
  driver: 'DRIVER',
  other: 'DRIVER',
  customer: 'CUSTOMER',
  admin: 'ADMIN',
  missing: 'DRIVER',
};

describe('Driver profile with Nest HTTP, PGlite and Firebase fixture', () => {
  let app: INestApplication, db: PGlite, endpoint: string;

  function request(actor?: string, query = '') {
    return fetch(endpoint + query, { headers: actor ? { Authorization: `Bearer ${actor}` } : {} });
  }

  beforeAll(async () => {
    db = new PGlite();
    await db.exec(await readFile(resolve('../../packages/database/sql/001-create-shipment.sql'), 'utf8'));
    await db.query(
      'INSERT INTO users (id, "firebaseUid", email, name, phone, role) VALUES ($1, $2, $3, $4, $5, $6)',
      ['usr_' + '1'.padStart(26, '0'), 'driver', 'driver@example.test', 'Nguyễn Văn An', '0901234567', 'DRIVER'],
    );
    await db.query(
      'INSERT INTO users (id, "firebaseUid", email, name, phone, role) VALUES ($1, $2, $3, $4, $5, $6)',
      ['usr_' + '2'.padStart(26, '0'), 'other', 'other@example.test', 'Trần Bình', null, 'DRIVER'],
    );
    await db.query(
      'INSERT INTO users (id, "firebaseUid", email, name, role) VALUES ($1, $2, $3, $4, $5)',
      ['usr_' + '3'.padStart(26, '0'), 'customer', 'customer@example.test', 'Khách Hàng', 'CUSTOMER'],
    );
    await db.query(
      'INSERT INTO users (id, "firebaseUid", email, name, role) VALUES ($1, $2, $3, $4, $5)',
      ['usr_' + '4'.padStart(26, '0'), 'admin', 'admin@example.test', 'Quản Trị', 'ADMIN'],
    );
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(USER_DATABASE).useValue({ query: db.query.bind(db), end: async () => {} })
      .overrideProvider(FIREBASE_AUTH).useValue({
        verifyIdToken: async (uid: string) => ({ uid, role: roles[uid], email: `${uid}@example.test` }),
        getUser: async (uid: string) => ({ disabled: false, customClaims: { role: roles[uid] } }),
      }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    endpoint = `${await app.getUrl()}/v1/drivers/me`;
  }, 30000);

  afterAll(async () => { await app?.close(); await db?.close(); });

  it('requires a linked Driver and rejects unsupported queries', async () => {
    expect((await request()).status).toBe(401);
    for (const actor of ['customer', 'admin']) expect((await request(actor)).status).toBe(403);
    expect((await request('missing')).status).toBe(409);
    expect((await request('driver', '?driverId=other')).status).toBe(400);
  });

  it('returns the signed-in Driver name, email, phone, and createdAt with no-store caching', async () => {
    const response = await request('driver');
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    const body = await response.json();
    expect(body).toEqual({
      id: 'usr_' + '1'.padStart(26, '0'),
      fullName: 'Nguyễn Văn An',
      email: 'driver@example.test',
      phone: '0901234567',
      createdAt: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T/),
    });

    const otherResponse = await request('other');
    expect(otherResponse.status).toBe(200);
    expect(await otherResponse.json()).toMatchObject({
      id: 'usr_' + '2'.padStart(26, '0'),
      fullName: 'Trần Bình',
      email: 'other@example.test',
      phone: null,
    });
  });
});
