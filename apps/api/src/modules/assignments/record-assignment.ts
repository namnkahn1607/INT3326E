import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { captureDriverReference, driverTrustEnabled } from '../driver-trust/driver-trust.rules';

export async function recordAssignment(
  client: PoolClient,
  order: { id: string; senderId: string; trackingCode: string; status: 'CREATED' | 'ASSIGNED'; driverId: string | null },
  driverId: string,
  actorId: string,
  occurredAt: string,
  reason: string | null = null,
) {
  const action = order.status === 'CREATED' ? 'ASSIGNED' : 'REASSIGNED';
  await client.query(`UPDATE shipments SET "driverId"=$2, status='ASSIGNED', "updatedAt"=$3 WHERE id=$1`,
    [order.id, driverId, occurredAt]);
  const eventId = randomUUID();
  await client.query(`INSERT INTO shipment_status_events
    (id,"shipmentId",action,"fromStatus","toStatus","actorUserId","actorRole","previousDriverId","newDriverId",reason,"occurredAt")
    VALUES ($1,$2,$3,$4,'ASSIGNED',$5,'ADMIN',$6,$7,$8,$9)`,
  [eventId, order.id, action, order.status, actorId, order.driverId, driverId, reason, occurredAt]);
  if (driverTrustEnabled()) await captureDriverReference(client,order.id,driverId,eventId);
  await client.query(`INSERT INTO notifications
    (id,"customerId","shipmentId","statusEventId",kind,title,body,"createdAt")
    VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, [randomUUID(), order.senderId, order.id, eventId, action,
    action === 'ASSIGNED' ? 'Đã phân công tài xế' : 'Đã thay đổi tài xế',
    `Đơn ${order.trackingCode} đã được ${action === 'ASSIGNED' ? 'phân công' : 'đổi'} tài xế.`, occurredAt]);
  return eventId;
}
