import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { USER_DATABASE } from './user-database.provider';

const roles: Record<string, string> = { driver: 'DRIVER', other: 'DRIVER', customer: 'CUSTOMER', admin: 'ADMIN', missing: 'DRIVER' };

describe('Driver avatar with Nest HTTP, PGlite and Firebase fixture', () => {
  let app: INestApplication, db: PGlite, endpoint: string;

  function request(method: string, actor?: string, body?: FormData, query = '') {
    return fetch(endpoint + query, { method, headers: actor ? { Authorization: `Bearer ${actor}` } : {}, body });
  }

  function upload(data: Uint8Array, type = 'image/png') {
    const body = new FormData();
    body.set('file', new Blob([new Uint8Array(data)], { type }), 'avatar');
    return request('PUT', 'driver', body);
  }

  beforeAll(async () => {
    db = new PGlite();
    for (const file of ['001-create-shipment.sql', '005-driver-avatars.sql']) {
      await db.exec(await readFile(resolve('../../packages/database/sql', file), 'utf8'));
    }
    for (const [index, actor] of ['driver', 'other', 'customer', 'admin'].entries()) {
      await db.query('INSERT INTO users (id, "firebaseUid", email, name, role) VALUES ($1, $2, $3, $2, $4)',
        ['usr_' + String(index + 1).padStart(26, '0'), actor, `${actor}@example.test`, roles[actor]]);
    }
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(USER_DATABASE).useValue({ query: db.query.bind(db), end: async () => {} })
      .overrideProvider(FIREBASE_AUTH).useValue({
        verifyIdToken: async (uid: string) => ({ uid, role: roles[uid], email: `${uid}@example.test` }),
        getUser: async (uid: string) => ({ disabled: false, customClaims: { role: roles[uid] } }),
      }).compile();
    app = module.createNestApplication();
    configureApp(app);
    await app.listen(0, '127.0.0.1');
    endpoint = `${await app.getUrl()}/v1/drivers/me/avatar`;
  }, 30000);

  afterAll(async () => { await app?.close(); await db?.close(); });

  it.each(['GET', 'PUT'])('%s requires a linked Driver and rejects overrides', async method => {
    expect((await request(method)).status).toBe(401);
    for (const actor of ['customer', 'admin']) expect((await request(method, actor)).status).toBe(403);
    expect((await request(method, 'missing')).status).toBe(409);
    expect((await request(method, 'driver', undefined, '?driverId=other')).status).toBe(400);
  });

  it('persists replacements privately and keeps the last image after invalid uploads', async () => {
    expect((await request('GET', 'driver')).status).toBe(404);
    const maxBytes = 2 * 1024 * 1024;
    let previous = Buffer.alloc(0);
    for (const [background, padToLimit] of [['#7146ab', false], ['#287742', true]] as const) {
      const input = await sharp({ create: { width: 400, height: 200, channels: 3, background } }).withMetadata().png().toBuffer();
      const response = await upload(padToLimit ? Buffer.concat([input, Buffer.alloc(maxBytes - input.length)]) : input);
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('image/webp');
      const image = Buffer.from(await response.arrayBuffer());
      expect(image.equals(previous)).toBe(false);
      const metadata = await sharp(image).metadata();
      expect(metadata).toMatchObject({ format: 'webp', width: 256, height: 256 });
      expect(metadata.exif).toBeUndefined();
      previous = image;
    }
    expect((await request('GET', 'other')).status).toBe(404);
    expect((await upload(Buffer.from('invalid'))).status).toBe(400);
    expect((await upload(Buffer.from('<svg/>'), 'image/svg+xml')).status).toBe(415);
    expect((await upload(Buffer.alloc(maxBytes + 1))).status).toBe(413);
    const saved = await request('GET', 'driver');
    expect(saved.headers.get('cache-control')).toBe('no-store');
    expect(saved.headers.get('x-content-type-options')).toBe('nosniff');
    expect(Buffer.from(await saved.arrayBuffer()).equals(previous)).toBe(true);
  });
});
