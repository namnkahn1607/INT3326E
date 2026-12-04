import 'reflect-metadata';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PGlite } from '@electric-sql/pglite';
import sharp from 'sharp';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from '../../app.module';
import { configureApp } from '../../config/app.config';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { USER_DATABASE } from '../users/user-database.provider';
import { DRIVER_SINGLE_SESSION_ENABLED } from '../driver-sessions/driver-sessions.service';

const userId=(n: number)=>'usr_01ARZ3NDEKTSV4RRFFQ69G5FA'+n;
const shipmentId='sh_01ARZ3NDEKTSV4RRFFQ69G5FAV';
const accounts: Record<string,{id:string;role:string}>={
  admin:{id:userId(0),role:'ADMIN'},customer:{id:userId(1),role:'CUSTOMER'},
  driver:{id:userId(2),role:'DRIVER'},otherDriver:{id:userId(3),role:'DRIVER'},otherCustomer:{id:userId(4),role:'CUSTOMER'},
};
describe('Driver trust with single-session ownership: real Nest HTTP and PostgreSQL WASM, Firebase fixture',()=>{
  let app: INestApplication, base: string, db: PGlite, photo: Buffer, otherPhoto: Buffer;
  const disabled=new Set<string>(), updateUser=vi.fn(), revoke=vi.fn();
  const credentials=(token: string): Record<string,string>=>accounts[token]?.role==='DRIVER'?{'X-Driver-Session':(token==='driver'?'a':'b').repeat(64)}:{};
  const request=(path: string,token='admin',method='GET',body?: unknown)=>fetch(base+path,{method,
    headers:{...(token?{Authorization:'Bearer '+token}:{}),...credentials(token),...(body===undefined?{}:{'Content-Type':'application/json'})},
    ...(body===undefined?{}:{body:JSON.stringify(body)})});
  async function upload(path: string,token='driver',bytes=photo,type='image/jpeg') {
    const form=new FormData(); form.set('file',new Blob([new Uint8Array(bytes)],{type}),'photo.jpg');
    return fetch(base+path,{method:path.endsWith('avatar-submissions')?'POST':'PUT',headers:{Authorization:'Bearer '+token,...credentials(token)},body:form});
  }
  async function approve(token='driver',bytes=photo) {
    const response=await upload('/drivers/me/avatar-submissions',token,bytes); expect(response.status).toBe(201);
    const value=await response.json();
    expect((await request(`/admin/driver-trust/avatar-submissions/${value.id}/review`,'admin','POST',{decision:'APPROVED'})).status).toBe(200);
    return value.id as string;
  }
  async function assign(token='driver') {
    const response=await request(`/shipments/${shipmentId}/assign`,'admin','POST',{driverId:accounts[token].id});
    expect(response.status).toBe(200);
  }
  async function summary(token='driver') { return (await request(`/shipments/${shipmentId}/evidence`,token)).json(); }
  async function pickup() {
    for (const kind of ['PICKUP_SELFIE','PICKUP_PARCEL']) expect((await upload(`/shipments/${shipmentId}/evidence/${kind}`)).status).toBe(200);
    const response=await request(`/shipments/${shipmentId}/pickup`,'driver','POST'); expect(response.status).toBe(200);
  }
  beforeAll(async()=>{
    vi.stubEnv('DRIVER_TRUST_ENABLED','true');
    db=new PGlite();
    for (const file of ['001-create-shipment.sql','002-create-gps-locations.sql','003-auto-dispatch.sql','005-manual-dispatch-offers.sql','005-driver-avatars.sql','006-driver-auth-sessions.sql','008-driver-trust.sql']) {
      await db.exec(await readFile(resolve('../../packages/database/sql',file),'utf8'));
    }
    photo=await sharp({create:{width:640,height:480,channels:3,background:'#bc351c'}}).jpeg().toBuffer();
    otherPhoto=await sharp({create:{width:640,height:480,channels:3,background:'#2148aa'}}).jpeg().toBuffer();
    const adapter={query:(sql:string,params: unknown[])=>db.query(sql,params),end:async()=>{},
      connect:async()=>({query:(sql:string,params:unknown[])=>db.query(sql,params),release:()=>{}})};
    const module=await Test.createTestingModule({imports:[AppModule]}).overrideProvider(USER_DATABASE).useValue(adapter)
      .overrideProvider(DRIVER_SINGLE_SESSION_ENABLED).useValue(true)
      .overrideProvider(FIREBASE_AUTH).useValue({
        verifyIdToken:async(token:string)=>{if (!accounts[token]) throw {code:'auth/invalid-id-token'}; return {uid:token,email:token+'@test.example',role:accounts[token].role};},
        getUser:async(uid:string)=>({uid,email:uid+'@test.example',disabled:disabled.has(uid),customClaims:{role:accounts[uid].role}}),
        updateUser,revokeRefreshTokens:revoke,
      }).compile();
    app=module.createNestApplication();configureApp(app);await app.listen(0,'127.0.0.1');base=await app.getUrl()+'/v1';
  },30_000);
  beforeEach(async()=>{
    disabled.clear();updateUser.mockReset().mockImplementation(async(uid:string,fields:{disabled:boolean})=>{if(fields.disabled)disabled.add(uid);else disabled.delete(uid);return {uid,...fields};});revoke.mockReset().mockResolvedValue(undefined);
    await db.exec('TRUNCATE users CASCADE');await db.exec('INSERT INTO auto_dispatch_policy (id) VALUES (true)');
    for (const [uid,account] of Object.entries(accounts)) await db.query('INSERT INTO users (id,"firebaseUid",email,name,role) VALUES ($1,$2,$3,$4,$5)',[account.id,uid,uid+'@test.example',uid,account.role]);
    for (const [uid,account] of Object.entries(accounts)) if(account.role==='DRIVER') expect((await request('/auth/driver-session',uid,'POST',{})).status).toBe(200);
    await db.query(`INSERT INTO shipments (id,"trackingCode","senderId",status,"pickupAddress","pickupLat","pickupLng","deliveryAddress","deliveryLat","deliveryLng","recipientName","recipientPhone","createdAt","updatedAt")
      VALUES ($1,'PF20261204000001',$2,'CREATED','144 Xuân Thủy',21,105,'Điểm giao Hà Nội',21.01,105.01,'Người nhận','0900000000',clock_timestamp(),clock_timestamp())`,[shipmentId,userId(1)]);
  });
  afterAll(async()=>{await app?.close();await db?.close();vi.unstubAllEnvs();});

  it('protects configuration while keeping public health public',async()=>{
    expect((await request('/driver-trust/config','')).status).toBe(401);
    expect(await (await request('/driver-trust/config','customer')).json()).toEqual({enabled:true});
    expect((await fetch(base.slice(0,-3)+'/health',{headers:{Authorization:'Bearer invalid'}})).status).toBe(200);
  });
  it('requires the active Driver session for avatar review without restricting Admin review',async()=>{
    const pending=await upload('/drivers/me/avatar-submissions');expect(pending.status).toBe(201);
    const rejected=await fetch(base+'/drivers/me/avatar-review',{headers:{Authorization:'Bearer driver','X-Driver-Session':'c'.repeat(64)}});
    expect(rejected.status).toBe(401);
    expect((await request('/admin/driver-trust/avatar-submissions')).status).toBe(200);
  });
  it('rejects nested or array-valued commands before they can reach SQL',async()=>{
    const pending=await (await upload('/drivers/me/avatar-submissions')).json();
    const review=`/admin/driver-trust/avatar-submissions/${pending.id}/review`;
    expect((await request(review,'admin','POST',{decision:['APPROVED']})).status).toBe(400);
    expect((await request(review,'admin','POST',{decision:'APPROVED',reason:{note:'Không hợp lệ'}})).status).toBe(400);
    expect((await (await request('/drivers/me/avatar-review','driver')).json()).pending.id).toBe(pending.id);
  });
  it('queues an avatar and blocks the legacy direct-update bypass',async()=>{
    const response=await upload('/drivers/me/avatar-submissions');expect(response.status).toBe(201);
    const value=await response.json();expect(value.status).toBe('PENDING');
    expect((await request('/drivers/me/avatar','driver')).status).toBe(404);
    expect((await upload('/drivers/me/avatar')).status).toBe(409);
    expect((await request(`/driver-trust/avatars/${value.id}/content`,'otherDriver')).status).toBe(404);
    expect((await request(`/driver-trust/avatars/${value.id}/content`,'customer')).status).toBe(404);
  });
  it('only Admin approves and a replacement keeps the approved image while pending',async()=>{
    const approvedId=await approve();
    const before=await (await request('/drivers/me/avatar','driver')).arrayBuffer();
    const pending=await (await upload('/drivers/me/avatar-submissions','driver',otherPhoto)).json();
    expect((await request(`/admin/driver-trust/avatar-submissions/${pending.id}/review`,'driver','POST',{decision:'APPROVED'})).status).toBe(403);
    const state=await (await request('/drivers/me/avatar-review','driver')).json();expect(state.approved.id).toBe(approvedId);expect(state.pending.id).toBe(pending.id);
    expect(Buffer.from(await (await request('/drivers/me/avatar','driver')).arrayBuffer())).toEqual(Buffer.from(before));
    expect((await request(`/admin/driver-trust/avatar-submissions/${pending.id}/review`,'admin','POST',{decision:'REJECTED'})).status).toBe(400);
    expect((await request(`/admin/driver-trust/avatar-submissions/${pending.id}/review`,'admin','POST',{decision:'REJECTED',reason:'Ảnh chưa rõ mặt'})).status).toBe(200);
    expect((await (await request('/drivers/me/avatar-review','driver')).json()).approved.id).toBe(approvedId);
  });
  it('rejects a stale approval after the Driver replaces a pending photo',async()=>{
    const first=await (await upload('/drivers/me/avatar-submissions')).json();
    const second=await (await upload('/drivers/me/avatar-submissions','driver',otherPhoto)).json();
    expect((await request(`/admin/driver-trust/avatar-submissions/${first.id}/review`,'admin','POST',{decision:'APPROVED'})).status).toBe(409);
    expect((await (await request('/drivers/me/avatar-review','driver')).json()).pending.id).toBe(second.id);
  });
  it('requires an approved avatar before assigning a new Driver and captures its exact version',async()=>{
    expect((await request(`/shipments/${shipmentId}/assign`,'admin','POST',{driverId:userId(2)})).status).toBe(409);
    const original=await approve();await assign();const current=await summary();expect(current.references[0].avatarSubmissionId).toBe(original);
    await approve('driver',otherPhoto);
    expect((await summary('customer')).references[0].avatarSubmissionId).toBe(original);
    expect((await request(`/driver-trust/avatars/${original}/content`,'customer')).status).toBe(200);
    expect((await request(`/driver-trust/avatars/${original}/content`,'otherCustomer')).status).toBe(404);
  });
  it('atomically requires two pickup photos and one delivery photo, with safe replay',async()=>{
    await approve();await assign();
    expect((await request(`/shipments/${shipmentId}/pickup`,'driver','POST')).status).toBe(409);
    expect((await db.query('SELECT status FROM shipments')).rows[0]).toEqual({status:'ASSIGNED'});
    await upload(`/shipments/${shipmentId}/evidence/PICKUP_SELFIE`);
    expect((await request(`/shipments/${shipmentId}/pickup`,'driver','POST')).status).toBe(409);
    await pickup();
    const before=(await db.query('SELECT id FROM shipment_status_events')).rows.length;
    expect((await request(`/shipments/${shipmentId}/pickup`,'driver','POST')).status).toBe(200);
    expect((await db.query('SELECT id FROM shipment_status_events')).rows.length).toBe(before);
    expect((await request(`/shipments/${shipmentId}/deliver`,'driver','POST',{})).status).toBe(409);
    expect((await upload(`/shipments/${shipmentId}/evidence/DELIVERY_PARCEL`)).status).toBe(200);
    expect((await request(`/shipments/${shipmentId}/deliver`,'driver','POST',{})).status).toBe(200);
    expect((await summary('customer')).evidence).toHaveLength(3);
  });
  it('hides draft photos from Customer and makes confirmed photos immutable',async()=>{
    await approve();await assign();const uploaded=await (await upload(`/shipments/${shipmentId}/evidence/PICKUP_SELFIE`)).json();
    expect((await summary('customer')).evidence).toHaveLength(0);
    expect((await request(`/shipments/${shipmentId}/evidence/${uploaded.id}/content`,'customer')).status).toBe(404);
    await pickup();
    const response=await request(`/shipments/${shipmentId}/evidence/${uploaded.id}/content`,'customer');
    expect(response.status).toBe(200);expect(response.headers.get('cache-control')).toContain('no-store');
    expect((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format).toBe('webp');
    expect((await upload(`/shipments/${shipmentId}/evidence/PICKUP_SELFIE`,'driver',otherPhoto)).status).toBe(409);
    expect((await request(`/shipments/${shipmentId}/evidence/${uploaded.id}/content`,'otherCustomer')).status).toBe(404);
  });
  it('does not reuse old assignment photos after reassignment or allow another Driver to upload',async()=>{
    await approve();await approve('otherDriver');await assign();await upload(`/shipments/${shipmentId}/evidence/PICKUP_SELFIE`);
    expect((await upload(`/shipments/${shipmentId}/evidence/PICKUP_PARCEL`,'otherDriver')).status).toBe(404);
    await assign('otherDriver');
    expect((await request(`/shipments/${shipmentId}/pickup`,'otherDriver','POST')).status).toBe(409);
    expect((await request(`/shipments/${shipmentId}/evidence`,'driver')).status).toBe(404);
  });
  it('rejects unsafe image content and wrong-stage uploads',async()=>{
    await approve();await assign();
    expect((await upload(`/shipments/${shipmentId}/evidence/PICKUP_SELFIE`,'driver',Buffer.from('<svg/>'),'image/svg+xml')).status).toBe(415);
    expect((await upload(`/shipments/${shipmentId}/evidence/PICKUP_SELFIE`,'driver',Buffer.from('not an image'))).status).toBe(400);
    expect((await upload(`/shipments/${shipmentId}/evidence/DELIVERY_PARCEL`)).status).toBe(409);
    expect((await upload(`/shipments/${shipmentId}/evidence/OTHER`)).status).toBe(400);
    const tiny=await sharp({create:{width:16,height:16,channels:3,background:'#fff'}}).jpeg().toBuffer();
    expect((await upload(`/shipments/${shipmentId}/evidence/PICKUP_SELFIE`,'driver',tiny)).status).toBe(400);
  });
  it('filters unapproved or suspended Drivers from automatic candidates and rejects manual invitations',async()=>{
    await approve('otherDriver');
    for (const driverId of [userId(2),userId(3)]) {
      await db.query(`INSERT INTO driver_dispatch_availability ("driverId",available,mode,"sharingLocation","expiresAt") VALUES ($1,true,'AUTO',true,clock_timestamp()+interval '45 seconds')`,[driverId]);
      await db.query(`INSERT INTO current_locations ("driverId",lat,lng,"clientTimestamp","receivedAt","eventId") VALUES ($1,21,105,clock_timestamp()-interval '1 second',clock_timestamp(),'trust-location')`,[driverId]);
    }
    const path=`/admin/auto-dispatch/shipments/${shipmentId}/candidates`;
    const candidates=await (await request(path)).json();
    expect(candidates.candidates.map((row:{driverId:string})=>row.driverId)).toEqual([userId(3)]);
    expect((await request(`/shipments/${shipmentId}/assignment-offers`,'admin','POST',{driverId:userId(2)})).status).toBe(409);
    await request(`/admin/driver-trust/drivers/${userId(3)}/access`,'admin','PATCH',{suspended:true,reason:'Đã xác minh, tạm khóa tài xế'});
    expect((await (await request(path)).json()).candidates).toEqual([]);
    expect((await request(`/shipments/${shipmentId}/assignment-offers`,'admin','POST',{driverId:userId(3)})).status).toBe(423);
  });
  it('creates only the owner Customer report against the recorded Driver without automatically locking',async()=>{
    await approve();await assign();const current=await summary();
    const body={referenceId:current.referenceId,description:'Người đến lấy hàng không giống ảnh đại diện.'};
    expect((await request(`/shipments/${shipmentId}/driver-reports`,'customer','POST',body)).status).toBe(409);
    await pickup();
    expect((await request(`/shipments/${shipmentId}/driver-reports`,'otherCustomer','POST',body)).status).toBe(404);
    expect((await request(`/shipments/${shipmentId}/driver-reports`,'driver','POST',body)).status).toBe(403);
    const created=await (await request(`/shipments/${shipmentId}/driver-reports`,'customer','POST',body)).json();
    const repeated=await (await request(`/shipments/${shipmentId}/driver-reports`,'customer','POST',body)).json();
    expect(repeated.id).toBe(created.id);expect(updateUser).not.toHaveBeenCalled();
    expect((await db.query('SELECT id FROM driver_reports')).rows).toHaveLength(1);
    expect((await request('/auth/me','driver')).status).toBe(200);
  });
  it('audits report resolution and prevents reopening a closed report',async()=>{
    await approve();await assign();await pickup();const current=await summary();
    const report=await (await request(`/shipments/${shipmentId}/driver-reports`,'customer','POST',{referenceId:current.referenceId,description:'Cần kiểm tra lại tài xế tới nhận hàng.'})).json();
    const path=`/admin/driver-trust/reports/${report.id}`;
    expect((await request(path,'customer','PATCH',{state:'RESOLVED',reason:'Đã xác minh'})).status).toBe(403);
    expect((await request(path,'admin','PATCH',{state:'IN_REVIEW',reason:'Đang liên hệ các bên'})).status).toBe(200);
    expect((await request(path,'admin','PATCH',{state:'DISMISSED',reason:'Đã đối chiếu và xác nhận đúng tài xế'})).status).toBe(200);
    expect((await request(path,'admin','PATCH',{state:'IN_REVIEW',reason:'Thử mở lại'})).status).toBe(409);
    expect((await db.query('SELECT * FROM driver_report_actions')).rows).toHaveLength(2);
  });
  it('blocks SQL access immediately even when Firebase sync fails, and keeps failed unlock blocked',async()=>{
    await approve();await assign();updateUser.mockRejectedValue({code:'auth/insufficient-permission',message:'private details'});
    const path=`/admin/driver-trust/drivers/${userId(2)}/access`;
    const locked=await (await request(path,'admin','PATCH',{suspended:true,reason:'Đã xác minh báo cáo khách hàng'})).json();
    expect(locked.access).toMatchObject({suspended:true,desiredSuspended:true,firebaseSynced:false});expect(locked.activeShipmentCount).toBe(1);
    expect((await request('/auth/me','driver')).status).toBe(423);
    expect((await db.query('SELECT "driverId" FROM driver_auth_sessions WHERE "driverId"=$1',[userId(2)])).rows).toHaveLength(0);
    const expired=await request('/driver/dispatch-availability','driver','PATCH',{mode:'AUTO',sharingLocation:true});
    expect(expired.status).toBe(401);expect((await expired.json()).code).toBe('DRIVER_SESSION_EXPIRED');
    const pending=await (await request(path,'admin','PATCH',{suspended:false,reason:'Đã giải quyết, đề nghị mở khóa'})).json();
    expect(pending.access).toMatchObject({suspended:true,desiredSuspended:false,firebaseSynced:false});
    updateUser.mockResolvedValue({disabled:false});
    const synced=await (await request(`/admin/driver-trust/drivers/${userId(2)}/access-sync`,'admin','POST',{})).json();
    expect(synced.access).toMatchObject({suspended:false,firebaseSynced:true});expect((await request('/auth/me','driver')).status).toBe(200);
    expect((await request('/drivers/me/avatar-review','driver')).status).toBe(401);
    expect((await request('/auth/driver-session','driver','POST',{})).status).toBe(200);
    expect((await request('/drivers/me/avatar-review','driver')).status).toBe(200);
  });
  it('disables Firebase and revokes sessions, while rejecting any attempt to lock an Admin',async()=>{
    const path=`/admin/driver-trust/drivers/${userId(2)}/access`;
    expect((await request(path,'customer','PATCH',{suspended:true,reason:'Không được phép'})).status).toBe(403);
    expect((await request(`/admin/driver-trust/drivers/${userId(0)}/access`,'admin','PATCH',{suspended:true,reason:'Không khóa Admin'})).status).toBe(404);
    expect((await request(path,'admin','PATCH',{suspended:true,reason:'Đã xác minh vi phạm'})).status).toBe(200);
    expect(updateUser).toHaveBeenCalledWith('driver',{disabled:true});expect(revoke).toHaveBeenCalledWith('driver');
    expect((await request('/auth/me','driver')).status).toBe(401);
  });
  it('hands over a picked-up order without rewinding status, requiring the new Driver receipt photos',async()=>{
    await approve();await approve('otherDriver');await assign();await pickup();
    await request(`/admin/driver-trust/drivers/${userId(2)}/access`,'admin','PATCH',{suspended:true,reason:'Tạm khóa để xử lý sự cố'});
    const path=`/admin/driver-trust/drivers/${userId(2)}/handovers`,body={shipmentId,driverId:userId(3),reason:'Đã tổ chức bàn giao kiện hàng'};
    const transferred=await request(path,'admin','POST',body);expect(transferred.status).toBe(200);expect((await transferred.json()).status).toBe('PICKED_UP');
    const count=(await db.query('SELECT id FROM shipment_status_events')).rows.length;
    expect((await request(path,'admin','POST',body)).status).toBe(200);expect((await db.query('SELECT id FROM shipment_status_events')).rows.length).toBe(count);
    expect((await summary('otherDriver')).receiptRequired).toBe(true);
    expect((await request(`/shipments/${shipmentId}/deliver`,'otherDriver','POST',{})).status).toBe(409);
    for (const kind of ['PICKUP_SELFIE','PICKUP_PARCEL']) expect((await upload(`/shipments/${shipmentId}/evidence/${kind}`,'otherDriver')).status).toBe(200);
    expect((await request(`/shipments/${shipmentId}/handover-receipt`,'otherDriver','POST',{})).status).toBe(200);
    await upload(`/shipments/${shipmentId}/evidence/DELIVERY_PARCEL`,'otherDriver');
    expect((await request(`/shipments/${shipmentId}/deliver`,'otherDriver','POST',{})).status).toBe(200);
    expect((await summary('customer')).references).toHaveLength(2);
  });
});
