import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import type { BusinessUser } from '../users/entities/user.entity';
import { DriverTrustStore, trustBody, trustCursor, trustId, trustPage, trustText } from './driver-trust.store';

@Injectable()
export class DriverReportsService {
  constructor(@Inject(DriverTrustStore) private readonly store: DriverTrustStore) {}
  create(actor: BusinessUser, shipmentId: string, input: unknown) {
    const body=trustBody(input,['referenceId','description']);
    const referenceId=trustId(String(body.referenceId)), description=trustText(body.description,10);
    return this.store.transaction(async client=>{
      await this.store.order(client,actor,shipmentId,true);
      const reference=await client.query(`SELECT r.id FROM shipment_driver_references r WHERE r.id=$1 AND r."shipmentId"=$2
        AND EXISTS (SELECT 1 FROM shipment_evidence e WHERE e."referenceId"=r.id AND e.kind='PICKUP_SELFIE' AND e."sealedAt" IS NOT NULL)`,[referenceId,shipmentId]);
      if (!reference.rows[0]) throw new ApiProblem(409,'EVIDENCE_NOT_READY','Chưa có ảnh lấy hàng để gửi báo cáo đối chiếu');
      const existing=await client.query(`SELECT * FROM driver_reports WHERE "referenceId"=$1 AND "customerId"=$2 AND state IN ('OPEN','IN_REVIEW')`,[referenceId,actor.id]);
      if (existing.rows[0]) return existing.rows[0];
      const result=await client.query(`INSERT INTO driver_reports (id,"referenceId","customerId",description)
        VALUES ($1,$2,$3,$4) RETURNING *`,[randomUUID(),referenceId,actor.id,description]);
      return result.rows[0];
    });
  }
  async list(state: string, cursor?: string) {
    if (!['OPEN','IN_REVIEW','RESOLVED','DISMISSED'].includes(state)) throw new ApiProblem(400,'VALIDATION_ERROR','Bộ lọc báo cáo không hợp lệ');
    const [at,id]=trustCursor(cursor);
    const result=await this.store.query(`SELECT p.*,r."shipmentId",r."driverId",r."avatarSubmissionId",s."trackingCode" AS "trackingNumber",u.name AS "driverName",c.name AS "customerName"
      FROM driver_reports p JOIN shipment_driver_references r ON r.id=p."referenceId" JOIN shipments s ON s.id=r."shipmentId"
      JOIN users u ON u.id=r."driverId" JOIN users c ON c.id=p."customerId"
      WHERE p.state=$1 AND ($2::timestamptz IS NULL OR (p."createdAt",p.id)<($2::timestamptz,$3::uuid))
      ORDER BY p."createdAt" DESC,p.id DESC LIMIT 21`,[state,at,id]);
    return trustPage(result.rows as {id:string;createdAt:Date}[]);
  }
  async detail(id: string) {
    trustId(id);
    const result=await this.store.query(`SELECT p.*,r."shipmentId",r."driverId",r."avatarSubmissionId",s."trackingCode" AS "trackingNumber",u.name AS "driverName",c.name AS "customerName"
      FROM driver_reports p JOIN shipment_driver_references r ON r.id=p."referenceId" JOIN shipments s ON s.id=r."shipmentId"
      JOIN users u ON u.id=r."driverId" JOIN users c ON c.id=p."customerId" WHERE p.id=$1`,[id]);
    const report=result.rows[0];
    if (!report) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy báo cáo');
    const reference=await this.store.query(`SELECT r.id,r."driverId",r."avatarSubmissionId",r."createdAt",r."receiptConfirmedAt",r.legacy,u.name AS "driverName"
      FROM shipment_driver_references r JOIN users u ON u.id=r."driverId" WHERE r.id=$1`,[report.referenceId]);
    const evidence=await this.store.query('SELECT id,"referenceId",kind,"uploadedAt","sealedAt" FROM shipment_evidence WHERE "referenceId"=$1 AND "sealedAt" IS NOT NULL ORDER BY "uploadedAt",id',[report.referenceId]);
    const history=await this.store.query(`SELECT a.id,a."fromState",a."toState",a.reason,a."createdAt",u.name AS "adminName"
      FROM driver_report_actions a JOIN users u ON u.id=a."actorUserId" WHERE a."reportId"=$1 ORDER BY a."createdAt",a.id LIMIT 100`,[id]);
    return {report,reference:reference.rows[0],evidence:evidence.rows,history:history.rows};
  }
  update(actorId: string, id: string, input: unknown) {
    trustId(id); const body=trustBody(input,['state','reason']);
    if (!['IN_REVIEW','RESOLVED','DISMISSED'].includes(String(body.state))) throw new ApiProblem(400,'VALIDATION_ERROR','Trạng thái xử lý không hợp lệ');
    const reason=trustText(body.reason);
    return this.store.transaction(async client=>{
      const result=await client.query('SELECT state FROM driver_reports WHERE id=$1 FOR UPDATE',[id]);
      if (!result.rows[0]) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy báo cáo');
      const previous=result.rows[0].state as string;
      if (previous===body.state) return (await client.query('SELECT * FROM driver_reports WHERE id=$1',[id])).rows[0];
      if (!['OPEN','IN_REVIEW'].includes(previous)) throw new ApiProblem(409,'REPORT_ALREADY_CLOSED','Báo cáo đã kết thúc xử lý');
      const updated=await client.query(`UPDATE driver_reports SET state=$2,resolution=$3,"reviewedByUserId"=$4,"updatedAt"=clock_timestamp() WHERE id=$1 RETURNING *`,[id,body.state,reason,actorId]);
      await client.query(`INSERT INTO driver_report_actions (id,"reportId","actorUserId","fromState","toState",reason) VALUES ($1,$2,$3,$4,$5,$6)`,[randomUUID(),id,actorId,previous,body.state,reason]);
      return updated.rows[0];
    });
  }
}
