import { randomUUID } from 'node:crypto';
import { Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { Auth } from 'firebase-admin/auth';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { FIREBASE_AUTH } from '../auth/providers/firebase-auth.provider';
import { DRIVER_SINGLE_SESSION_ENABLED } from '../driver-sessions/driver-sessions.service';
import { assertTrustedDriver, captureDriverReference } from './driver-trust.rules';
import { DriverTrustStore, trustBody, trustCursor, trustId, trustPage, trustText } from './driver-trust.store';

@Injectable()
export class DriverAccessService {
  private readonly logger=new Logger(DriverAccessService.name);
  constructor(@Inject(DriverTrustStore) private readonly store: DriverTrustStore,
    @Inject(DRIVER_SINGLE_SESSION_ENABLED) private readonly singleSession: boolean,
    @Inject(FIREBASE_AUTH) private readonly auth: Pick<Auth,'updateUser'|'revokeRefreshTokens'>) {}
  async eligible(cursor?: string) {
    const [at,id]=trustCursor(cursor,true);
    const result=await this.store.query(`SELECT u.id,u.name,u."createdAt" FROM users u WHERE u.role='DRIVER'
      AND NOT EXISTS (SELECT 1 FROM driver_restrictions r WHERE r."driverId"=u.id AND r.suspended)
      AND EXISTS (SELECT 1 FROM driver_avatars d JOIN driver_avatar_submissions a ON a.id=d."approvedSubmissionId" WHERE d."driverId"=u.id AND a.status='APPROVED')
      AND ($1::timestamptz IS NULL OR (u."createdAt",u.id)<($1::timestamptz,$2::text)) ORDER BY u."createdAt" DESC,u.id DESC LIMIT 21`,[at,id]);
    return trustPage(result.rows as {id:string;createdAt:Date}[]);
  }
  async details(driverId: string) {
    trustId(driverId,'driver');
    const driver=await this.store.query('SELECT id,name,email,phone FROM users WHERE id=$1 AND role=\'DRIVER\'',[driverId]);
    if (!driver.rows[0]) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy tài xế');
    const restriction=await this.store.query('SELECT * FROM driver_restrictions WHERE "driverId"=$1',[driverId]);
    const shipments=await this.store.query(`SELECT id,"trackingCode" AS "trackingNumber",status,count(*) OVER()::int AS total
      FROM shipments WHERE "driverId"=$1 AND status IN ('ASSIGNED','PICKED_UP') ORDER BY "createdAt",id LIMIT 20`,[driverId]);
    const history=await this.store.query(`SELECT a.id,a.suspended,a.reason,a."reportId",a."createdAt",u.name AS "adminName"
      FROM driver_access_actions a JOIN users u ON u.id=a."actorUserId" WHERE a."driverId"=$1 ORDER BY a."createdAt" DESC,a.id DESC LIMIT 20`,[driverId]);
    return {driver:driver.rows[0],access:restriction.rows[0]??{suspended:false,desiredSuspended:false,firebaseSynced:true,reason:null,updatedAt:null},
      activeShipmentCount:shipments.rows[0]?.total??0,activeShipments:shipments.rows.map(({total,...order})=>order),history:history.rows};
  }
  async set(actorId: string, driverId: string, input: unknown) {
    trustId(driverId,'driver'); const body=trustBody(input,['suspended','reason','reportId']);
    if (typeof body.suspended!=='boolean') throw new ApiProblem(400,'VALIDATION_ERROR','Chọn khóa hoặc mở khóa tài khoản');
    const reason=trustText(body.reason), reportId=body.reportId===undefined?null:trustId(String(body.reportId));
    await this.store.transaction(async client=>{
      const driver=await client.query('SELECT id FROM users WHERE id=$1 AND role=\'DRIVER\' FOR UPDATE',[driverId]);
      if (!driver.rows[0]) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy tài xế');
      if (reportId) {
        const report=await client.query(`SELECT p.id FROM driver_reports p JOIN shipment_driver_references r ON r.id=p."referenceId" WHERE p.id=$1 AND r."driverId"=$2`,[reportId,driverId]);
        if (!report.rows[0]) throw new ApiProblem(400,'VALIDATION_ERROR','Báo cáo không thuộc tài xế này');
      }
      // An unlock stays blocked until Firebase acknowledges it; an external failure cannot reopen access.
      await client.query(`INSERT INTO driver_restrictions ("driverId",suspended,"desiredSuspended","firebaseSynced",reason,"updatedByUserId") VALUES ($1,true,$2,false,$3,$4)
        ON CONFLICT ("driverId") DO UPDATE SET suspended=true,"desiredSuspended"=EXCLUDED."desiredSuspended","firebaseSynced"=false,
          reason=EXCLUDED.reason,"updatedByUserId"=EXCLUDED."updatedByUserId","updatedAt"=clock_timestamp()`,[driverId,body.suspended,reason,actorId]);
      await client.query(`INSERT INTO driver_access_actions (id,"driverId","actorUserId","reportId",suspended,reason) VALUES ($1,$2,$3,$4,$5,$6)`,[randomUUID(),driverId,actorId,reportId,body.suspended,reason]);
      // A revoked browser must not retain the single-login lease after an Admin unlock.
      if (this.singleSession) await client.query('DELETE FROM driver_auth_sessions WHERE "driverId"=$1',[driverId]);
    });
    let cleanupPending=false;
    try {
      await this.store.query(`UPDATE driver_dispatch_availability SET available=false,mode='PAUSED',"sharingLocation"=false,"expiresAt"=clock_timestamp() WHERE "driverId"=$1`,[driverId]);
      await this.store.query(`UPDATE auto_dispatch_offers SET status='CANCELLED',"resolvedAt"=clock_timestamp() WHERE "driverId"=$1 AND status='PENDING'`,[driverId]);
    } catch { cleanupPending=true; }
    await this.sync(driverId);
    return {...await this.details(driverId),cleanupPending};
  }
  async sync(driverId: string) {
    try {
      await this.store.transaction(async client=>{
        // This lock also serializes concurrent Admin lock/unlock requests across instances.
        const driver=await client.query('SELECT "firebaseUid" FROM users WHERE id=$1 AND role=\'DRIVER\' FOR UPDATE',[driverId]);
        const result=await client.query('SELECT "desiredSuspended" FROM driver_restrictions WHERE "driverId"=$1',[driverId]);
        if (!driver.rows[0]||!result.rows[0]) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy trạng thái khóa');
        const suspended=result.rows[0].desiredSuspended as boolean;
        try {
          await this.auth.updateUser(driver.rows[0].firebaseUid,{disabled:suspended});
          if (suspended) await this.auth.revokeRefreshTokens(driver.rows[0].firebaseUid);
        } catch (error) { logDependencyFailure(this.logger,'driver.trust',error); throw new ServiceUnavailableException(); }
        await client.query(`UPDATE driver_restrictions SET suspended=$2,"firebaseSynced"=true WHERE "driverId"=$1`,[driverId,suspended]);
      });
      return true;
    } catch { return false; }
  }
  async retrySync(driverId: string) { trustId(driverId,'driver'); await this.sync(driverId); return this.details(driverId); }
  transfer(actorId: string, oldDriverId: string, input: unknown) {
    trustId(oldDriverId,'driver'); const body=trustBody(input,['shipmentId','driverId','reason']);
    const shipmentId=trustId(String(body.shipmentId),'shipment'), driverId=trustId(String(body.driverId),'driver'), reason=trustText(body.reason);
    if (driverId===oldDriverId) throw new ApiProblem(400,'VALIDATION_ERROR','Chọn tài xế nhận bàn giao khác');
    return this.store.transaction(async client=>{
      const result=await client.query('SELECT id,"driverId","senderId","trackingCode",status FROM shipments WHERE id=$1 FOR UPDATE',[shipmentId]);
      const order=result.rows[0];
      if (!order) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy đơn hàng');
      if (!['ASSIGNED','PICKED_UP'].includes(order.status)) throw new ApiProblem(409,'INVALID_STATE_TRANSITION','Đơn đã kết thúc, không thể bàn giao');
      if (order.driverId===driverId) return {transferred:true,shipmentId,driverId,status:order.status};
      if (order.driverId!==oldDriverId) throw new ApiProblem(409,'HANDOVER_STALE','Tài xế của đơn đã thay đổi. Vui lòng tải lại');
      await client.query('SELECT id FROM users WHERE id=ANY($1::text[]) ORDER BY id FOR UPDATE',[[oldDriverId,driverId]]);
      const restriction=await client.query('SELECT suspended FROM driver_restrictions WHERE "driverId"=$1',[oldDriverId]);
      if (!restriction.rows[0]?.suspended) throw new ApiProblem(409,'DRIVER_NOT_SUSPENDED','Luồng bàn giao này dành cho tài xế đang bị khóa');
      await assertTrustedDriver(client,driverId,true);
      const at=new Date((await client.query('SELECT clock_timestamp() AS now')).rows[0].now).toISOString(), eventId=randomUUID();
      await client.query('UPDATE shipments SET "driverId"=$2,"updatedAt"=$3 WHERE id=$1',[shipmentId,driverId,at]);
      await client.query(`INSERT INTO shipment_status_events (id,"shipmentId",action,"fromStatus","toStatus","actorUserId","actorRole","previousDriverId","newDriverId",reason,"occurredAt")
        VALUES ($1,$2,'REASSIGNED',$3,$3,$4,'ADMIN',$5,$6,'Bàn giao theo điều phối',$7)`,[eventId,shipmentId,order.status,actorId,oldDriverId,driverId,at]);
      await captureDriverReference(client,shipmentId,driverId,eventId);
      await client.query(`INSERT INTO driver_handover_actions (id,"shipmentId","statusEventId","fromDriverId","toDriverId","actorUserId",reason) VALUES ($1,$2,$3,$4,$5,$6,$7)`,[randomUUID(),shipmentId,eventId,oldDriverId,driverId,actorId,reason]);
      await client.query(`INSERT INTO notifications (id,"customerId","shipmentId","statusEventId",kind,title,body,"createdAt")
        VALUES ($1,$2,$3,$4,'REASSIGNED','Đã điều phối bàn giao đơn hàng',$5,$6)`,[randomUUID(),order.senderId,shipmentId,eventId,`Đơn ${order.trackingCode} được chuyển sang tài xế tiếp nhận bàn giao.`,at]);
      return {transferred:true,shipmentId,driverId,status:order.status};
    });
  }
}
