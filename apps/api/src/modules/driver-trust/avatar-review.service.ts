import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { ApiProblem } from '../../common/api-problem';
import type { BusinessUser } from '../users/entities/user.entity';
import { DriverTrustStore, trustBody, trustCursor, trustId, trustPage, trustText } from './driver-trust.store';
import { assertTrustedDriver } from './driver-trust.rules';

export const AVATAR_SUMMARY='a.id,a."driverId",a.status,a."createdAt",a."reviewedAt",a.reason';
@Injectable()
export class AvatarReviewService {
  constructor(@Inject(DriverTrustStore) private readonly store: DriverTrustStore) {}
  async state(driverId: string) {
    const approved=await this.store.query(`SELECT ${AVATAR_SUMMARY} FROM driver_avatars d JOIN driver_avatar_submissions a ON a.id=d."approvedSubmissionId" WHERE d."driverId"=$1 AND a.status='APPROVED'`,[driverId]);
    const pending=await this.store.query(`SELECT ${AVATAR_SUMMARY} FROM driver_avatar_submissions a WHERE a."driverId"=$1 AND a.status='PENDING'`,[driverId]);
    const latest=await this.store.query(`SELECT ${AVATAR_SUMMARY} FROM driver_avatar_submission_heads h JOIN driver_avatar_submissions a ON a.id=h."submissionId" WHERE h."driverId"=$1`,[driverId]);
    return {approved:approved.rows[0]??null,pending:pending.rows[0]??null,latest:latest.rows[0]??null};
  }
  submit(driverId: string, image: Buffer) {
    return this.store.transaction(async client=>{
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[driverId]);
      await assertTrustedDriver(client,driverId);
      await client.query(`UPDATE driver_avatar_submissions SET status='SUPERSEDED' WHERE "driverId"=$1 AND status='PENDING'`,[driverId]);
      const created=await client.query(`INSERT INTO driver_avatar_submissions (id,"driverId","avatarData") VALUES ($1,$2,$3)
        RETURNING id,"driverId",status,"createdAt","reviewedAt",reason`,[randomUUID(),driverId,image]);
      await client.query(`INSERT INTO driver_avatar_submission_heads ("driverId","submissionId") VALUES ($1,$2)
        ON CONFLICT ("driverId") DO UPDATE SET "submissionId"=EXCLUDED."submissionId"`,[driverId,created.rows[0].id]);
      return created.rows[0];
    });
  }
  async list(status: string, cursor?: string) {
    if (!['PENDING','APPROVED','REJECTED','SUPERSEDED'].includes(status)) throw new ApiProblem(400,'VALIDATION_ERROR','Bộ lọc ảnh không hợp lệ');
    const [at,id]=trustCursor(cursor);
    const result=await this.store.query(`SELECT ${AVATAR_SUMMARY},u.name AS "driverName" FROM driver_avatar_submissions a JOIN users u ON u.id=a."driverId"
      WHERE a.status=$1 AND ($2::timestamptz IS NULL OR (a."createdAt",a.id)<($2::timestamptz,$3::uuid)) ORDER BY a."createdAt" DESC,a.id DESC LIMIT 21`,[status,at,id]);
    return trustPage(result.rows as {id:string;createdAt:Date}[]);
  }
  async review(actorId: string, id: string, input: unknown) {
    trustId(id); const body=trustBody(input,['decision','reason']);
    if (!['APPROVED','REJECTED'].includes(String(body.decision))) throw new ApiProblem(400,'VALIDATION_ERROR','Chọn duyệt hoặc từ chối ảnh');
    const reason=body.decision==='REJECTED'?trustText(body.reason):body.reason===undefined?null:trustText(body.reason);
    return this.store.transaction(async client=>{
      const owner=await client.query('SELECT "driverId" FROM driver_avatar_submissions WHERE id=$1',[id]);
      if (!owner.rows[0]) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy ảnh');
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[owner.rows[0].driverId]);
      const locked=await client.query('SELECT * FROM driver_avatar_submissions WHERE id=$1 FOR UPDATE',[id]);
      const photo=locked.rows[0];
      if (photo.status!=='PENDING') throw new ApiProblem(409,'AVATAR_REVIEW_STALE','Ảnh đã được xử lý hoặc thay bằng ảnh khác. Vui lòng tải lại');
      const result=await client.query(`UPDATE driver_avatar_submissions SET status=$2,reason=$3,"reviewedByUserId"=$4,"reviewedAt"=clock_timestamp()
        WHERE id=$1 RETURNING id,"driverId",status,"createdAt","reviewedAt",reason`,[id,body.decision,reason,actorId]);
      if (body.decision==='APPROVED') await client.query(`INSERT INTO driver_avatars ("driverId","avatarData","approvedSubmissionId") VALUES ($1,$2,$3)
        ON CONFLICT ("driverId") DO UPDATE SET "avatarData"=EXCLUDED."avatarData","approvedSubmissionId"=EXCLUDED."approvedSubmissionId"`,[photo.driverId,photo.avatarData,id]);
      return result.rows[0];
    });
  }
  async image(actor: BusinessUser, id: string) {
    trustId(id);
    const result=await this.store.query(`SELECT a."avatarData" FROM driver_avatar_submissions a WHERE a.id=$1 AND
      ($2='ADMIN' OR ($2='DRIVER' AND a."driverId"=$3) OR ($2='CUSTOMER' AND a.status='APPROVED' AND EXISTS
        (SELECT 1 FROM shipment_driver_references r JOIN shipments s ON s.id=r."shipmentId" WHERE r."avatarSubmissionId"=a.id AND s."senderId"=$3)))`,[id,actor.role,actor.id]);
    if (!result.rows[0]) throw new ApiProblem(404,'RESOURCE_NOT_FOUND','Không tìm thấy ảnh');
    return Buffer.from(result.rows[0].avatarData);
  }
}
