import 'reflect-metadata';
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
import { AUTO_DISPATCH_RUNTIME, AutoDispatchService } from './auto-dispatch.service';
import { AutoDispatchRepository } from './auto-dispatch.repository';

const uid = (n: number) => 'usr_' + String(n).padStart(26, '0');
const sid = (n: number) => 'sh_' + String(n).padStart(26, '0');
const accounts: Record<string, [number, string]> = { customer: [1,'CUSTOMER'], admin: [2,'ADMIN'], near: [3,'DRIVER'], far: [4,'DRIVER'] };
for (const enums of [false, true]) describe(`Automatic dispatch HTTP/SQL: ${enums ? 'distinct enums' : 'text schema'}; PGlite serialized transactions, Firebase fixture`, () => {
  let app: INestApplication, db: PGlite, base: string, releaseTail = Promise.resolve();
  let failInsert = false, loseCommit = false;
  const call = (path: string, token = 'admin', method = 'GET', body?: unknown) => fetch(base + path, { method,
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  beforeAll(async () => {
    db = new PGlite(); let sql = await readFile(resolve('../../packages/database/sql/001-create-shipment.sql'), 'utf8');
    if (enums) sql = `CREATE TYPE shipment_status AS ENUM ('CREATED','ASSIGNED','PICKED_UP','DELIVERED','DELIVERY_FAILED');
      CREATE TYPE shipment_action AS ENUM ('CREATED','ASSIGNED','REASSIGNED','PICKED_UP','DELIVERED','DELIVERY_FAILED');\n` + sql
      .replace('status text NOT NULL', 'status shipment_status NOT NULL').replace('action text NOT NULL', 'action shipment_action NOT NULL')
      .replace('"fromStatus" text CHECK', '"fromStatus" shipment_status CHECK').replace('"toStatus" text NOT NULL', '"toStatus" shipment_status NOT NULL');
    await db.exec(sql); await db.exec(await readFile(resolve('../../packages/database/sql/002-create-gps-locations.sql'), 'utf8'));
    await db.exec(await readFile(resolve('../../packages/database/sql/003-auto-dispatch.sql'), 'utf8'));
    await db.exec(await readFile(resolve('../../packages/database/sql/005-manual-dispatch-offers.sql'), 'utf8'));
    const execute = async (text: string, values: unknown[] = []) => {
      if (failInsert && text.includes('INSERT INTO notifications')) { failInsert = false; throw new Error('private SQL failure'); }
      const result = await db.query(text, values);
      if (text === 'COMMIT' && loseCommit) { loseCommit = false; throw new Error('Lost commit response'); }
      return result;
    };
    const acquire = async () => { const previous = releaseTail; let release!: () => void; releaseTail = new Promise<void>(resolve => { release = resolve; }); await previous; return release; };
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(USER_DATABASE).useValue({
      query: async (text: string, values: unknown[]) => { const release = await acquire(); try { return await execute(text, values); } finally { release(); } },
      connect: async () => { const release = await acquire(); return { query: execute, release }; }, end: async () => {},
    }).overrideProvider(FIREBASE_AUTH).useValue({ verifyIdToken: async (token: string) => {
      if (!accounts[token]) throw new Error('Invalid token'); return { uid: token, role: accounts[token][1] };
    }, getUser: async (token: string) => ({ disabled: false, customClaims: { role: accounts[token][1] } }) })
      .overrideProvider(AUTO_DISPATCH_RUNTIME).useValue(true).compile();
    app = module.createNestApplication({ logger: false }); configureApp(app); await app.listen(0, '127.0.0.1');
    app.get(AutoDispatchService).onModuleDestroy(); base = await app.getUrl() + '/v1';
  }, 30000);
  beforeEach(async () => {
    failInsert = false; loseCommit = false; await db.exec('TRUNCATE users CASCADE');
    for (const [name, [n, role]] of Object.entries(accounts)) await db.query('INSERT INTO users(id,"firebaseUid",email,name,role) VALUES ($1,$2,$3,$2,$4)', [uid(n),name,name+'@dispatch.test',role]);
    await db.exec('INSERT INTO auto_dispatch_policy (id) VALUES (true)');
  });
  afterAll(async () => { await app?.close(); await db?.close(); });
  // Arrange an enabled policy without starting a scan; each test controls when its transaction runs.
  const enable = () => app.get(AutoDispatchRepository).setPolicy(uid(2), true);
  const run = () => call('/admin/auto-dispatch/runs', 'admin', 'POST', {});
  async function order(n = 1, lat = 21) {
    await db.query(`INSERT INTO shipments (id,"trackingCode","senderId",status,"pickupAddress","pickupLat","pickupLng","deliveryAddress","deliveryLat","deliveryLng","recipientName","recipientPhone","createdAt","updatedAt")
      VALUES ($1,$2,$3,'CREATED','Pickup address',$4,105,'Delivery address',21.1,105.1,'Recipient','0900000000',clock_timestamp(),clock_timestamp())`, [sid(n),'PF20261204'+String(n).padStart(6,'0'),uid(1),lat]);
  }
  async function ready(name = 'near', lat = 21.001, age = 0) {
    await call('/driver/dispatch-availability', name, 'PATCH', { mode: 'AUTO', sharingLocation: true });
    await db.query(`INSERT INTO current_locations ("driverId",lat,lng,"clientTimestamp","receivedAt","eventId")
      VALUES ($1,$2,105,clock_timestamp()-$3*interval '1 second',clock_timestamp(),$4)
      ON CONFLICT ("driverId") DO UPDATE SET lat=EXCLUDED.lat,"clientTimestamp"=EXCLUDED."clientTimestamp","receivedAt"=EXCLUDED."receivedAt"`, [uid(accounts[name][0]),lat,age,'evt-fixture']);
  }
  const manual = (n: number, driverId = uid(3), token = 'admin') =>
    call('/shipments/' + sid(n) + '/assignment-offers', token, 'POST', { driverId });
  const driverOffers = (view: 'pending' | 'history', token = 'near') =>
    call('/driver/dispatch-availability/offers?view=' + view, token);
  const reply = (offerId: string, accept: boolean, token = 'near') =>
    call('/driver/dispatch-availability/offers/' + offerId + '/response', token, 'POST', { accept });

  it('keeps manual offers separate from shipment assignment until the addressed driver accepts', async () => {
    await order();
    expect((await manual(1, uid(3), 'near')).status).toBe(403);
    expect((await manual(1, uid(1))).status).toBe(400);
    const sent = await manual(1); expect(sent.status).toBe(200);
    const offer = await sent.json();
    expect(await (await manual(1)).json()).toEqual(offer);
    expect((await db.query(`SELECT extract(epoch FROM "expiresAt"-"createdAt")::int AS seconds FROM auto_dispatch_offers`))
      .rows).toEqual([{ seconds: 30 }]);
    expect((await db.query('SELECT status,"driverId" FROM shipments')).rows).toEqual([{ status: 'CREATED', driverId: null }]);
    expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(0);
    expect((await (await driverOffers('pending', 'far')).json()).data).toEqual([]);
    expect((await (await driverOffers('pending')).json()).data).toMatchObject([{ offerId: offer.offerId, status: 'PENDING' }]);
    expect((await reply(offer.offerId, true, 'far')).status).toBe(404);
    expect((await call('/shipments/' + sid(1) + '/pickup', 'near', 'POST')).status).toBe(403);
    failInsert = true;
    expect((await reply(offer.offerId, true)).status).toBe(503);
    expect((await (await driverOffers('pending')).json()).data).toMatchObject([{ offerId: offer.offerId, status: 'PENDING' }]);
    expect((await reply(offer.offerId, true)).status).toBe(200);
    expect((await reply(offer.offerId, true)).status).toBe(200);
    expect((await reply(offer.offerId, false)).status).toBe(409);
    expect((await (await driverOffers('pending')).json()).data).toEqual([]);
    expect((await (await call('/shipments?driverView=active', 'near')).json()).data).toMatchObject([{ id: sid(1) }]);
    expect((await call('/shipments/' + sid(1) + '/pickup', 'near', 'POST')).status).toBe(200);
    expect((await db.query("SELECT * FROM notifications WHERE kind='ASSIGNED'")).rows).toHaveLength(1);
  });

  it('records refusal and treats expired manual offers as closed even while automatic dispatch is paused', async () => {
    await order(); await order(2);
    const rejected = await (await manual(1)).json();
    const expired = await (await manual(2)).json();
    expect((await reply(rejected.offerId, false)).status).toBe(200);
    await db.query(`UPDATE auto_dispatch_offers SET "expiresAt"=clock_timestamp() WHERE id=$1`, [expired.offerId]);
    expect((await reply(expired.offerId, true)).status).toBe(409);
    const history = await (await driverOffers('history')).json();
    expect(history.data).toEqual(expect.arrayContaining([
      expect.objectContaining({ offerId: rejected.offerId, status: 'REJECTED', pickupAddress: null }),
      expect.objectContaining({ offerId: expired.offerId, status: 'EXPIRED', dropoffAddress: null }),
    ]));
    expect((await (await driverOffers('history', 'far')).json()).data).toEqual([]);
    expect((await db.query("SELECT id FROM shipments WHERE status='CREATED'")).rows).toHaveLength(2);
    const replacement = await (await manual(2, uid(4))).json();
    expect(replacement.offerId).not.toBe(expired.offerId);
    expect((await reply(replacement.offerId, true, 'far')).status).toBe(200);
  });

  it('keeps the existing driver during a transfer and prevents acceptance after pickup', async () => {
    await order();
    const initial = await (await manual(1)).json();
    expect((await reply(initial.offerId, true)).status).toBe(200);
    const transfer = await (await manual(1, uid(4))).json();
    expect((await db.query('SELECT "driverId" FROM shipments')).rows).toEqual([{ driverId: uid(3) }]);
    expect((await call('/shipments/' + sid(1) + '/pickup', 'near', 'POST')).status).toBe(200);
    expect((await reply(transfer.offerId, true, 'far')).status).toBe(409);
    expect((await (await driverOffers('history', 'far')).json()).data).toMatchObject([{ offerId: transfer.offerId, status: 'CANCELLED' }]);
  });
  it('defaults off and only Admin may change policy or run dispatch', async () => {
    const response = await call('/admin/auto-dispatch'); expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ enabled: false, runtimeEnabled: true, rules: { radiusMeters: 5000, maxActiveShipments: 3, gpsMaxAgeSeconds: 30 } });
    expect((await call('/admin/auto-dispatch', 'customer')).status).toBe(403);
    expect((await call('/admin/auto-dispatch/runs', 'near', 'POST', {})).status).toBe(403);
    await order(); await ready(); expect((await (await run()).json()).status).toBe('DISABLED');
    expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0]).toMatchObject({ status: 'CREATED' });
  });
  it('previews without writes and atomically assigns the nearest eligible driver with event, notification and decision audit', async () => {
    await order(); await ready('near'); await ready('far',21.02); await enable();
    const preview = await call('/admin/auto-dispatch/shipments/'+sid(1)+'/candidates'); expect(preview.status).toBe(200);
    expect((await preview.json()).candidates[0]).toMatchObject({ driverId: uid(3), activeShipmentCount: 0 });
    expect((await db.query('SELECT * FROM auto_dispatch_decisions')).rows).toHaveLength(0);
    const response = await run(); expect(response.status).toBe(200);
    expect((await response.json()).assigned[0]).toMatchObject({ shipmentId: sid(1), driverId: uid(3) });
    expect((await db.query('SELECT status,"driverId" FROM shipments')).rows[0]).toEqual({ status: 'ASSIGNED', driverId: uid(3) });
    expect((await db.query('SELECT * FROM shipment_status_events')).rows).toHaveLength(1);
    expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(1);
    expect((await db.query('SELECT "algorithmVersion" FROM auto_dispatch_decisions')).rows).toEqual([{ algorithmVersion: 'DISTANCE_V1' }]);
    expect((await (await run()).json()).assigned).toEqual([]);
    expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(1);
  });
  it('enforces capacity across a batch and duplicate concurrent HTTP runs', async () => {
    for (let n=1;n<=7;n++) await order(n); await ready(); await enable();
    const responses = await Promise.all([run(),run()]); expect(responses.every(r=>r.status===200)).toBe(true);
    expect((await db.query("SELECT * FROM shipments WHERE status='ASSIGNED'")).rows).toHaveLength(3);
    expect((await db.query('SELECT * FROM auto_dispatch_decisions')).rows).toHaveLength(3);
  });
  it.each(['stale','far','not-ready','expired','future'])('leaves orders CREATED when driver is %s', async mode => {
    await order(); await ready('near', mode==='far'?22:21.001,mode==='stale'?31:0); await enable();
    if (mode==='not-ready') await call('/driver/dispatch-availability','near','PATCH',{mode:'PAUSED',sharingLocation:true});
    if (mode==='expired') await db.exec("UPDATE driver_dispatch_availability SET \"expiresAt\"=clock_timestamp()-interval '1 second'");
    if (mode==='future') await db.exec("UPDATE current_locations SET \"clientTimestamp\"=clock_timestamp()+interval '1 second'");
    const result=await (await run()).json(); expect(result.assigned).toEqual([]); expect(result.waiting).toBe(1);
    expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0]).toEqual({status:'CREATED'});
  });
  it('revisits waiting orders after fresh GPS arrives', async () => {
    await order(); await enable(); expect((await (await run()).json()).assigned).toEqual([]);
    await ready(); expect((await (await run()).json()).assigned).toHaveLength(1);
  });
  it('rotates past a full page of unserviceable orders instead of starving later eligible orders', async () => {
    for (let n=1;n<=20;n++) await order(n,23); await order(21); await ready(); await enable();
    expect((await (await run()).json()).assigned).toHaveLength(0);
    expect((await (await run()).json()).assigned[0].shipmentId).toBe(sid(21));
  });
  it('rolls every assignment write back when notification storage fails', async () => {
    await order(); await ready(); await enable(); failInsert=true;
    const response=await run(); expect(response.status).toBe(503); expect(await response.text()).not.toContain('private');
    expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0]).toEqual({status:'CREATED'});
    expect((await db.query('SELECT * FROM shipment_status_events')).rows).toHaveLength(0);
    expect((await db.query('SELECT * FROM auto_dispatch_decisions')).rows).toHaveLength(0);
    expect((await (await run()).json()).assigned).toHaveLength(1);
  });
  it('does not duplicate or reassign after a lost commit response', async () => {
    await order(); await ready(); await enable(); loseCommit=true;
    expect((await run()).status).toBe(503); expect((await run()).status).toBe(200);
    expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(1);
  });
  it('preserves manual Admin override and never reassigns an assigned or picked-up order automatically', async () => {
    await order(); await ready(); await ready('far',21.02); await enable(); await run();
    expect((await call('/shipments/'+sid(1)+'/assign','admin','POST',{driverId:uid(4)})).status).toBe(200);
    await run(); expect((await db.query('SELECT "driverId" FROM shipments')).rows[0]).toEqual({driverId:uid(4)});
    expect((await call('/shipments/'+sid(1)+'/pickup','far','POST',{})).status).toBe(200);
    await run(); expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0]).toEqual({status:'PICKED_UP'});
  });
  it('keeps create idempotency response stable while automatically assigning after commit', async () => {
    await ready(); await enable(); const key='01900000-0000-4000-8000-000000000001';
    const payload={pickupAddress:'Pickup address',pickupLocation:{lat:21,lng:105},dropoffAddress:'Delivery address',dropoffLocation:{lat:21.1,lng:105.1},recipientName:'Recipient',recipientPhone:'0900000000'};
    const create=()=>fetch(base+'/shipments',{method:'POST',headers:{Authorization:'Bearer customer','Content-Type':'application/json','Idempotency-Key':key},body:JSON.stringify(payload)});
    const first=await create(); expect(first.status).toBe(201); const result=await first.json(); expect(result.status).toBe('CREATED');
    const second=await create(); expect(second.status).toBe(201); expect(await second.json()).toEqual(result);
    expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0]).toEqual({status:'ASSIGNED'});
    expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(2);
  });
  it.each([{enabled:'true'},{enabled:true,driverId:uid(3)},null,[]])('rejects policy body overrides %j', async body => {
    expect((await call('/admin/auto-dispatch','admin','PATCH',body)).status).toBe(400);
  });
  it('restricts availability to the authenticated Driver and refuses identity overrides', async () => {
    expect((await call('/driver/dispatch-availability','customer','PATCH',{mode:'AUTO',sharingLocation:true})).status).toBe(403);
    expect((await call('/driver/dispatch-availability','near','PATCH',{mode:'AUTO',sharingLocation:true,driverId:uid(4)})).status).toBe(400);
    await ready(); expect((await (await call('/driver/dispatch-availability','far')).json()).available).toBe(false);
  });
  const mode = (value: string, sharingLocation = true) => call('/driver/dispatch-availability','near','PATCH',{mode:value,sharingLocation});
  const response = (id: string, accept: boolean, token = 'near') => call('/driver/dispatch-availability/offers/'+id+'/response',token,'POST',{accept});
  async function proposal() {
    await order(); await ready(); await mode('CONFIRM'); await enable();
    const result = await (await run()).json(); expect(result.offered).toHaveLength(1); return result.offered[0].offerId as string;
  }
  it('uses the same offer and decision records for automatic acceptance', async () => {
    await order(); await ready(); await enable(); await run();
    expect((await db.query('SELECT status,"responseSource" FROM auto_dispatch_offers')).rows).toEqual([{status:'ACCEPTED',responseSource:'AUTO'}]);
  });
  it('starts the first scan when Admin enables the single automatic dispatch switch', async () => {
    await order(); await ready();
    const result = await call('/admin/auto-dispatch','admin','PATCH',{enabled:true});
    expect(result.status).toBe(200); expect((await result.json()).enabled).toBe(true);
    expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0].status).toBe('ASSIGNED');
  });
  it('reserves without assigning or notifying, accepts once and replays the same response', async () => {
    const id = await proposal();
    expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0].status).toBe('CREATED');
    expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(0);
    expect((await (await call('/admin/auto-dispatch/offers')).json()).data[0].offerId).toBe(id);
    expect((await (await call('/driver/dispatch-availability/offers','far')).json()).data).toEqual([]);
    expect((await response(id,true,'far')).status).toBe(404);
    expect((await response(id,true)).status).toBe(200); expect((await response(id,true)).status).toBe(200);
    expect((await db.query('SELECT status,"responseSource" FROM auto_dispatch_offers')).rows).toEqual([{status:'ACCEPTED',responseSource:'DRIVER'}]);
    expect((await db.query('SELECT * FROM notifications')).rows).toHaveLength(1);
    expect((await response(id,false)).status).toBe(409);
  });
  it('tries another driver after rejection without changing the waiting shipment', async () => {
    const id = await proposal(); expect((await response(id,false)).status).toBe(200); expect((await response(id,false)).status).toBe(200);
    await ready('far',21.02); const result=await (await run()).json(); expect(result.assigned[0].driverId).toBe(uid(4));
    expect((await db.query('SELECT * FROM auto_dispatch_decisions')).rows).toHaveLength(1);
  });
  it('rejects expired responses and frees the reservation for another driver on the next scan', async () => {
    const id = await proposal(); await db.exec(`UPDATE auto_dispatch_offers SET "expiresAt"=clock_timestamp()-interval '1 second'`);
    expect((await response(id,true)).status).toBe(409); await ready('far',21.02);
    expect((await (await run()).json()).assigned[0].driverId).toBe(uid(4));
    expect((await db.query<{status:string}>('SELECT status FROM auto_dispatch_offers WHERE id=$1',[id])).rows[0].status).toBe('EXPIRED');
  });
  it.each([['PAUSED',true],['AUTO',false],['CONFIRM',false]])('immediately excludes %s with location sharing %s even with fresh GPS', async (value, sharing) => {
    await order(); await ready(); await enable(); await mode(value as string,sharing as boolean);
    expect((await (await run()).json()).assigned).toEqual([]);
  });
  it('does not accept a proposal after GPS sharing is disabled or capacity is filled manually', async () => {
    const id=await proposal(); await mode('CONFIRM',false); expect((await response(id,true)).status).toBe(409);
    await mode('CONFIRM');
    for (let n=2;n<=4;n++) { await order(n); await db.query(`UPDATE shipments SET status='ASSIGNED',"driverId"=$2 WHERE id=$1`,[sid(n),uid(3)]); }
    expect((await response(id,true)).status).toBe(409);
    expect((await db.query<{status:string}>('SELECT status FROM shipments WHERE id=$1',[sid(1)])).rows[0].status).toBe('CREATED');
  });
  it('cancels pending offers when Admin disables dispatch', async () => {
    const id=await proposal(); await call('/admin/auto-dispatch','admin','PATCH',{enabled:false});
    expect((await response(id,true)).status).toBe(409);
    expect((await db.query<{status:string}>('SELECT status FROM auto_dispatch_offers')).rows[0].status).toBe('CANCELLED');
  });
  it('preserves manual assignment over a pending proposal', async () => {
    const id=await proposal();
    expect((await call('/shipments/'+sid(1)+'/assign','admin','POST',{driverId:uid(4)})).status).toBe(200);
    expect((await response(id,true)).status).toBe(409);
    expect((await (await call('/admin/auto-dispatch/offers')).json()).data).toEqual([]);
  });
  it('rolls back acceptance and keeps the proposal pending if notification persistence fails', async () => {
    const id=await proposal(); failInsert=true; expect((await response(id,true)).status).toBe(503);
    expect((await db.query<{status:string}>('SELECT status FROM auto_dispatch_offers')).rows[0].status).toBe('PENDING');
    expect((await db.query<{status:string}>('SELECT status FROM shipments')).rows[0].status).toBe('CREATED');
    expect((await response(id,true)).status).toBe(200);
  });
  it('searches driver pending and history offers by partial code, addresses, and recipient name without leaking other drivers', async () => {
    await db.query(`INSERT INTO shipments (id,"trackingCode","senderId",status,"pickupAddress","pickupLat","pickupLng","deliveryAddress","deliveryLat","deliveryLng","recipientName","recipientPhone","createdAt","updatedAt")
      VALUES ($1,'PF20261204XYZ789',$2,'CREATED','12 Đường Số 7, Cầu Giấy',21,105,'18 Phố Bạch Mai, Hai Bà Trưng',21.1,105.1,'Nguyễn Thị Ánh','0900000000',clock_timestamp(),clock_timestamp())`,
    [sid(10), uid(1)]);
    const pending = await (await manual(10, uid(3))).json();
    await db.query(`INSERT INTO shipments (id,"trackingCode","senderId",status,"pickupAddress","pickupLat","pickupLng","deliveryAddress","deliveryLat","deliveryLng","recipientName","recipientPhone","createdAt","updatedAt")
      VALUES ($1,'PF20261204QRS456',$2,'CREATED','99 Láng Hạ',21,105,'55 Kim Mã',21.1,105.1,'Trần Văn Bình','0900000000',clock_timestamp(),clock_timestamp())`,
    [sid(11), uid(1)]);
    const rejected = await (await manual(11, uid(3))).json();
    expect((await reply(rejected.offerId, false)).status).toBe(200);

    for (const keyword of ['xyz789', 'duong so 7', 'PHỐ BẠCH MAI', 'thi anh']) {
      const res = await call('/driver/dispatch-availability/offers/search?view=pending', 'near', 'POST', { search: keyword });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({ data: [{ offerId: pending.offerId, trackingNumber: 'PF20261204XYZ789' }], nextCursor: null });
    }
    const farRes = await call('/driver/dispatch-availability/offers/search?view=pending', 'far', 'POST', { search: 'thi anh' });
    expect(farRes.status).toBe(200);
    expect((await farRes.json()).data).toEqual([]);

    for (const keyword of ['qrs456', 'lang ha', 'kim ma', 'van binh']) {
      const res = await call('/driver/dispatch-availability/offers/search?view=history', 'near', 'POST', { search: keyword });
      expect(res.status).toBe(200);
      expect(await res.json()).toMatchObject({
        data: [{ offerId: rejected.offerId, status: 'REJECTED', pickupAddress: null, dropoffAddress: null }],
        nextCursor: null,
      });
    }
    expect((await call('/driver/dispatch-availability/offers/search?view=pending', 'customer', 'POST', { search: 'anh' })).status).toBe(403);
    expect((await call('/driver/dispatch-availability/offers/search?view=pending', 'near', 'POST', { search: '   ' })).status).toBe(400);
    expect((await call('/driver/dispatch-availability/offers/search?view=pending&search=anh', 'near', 'POST', { search: 'anh' })).status).toBe(400);
  });
});
