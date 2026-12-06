import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { ApiProblem } from '../../common/api-problem';

export type EvidenceKind = 'PICKUP_SELFIE' | 'PICKUP_PARCEL' | 'DELIVERY_PARCEL';
export const EVIDENCE_KINDS: EvidenceKind[] = ['PICKUP_SELFIE','PICKUP_PARCEL','DELIVERY_PARCEL'];
export function driverTrustEnabled() {
  const value = process.env.DRIVER_TRUST_ENABLED ?? 'false';
  if (!['true','false'].includes(value)) throw new Error('DRIVER_TRUST_ENABLED must be true or false');
  return value === 'true';
}
export function requireDriverTrust() {
  if (!driverTrustEnabled()) throw new ApiProblem(404, 'FEATURE_NOT_ENABLED', 'Chức năng minh chứng chưa được kích hoạt');
}
export function trustedDriverSql(alias: string) {
  return !driverTrustEnabled() ? '' : ` AND NOT EXISTS (SELECT 1 FROM driver_restrictions tr WHERE tr."driverId"=${alias}.id AND tr.suspended)
    AND EXISTS (SELECT 1 FROM driver_avatars da JOIN driver_avatar_submissions av ON av.id=da."approvedSubmissionId" WHERE da."driverId"=${alias}.id AND av.status='APPROVED')`;
}
export async function assertTrustedDriver(client: Pick<PoolClient,'query'>, driverId: string, requireAvatar = false) {
  if (!driverTrustEnabled()) return;
  const driver = await client.query('SELECT id FROM users WHERE id=$1 AND role=\'DRIVER\' FOR UPDATE', [driverId]);
  if (!driver.rows[0]) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy tài xế');
  const restriction = await client.query('SELECT suspended FROM driver_restrictions WHERE "driverId"=$1', [driverId]);
  if (restriction.rows[0]?.suspended) throw new ApiProblem(423, 'DRIVER_SUSPENDED', 'Tài khoản tài xế đang bị khóa');
  if (requireAvatar) {
    const avatar = await client.query('SELECT a.id FROM driver_avatars d JOIN driver_avatar_submissions a ON a.id=d."approvedSubmissionId" WHERE d."driverId"=$1 AND a.status=\'APPROVED\'', [driverId]);
    if (!avatar.rows[0]) throw new ApiProblem(409, 'DRIVER_AVATAR_NOT_APPROVED', 'Ảnh đại diện tài xế chưa được duyệt');
  }
}
export interface TrustOrder { id: string; driverId: string | null; status: string }
export interface DriverReference {
  id: string; shipmentId: string; driverId: string; avatarSubmissionId: string;
  assignmentEventId: string; receiptConfirmedAt: string | Date | null; legacy: boolean;
}
export async function captureDriverReference(client: Pick<PoolClient,'query'>, shipmentId: string, driverId: string, eventId: string, legacy = false, received = false): Promise<DriverReference> {
  await assertTrustedDriver(client, driverId, true);
  const avatar = await client.query(`SELECT a.id FROM driver_avatars d JOIN driver_avatar_submissions a ON a.id=d."approvedSubmissionId"
    WHERE d."driverId"=$1 AND a.status='APPROVED'`, [driverId]);
  const result = await client.query(`INSERT INTO shipment_driver_references
    (id,"shipmentId","driverId","avatarSubmissionId","assignmentEventId",legacy,"receiptConfirmedAt")
    VALUES ($1,$2,$3,$4,$5,$6,CASE WHEN $7 THEN clock_timestamp() ELSE NULL END)
    ON CONFLICT ("assignmentEventId") DO UPDATE SET "assignmentEventId"=EXCLUDED."assignmentEventId" RETURNING *`,
  [randomUUID(),shipmentId,driverId,avatar.rows[0].id,eventId,legacy,received]);
  return result.rows[0] as DriverReference;
}
export async function currentDriverReference(client: Pick<PoolClient,'query'>, order: TrustOrder): Promise<DriverReference> {
  const event = await client.query(`SELECT id FROM shipment_status_events WHERE "shipmentId"=$1 AND "newDriverId"=$2
    AND action IN ('ASSIGNED','REASSIGNED') ORDER BY "occurredAt" DESC,id DESC LIMIT 1`, [order.id,order.driverId]);
  if (!event.rows[0]) throw new ApiProblem(409, 'DRIVER_REFERENCE_MISSING', 'Chưa có thông tin phân công để xác nhận ảnh');
  const reference = await client.query('SELECT * FROM shipment_driver_references WHERE "assignmentEventId"=$1', [event.rows[0].id]);
  if (reference.rows[0]) return reference.rows[0] as DriverReference;
  // Orders assigned before activation get a marked legacy reference; never invent historical photos.
  return captureDriverReference(client,order.id,order.driverId!,event.rows[0].id,true,order.status==='PICKED_UP');
}
export async function sealShipmentEvidence(client: Pick<PoolClient,'query'>, order: TrustOrder, phase: 'PICKED_UP' | 'DELIVERED', at: string) {
  if (!driverTrustEnabled()) return;
  const reference = await currentDriverReference(client,order);
  if (phase === 'DELIVERED' && !reference.receiptConfirmedAt) {
    throw new ApiProblem(409, 'HANDOVER_RECEIPT_REQUIRED', 'Cần xác nhận nhận bàn giao trước khi giao hàng');
  }
  const kinds: EvidenceKind[] = phase === 'PICKED_UP' ? ['PICKUP_SELFIE','PICKUP_PARCEL'] : ['DELIVERY_PARCEL'];
  const photos = await client.query('SELECT id,kind FROM shipment_evidence WHERE "referenceId"=$1 AND kind=ANY($2::text[]) FOR UPDATE', [reference.id,kinds]);
  if (photos.rows.length !== kinds.length) throw new ApiProblem(409, 'SHIPMENT_EVIDENCE_REQUIRED', 'Cần chụp và tải đủ ảnh minh chứng trước khi xác nhận');
  await client.query('UPDATE shipment_evidence SET "sealedAt"=COALESCE("sealedAt",$2::timestamptz) WHERE "referenceId"=$1 AND kind=ANY($3::text[])', [reference.id,at,kinds]);
  if (phase==='PICKED_UP') await client.query('UPDATE shipment_driver_references SET "receiptConfirmedAt"=COALESCE("receiptConfirmedAt",$2::timestamptz) WHERE id=$1', [reference.id,at]);
}
