import { createHash, randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import type { BusinessUser } from '../users/entities/user.entity';
import { assertTrustedDriver, currentDriverReference, EVIDENCE_KINDS, sealShipmentEvidence, type EvidenceKind } from './driver-trust.rules';
import { DriverTrustStore, trustCursor, trustId, trustPage } from './driver-trust.store';

@Injectable()
export class ShipmentEvidenceService {
  constructor(@Inject(DriverTrustStore) private readonly store: DriverTrustStore) {}
  async summary(actor: BusinessUser, shipmentId: string, cursor?: string) {
    const [at,id]=trustCursor(cursor);
    return this.store.transaction(async client=>{
      const order=await this.store.order(client,actor,shipmentId,actor.role==='DRIVER');
      const current=actor.role==='DRIVER'&&['ASSIGNED','PICKED_UP'].includes(order.status)
        ? await currentDriverReference(client,order) : null;
      const result=await client.query(`SELECT r.id,r."driverId",r."avatarSubmissionId",r."createdAt",r."receiptConfirmedAt",r.legacy,u.name AS "driverName"
        FROM shipment_driver_references r JOIN users u ON u.id=r."driverId" WHERE r."shipmentId"=$1
        AND ($2<>'DRIVER' OR r."driverId"=$3) AND ($4::timestamptz IS NULL OR (r."createdAt",r.id)<($4::timestamptz,$5::uuid))
        ORDER BY r."createdAt" DESC,r.id DESC LIMIT 21`,[shipmentId,actor.role,actor.id,at,id]);
      const page=trustPage(result.rows as {id:string;createdAt:Date}[]), ids=page.data.map(row=>row.id);
      const photos=await client.query(`SELECT id,"referenceId",kind,"uploadedAt","sealedAt" FROM shipment_evidence
        WHERE "referenceId"=ANY($1::uuid[]) AND ($2<>'CUSTOMER' OR "sealedAt" IS NOT NULL) ORDER BY "uploadedAt",id`,[ids,actor.role]);
      const reports=await client.query(`SELECT DISTINCT ON ("referenceId") id,"referenceId",state,description,resolution,"createdAt","updatedAt"
        FROM driver_reports WHERE "referenceId"=ANY($1::uuid[]) AND ($2='ADMIN' OR "customerId"=$3)
        ORDER BY "referenceId","createdAt" DESC,id DESC`,[ids,actor.role,actor.id]);
      const receiptRequired=order.status==='PICKED_UP'&&current!==null&&!current.receiptConfirmedAt;
      const requiredKinds: EvidenceKind[]=actor.role!=='DRIVER'?[]:order.status==='ASSIGNED'||receiptRequired
        ? ['PICKUP_SELFIE','PICKUP_PARCEL'] : order.status==='PICKED_UP'?['DELIVERY_PARCEL']:[];
      return {enabled:true,shipmentId,referenceId:current?.id??null,receiptRequired,requiredKinds,
        references:page.data,evidence:photos.rows,reports:reports.rows,nextCursor:page.nextCursor};
    });
  }
  async upload(actor: BusinessUser, shipmentId: string, kind: string, image: Buffer) {
    if (!EVIDENCE_KINDS.includes(kind as EvidenceKind)) throw new ApiProblem(400,'VALIDATION_ERROR','Loại ảnh minh chứng không hợp lệ');
    return this.store.transaction(async client=>{
      const order=await this.store.order(client,actor,shipmentId,true);
      await assertTrustedDriver(client,actor.id);
      if (!['ASSIGNED','PICKED_UP'].includes(order.status)) throw new ApiProblem(409,'INVALID_STATE_TRANSITION','Đơn không còn cho phép tải ảnh');
      const reference=await currentDriverReference(client,order);
      if (kind==='DELIVERY_PARCEL'&&order.status!=='PICKED_UP' || kind!=='DELIVERY_PARCEL'&&order.status==='PICKED_UP'&&reference.receiptConfirmedAt) {
        throw new ApiProblem(409,'EVIDENCE_FINALIZED','Bước này không còn cho phép thay ảnh');
      }
      const result=await client.query(`INSERT INTO shipment_evidence (id,"referenceId",kind,"imageData",sha256)
        VALUES ($1,$2,$3,$4,$5) ON CONFLICT ("referenceId",kind) DO UPDATE SET "imageData"=EXCLUDED."imageData",sha256=EXCLUDED.sha256,"uploadedAt"=clock_timestamp()
        WHERE shipment_evidence."sealedAt" IS NULL RETURNING id,"referenceId",kind,"uploadedAt","sealedAt"`,
      [randomUUID(),reference.id,kind,image,createHash('sha256').update(image).digest('hex')]);
      if (!result.rows[0]) throw new ApiProblem(409,'EVIDENCE_FINALIZED','Ảnh đã được xác nhận, không thể thay thế');
      return result.rows[0];
    });
  }
  async receipt(actor: BusinessUser, shipmentId: string) {
    return this.store.transaction(async client=>{
      const order=await this.store.order(client,actor,shipmentId,true);
      await assertTrustedDriver(client,actor.id);
      if (order.status!=='PICKED_UP') throw new ApiProblem(409,'INVALID_STATE_TRANSITION','Đơn không đang chờ nhận bàn giao');
      const reference=await currentDriverReference(client,order);
      if (!reference.receiptConfirmedAt) {
        const clock=await client.query('SELECT clock_timestamp() AS now');
        await sealShipmentEvidence(client,order,'PICKED_UP',new Date(clock.rows[0].now).toISOString());
      }
      return {received:true};
    });
  }
  async image(actor: BusinessUser, shipmentId: string, id: string) {
    trustId(id);
    return this.store.transaction(async client=>{
      await this.store.order(client,actor,shipmentId);
      const result=await client.query(`SELECT e."imageData" FROM shipment_evidence e JOIN shipment_driver_references r ON r.id=e."referenceId"
        WHERE e.id=$1 AND r."shipmentId"=$2 AND ($3<>'CUSTOMER' OR e."sealedAt" IS NOT NULL) AND ($3<>'DRIVER' OR r."driverId"=$4)`,[id,shipmentId,actor.role,actor.id]);
      if (!result.rows[0]) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy ảnh');
      return Buffer.from(result.rows[0].imageData);
    });
  }
}
