import { randomUUID } from 'node:crypto';
import { HttpException, Inject, Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import { logDependencyFailure } from '../../common/dependency-diagnostics';
import { USER_DATABASE } from '../users/user-database.provider';
import { DISPATCH_RULES, rankDrivers, type DispatchCandidate, type DispatchMode } from './dispatch-algorithm';

interface Policy extends QueryResultRow { enabled: boolean; updatedByUserId: string | null; updatedAt: Date; cursorCreatedAt: Date | null; cursorShipmentId: string | null }
interface Order extends QueryResultRow { id: string; senderId: string; trackingCode: string; pickupLat: number; pickupLng: number; createdAt: Date }
const candidatesSql = `SELECT d.id, c.lat, c.lng, c."clientTimestamp", c."receivedAt", a."expiresAt", a.mode,
  ((SELECT count(*) FROM shipments s WHERE s."driverId"=d.id AND s.status IN ('ASSIGNED','PICKED_UP')) +
   (SELECT count(*) FROM auto_dispatch_offers o WHERE o."driverId"=d.id AND o.status='PENDING'
     AND o."expiresAt">clock_timestamp() AND ($2::uuid IS NULL OR o.id<>$2)))::integer AS "activeCount",
  (SELECT max(e."occurredAt") FROM shipment_status_events e WHERE e."newDriverId"=d.id
    AND e.action IN ('ASSIGNED','REASSIGNED')) AS "lastAssignedAt"
  FROM users d JOIN current_locations c ON c."driverId"=d.id
  JOIN driver_dispatch_availability a ON a."driverId"=d.id
  WHERE d.role='DRIVER' AND a.available AND a.mode<>'PAUSED' AND a."sharingLocation"
    AND ($1::text IS NULL OR d.id=$1)`;

@Injectable()
export class AutoDispatchRepository {
  private readonly logger = new Logger(AutoDispatchRepository.name);
  constructor(@Inject(USER_DATABASE) private readonly pool: Pool | null) {}
  private database() { if (!this.pool) throw new ServiceUnavailableException(); return this.pool; }
  async policy() {
    try {
      const { rows } = await this.database().query<Policy>('SELECT enabled,"updatedByUserId","updatedAt" FROM auto_dispatch_policy WHERE id=true');
      if (!rows[0]) throw new ServiceUnavailableException();
      return { ...rows[0], updatedAt: new Date(rows[0].updatedAt).toISOString(), rules: DISPATCH_RULES };
    } catch { throw new ServiceUnavailableException(); }
  }
  async setPolicy(actorId: string, enabled: boolean) {
    await this.transaction(async client => {
      await client.query('SELECT id FROM auto_dispatch_policy WHERE id=true FOR UPDATE');
      await client.query('UPDATE auto_dispatch_policy SET enabled=$1,"updatedByUserId"=$2,"updatedAt"=clock_timestamp(),"cursorCreatedAt"=NULL,"cursorShipmentId"=NULL WHERE id=true', [enabled, actorId]);
      if (!enabled) await client.query(`UPDATE auto_dispatch_offers SET status='CANCELLED',"resolvedAt"=clock_timestamp() WHERE status='PENDING'`);
    });
    return this.policy();
  }
  async availability(driverId: string, update?: { mode: DispatchMode; sharingLocation: boolean }) {
    try {
      if (update) {
        const available = update.mode !== 'PAUSED' && update.sharingLocation;
        await this.database().query(`INSERT INTO driver_dispatch_availability ("driverId",available,mode,"sharingLocation","expiresAt")
          VALUES ($1,$2,$3,$4,clock_timestamp() + $5 * interval '1 second') ON CONFLICT ("driverId")
          DO UPDATE SET available=EXCLUDED.available,mode=EXCLUDED.mode,"sharingLocation"=EXCLUDED."sharingLocation",
            "expiresAt"=EXCLUDED."expiresAt","updatedAt"=clock_timestamp()`,
        [driverId, available, update.mode, update.sharingLocation, available ? DISPATCH_RULES.availabilityTtlSeconds : 0]);
      }
      const { rows } = await this.database().query<{ available: boolean; mode: DispatchMode; sharingLocation: boolean; expiresAt: Date }>(`SELECT available AND "expiresAt">clock_timestamp() AS available,
        mode,"sharingLocation","expiresAt" FROM driver_dispatch_availability WHERE "driverId"=$1`, [driverId]);
      return { available: rows[0]?.available ?? false, mode: rows[0]?.mode ?? 'PAUSED', sharingLocation: rows[0]?.sharingLocation ?? false,
        expiresAt: rows[0] ? new Date(rows[0].expiresAt).toISOString() : null };
    } catch { throw new ServiceUnavailableException(); }
  }
  async preview(id: string) {
    try {
      const { rows } = await this.database().query<Order>("SELECT id,\"pickupLat\",\"pickupLng\",status FROM shipments WHERE id=$1", [id]);
      if (!rows[0]) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Shipment not found');
      if (rows[0].status !== 'CREATED') throw new ApiProblem(409, 'INVALID_STATE_TRANSITION', 'Only unassigned shipments may be auto-assigned');
      const clock = await this.database().query<{ now: Date }>('SELECT clock_timestamp() AS now');
      const drivers = await this.database().query<DispatchCandidate>(candidatesSql, [null, null]);
      return { shipmentId: id, rules: DISPATCH_RULES, candidates: rankDrivers({ lat: rows[0].pickupLat, lng: rows[0].pickupLng }, drivers.rows, +new Date(clock.rows[0].now))
        .slice(0, 5).map(d => ({ driverId: d.id, distanceMeters: Math.round(d.distanceMeters), activeShipmentCount: d.activeCount })) };
    } catch (error) { if (error instanceof HttpException) throw error; throw new ServiceUnavailableException(); }
  }
  async run() {
    let client: PoolClient | undefined, releaseError: Error | undefined;
    try {
      client = await this.database().connect(); await client.query('BEGIN');
      // The singleton policy row serializes automatic dispatch across API instances and policy edits.
      const policy = (await client.query<Policy>('SELECT * FROM auto_dispatch_policy WHERE id=true FOR UPDATE SKIP LOCKED')).rows[0];
      if (!policy || !policy.enabled) { await client.query('COMMIT'); return { status: policy ? 'DISABLED' : 'BUSY', assigned: [], offered: [], waiting: 0 }; }
      const actor = await client.query("SELECT id FROM users WHERE id=$1 AND role='ADMIN' FOR SHARE", [policy.updatedByUserId]);
      if (!actor.rows[0]) throw new ApiProblem(409, 'AUTO_DISPATCH_POLICY_INVALID', 'The policy owner must be an Admin');
      await client.query(`UPDATE auto_dispatch_offers SET status='EXPIRED',"resolvedAt"=clock_timestamp()
        WHERE status='PENDING' AND "expiresAt"<=clock_timestamp()`);
      await client.query(`UPDATE auto_dispatch_offers o SET status='CANCELLED',"resolvedAt"=clock_timestamp()
        WHERE o.status='PENDING' AND (NOT EXISTS (SELECT 1 FROM shipments s WHERE s.id=o."shipmentId" AND s.status='CREATED')
          OR NOT EXISTS (SELECT 1 FROM driver_dispatch_availability a WHERE a."driverId"=o."driverId"
            AND a.available AND a.mode='CONFIRM' AND a."sharingLocation" AND a."expiresAt">clock_timestamp()))`);
      const queued = `SELECT id,"senderId","trackingCode","pickupLat","pickupLng","createdAt" FROM shipments
        WHERE status='CREATED' AND NOT EXISTS (SELECT 1 FROM auto_dispatch_offers o WHERE o."shipmentId"=shipments.id AND o.status='PENDING')
          AND ($1::timestamptz IS NULL OR ("createdAt",id)>($1,$2::text))
        ORDER BY "createdAt", id LIMIT 20 FOR UPDATE SKIP LOCKED`;
      let orders = await client.query<Order>(queued, [policy.cursorCreatedAt, policy.cursorShipmentId]);
      if (!orders.rows.length && policy.cursorCreatedAt) orders = await client.query<Order>(queued, [null, null]);
      const assigned: { shipmentId: string; driverId: string; distanceMeters: number }[] = [];
      const offered: { offerId: string; shipmentId: string; driverId: string; expiresAt: string }[] = [];
      let waiting = 0;
      for (const order of orders.rows) {
        const clock = await client.query<{ now: Date }>('SELECT clock_timestamp() AS now');
        const drivers = await client.query<DispatchCandidate>(candidatesSql, [null, null]);
        const pickup = { lat: order.pickupLat, lng: order.pickupLng };
        let selected = false;
        for (const candidate of rankDrivers(pickup, drivers.rows, +new Date(clock.rows[0].now))) {
          const previous = await client.query(`SELECT id FROM auto_dispatch_offers WHERE
            ("shipmentId"=$1 AND "driverId"=$2 AND status IN ('REJECTED','EXPIRED')) OR ("driverId"=$2 AND status='PENDING') LIMIT 1`, [order.id, candidate.id]);
          if (previous.rows.length) continue;
          const locked = await client.query("SELECT id FROM users WHERE id=$1 AND role='DRIVER' FOR UPDATE SKIP LOCKED", [candidate.id]);
          if (!locked.rows[0]) continue;
          await client.query('SELECT "driverId" FROM driver_dispatch_availability WHERE "driverId"=$1 FOR SHARE', [candidate.id]);
          // Manual assignments take the same driver lock; re-count after acquiring it on a fresh statement snapshot.
          const fresh = await client.query<DispatchCandidate>(candidatesSql, [candidate.id, null]);
          const currentClock = await client.query<{ now: Date }>('SELECT clock_timestamp() AS now');
          const driver = rankDrivers(pickup, fresh.rows, +new Date(currentClock.rows[0].now))[0];
          if (!driver) continue;
          const offerId = randomUUID();
          const expiresAt = new Date(+new Date(currentClock.rows[0].now) + DISPATCH_RULES.offerTtlSeconds * 1000).toISOString();
          await client.query(`INSERT INTO auto_dispatch_offers (id,"shipmentId","driverId","actorUserId","distanceMeters","expiresAt")
            VALUES ($1,$2,$3,$4,$5,$6)`, [offerId, order.id, driver.id, policy.updatedByUserId, driver.distanceMeters, expiresAt]);
          if (driver.mode === 'CONFIRM') {
            offered.push({ offerId, shipmentId: order.id, driverId: driver.id, expiresAt });
          } else {
            await this.decide(client, driver.id, offerId, true, 'AUTO', policy.enabled);
            assigned.push({ shipmentId: order.id, driverId: driver.id, distanceMeters: Math.round(driver.distanceMeters) });
          }
          selected = true; break;
        }
        if (!selected) waiting++;
      }
      const last = orders.rows.at(-1);
      await client.query('UPDATE auto_dispatch_policy SET "cursorCreatedAt"=$1,"cursorShipmentId"=$2 WHERE id=true', [last?.createdAt ?? null, last?.id ?? null]);
      await client.query('COMMIT'); return { status: 'COMPLETED', assigned, offered, waiting };
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch { releaseError = new Error('Dispatch transaction connection is unusable'); }
      if (error instanceof HttpException) throw error;
      logDependencyFailure(this.logger, 'dispatch.run', error); throw new ServiceUnavailableException();
    } finally { client?.release(releaseError); }
  }

  async offers(driverId?: string) {
    try {
      const { rows } = await this.database().query(`SELECT o.id AS "offerId",o."shipmentId",s."trackingCode" AS "trackingNumber",
        o."driverId",u.name AS "driverName",o."distanceMeters",o."expiresAt",s."pickupAddress",s."deliveryAddress" AS "dropoffAddress"
        FROM auto_dispatch_offers o JOIN shipments s ON s.id=o."shipmentId" JOIN users u ON u.id=o."driverId"
        JOIN driver_dispatch_availability a ON a."driverId"=o."driverId"
        WHERE o.status='PENDING' AND o."expiresAt">clock_timestamp() AND s.status='CREATED'
          AND a.available AND a.mode='CONFIRM' AND a."sharingLocation" AND a."expiresAt">clock_timestamp()
          AND ($1::text IS NULL OR o."driverId"=$1) ORDER BY o."createdAt",o.id LIMIT 20`, [driverId ?? null]);
      return { data: rows.map(row => ({ ...row, distanceMeters: Math.round(row.distanceMeters as number), expiresAt: new Date(row.expiresAt as Date).toISOString() })) };
    } catch { throw new ServiceUnavailableException(); }
  }

  async respond(driverId: string, offerId: string, accept: boolean) {
    return this.transaction(async client => {
      const policy = (await client.query<Policy>('SELECT * FROM auto_dispatch_policy WHERE id=true FOR UPDATE')).rows[0];
      return this.decide(client, driverId, offerId, accept, 'DRIVER', policy?.enabled ?? false);
    });
  }

  private async decide(client: PoolClient, driverId: string, offerId: string, accept: boolean, source: 'AUTO' | 'DRIVER', enabled: boolean) {
      const existing = (await client.query('SELECT * FROM auto_dispatch_offers WHERE id=$1 AND "driverId"=$2', [offerId, driverId])).rows[0];
      if (!existing) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Offer not found');
      // Stable replay must not assign twice, even after a lost HTTP response.
      if (existing.status === (accept ? 'ACCEPTED' : 'REJECTED')) return { offerId, status: existing.status as string };
      const order = (await client.query<Order>('SELECT * FROM shipments WHERE id=$1 FOR UPDATE', [existing.shipmentId])).rows[0];
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [driverId]);
      const offer = (await client.query('SELECT * FROM auto_dispatch_offers WHERE id=$1 FOR UPDATE', [offerId])).rows[0];
      const clock = (await client.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0].now;
      if (offer.status !== 'PENDING' || +new Date(offer.expiresAt) <= +new Date(clock) || order.status !== 'CREATED')
        throw new ApiProblem(409, 'DISPATCH_OFFER_UNAVAILABLE', 'Offer is no longer available');
      if (accept) {
        if (!enabled) throw new ApiProblem(409, 'DISPATCH_OFFER_UNAVAILABLE', 'Automatic dispatch is disabled');
        const actor = await client.query("SELECT id FROM users WHERE id=$1 AND role='ADMIN' FOR SHARE", [offer.actorUserId]);
        if (!actor.rows.length) throw new ApiProblem(409, 'AUTO_DISPATCH_POLICY_INVALID', 'The policy owner must be an Admin');
        await client.query('SELECT "driverId" FROM driver_dispatch_availability WHERE "driverId"=$1 FOR SHARE', [driverId]);
        const drivers = await client.query<DispatchCandidate>(candidatesSql, [driverId, offerId]);
        const freshClock = (await client.query<{ now: Date }>('SELECT clock_timestamp() AS now')).rows[0].now;
        const driver = rankDrivers({ lat: order.pickupLat, lng: order.pickupLng }, drivers.rows, +new Date(freshClock))[0];
        if (!driver || driver.mode !== (source === 'AUTO' ? 'AUTO' : 'CONFIRM') || +new Date(offer.expiresAt) <= +new Date(freshClock))
          throw new ApiProblem(409, 'DISPATCH_OFFER_UNAVAILABLE', 'Driver is no longer eligible');
        await this.assign(client, order, driver, offer.actorUserId as string, new Date(freshClock).toISOString());
      }
      const status = accept ? 'ACCEPTED' : 'REJECTED';
      await client.query('UPDATE auto_dispatch_offers SET status=$2,"resolvedAt"=$3,"responseSource"=$4 WHERE id=$1', [offerId, status, clock, source]);
      return { offerId, status };
  }

  private async assign(client: PoolClient, order: Order, driver: DispatchCandidate & { distanceMeters: number }, actorId: string, occurredAt: string) {
    const eventId = randomUUID();
    await client.query(`UPDATE shipments SET "driverId"=$2,status='ASSIGNED',"updatedAt"=$3 WHERE id=$1`, [order.id, driver.id, occurredAt]);
    await client.query(`INSERT INTO shipment_status_events
      (id,"shipmentId",action,"fromStatus","toStatus","actorUserId","actorRole","previousDriverId","newDriverId",reason,"occurredAt")
      VALUES ($1,$2,'ASSIGNED','CREATED','ASSIGNED',$3,'ADMIN',NULL,$4,$5,$6)`,
    [eventId, order.id, actorId, driver.id,
      `Tự động phân công: cách điểm lấy hàng ${Math.round(driver.distanceMeters)} m đường chim bay; đang xử lý ${driver.activeCount} đơn.`, occurredAt]);
    await client.query(`INSERT INTO notifications (id,"customerId","shipmentId","statusEventId",kind,title,body,"createdAt")
      VALUES ($1,$2,$3,$4,'ASSIGNED',$5,$6,$7)`, [randomUUID(), order.senderId, order.id, eventId,
      'Đã phân công tài xế', `Đơn ${order.trackingCode} đã được phân công tài xế.`, occurredAt]);
    await client.query(`INSERT INTO auto_dispatch_decisions (id,"shipmentId","driverId","statusEventId","distanceMeters",
      "activeShipmentCountBefore","locationClientTimestamp","locationReceivedAt","createdAt") VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [randomUUID(), order.id, driver.id, eventId, driver.distanceMeters, driver.activeCount, driver.clientTimestamp, driver.receivedAt, occurredAt]);
  }

  private async transaction<T>(work: (client: PoolClient) => Promise<T>): Promise<T> {
    let client: PoolClient | undefined, releaseError: Error | undefined;
    try {
      client = await this.database().connect(); await client.query('BEGIN');
      const result = await work(client); await client.query('COMMIT'); return result;
    } catch (error) {
      try { await client?.query('ROLLBACK'); } catch { releaseError = new Error('Dispatch transaction connection is unusable'); }
      if (error instanceof HttpException) throw error;
      logDependencyFailure(this.logger, 'dispatch.run', error); throw new ServiceUnavailableException();
    } finally { client?.release(releaseError); }
  }
}
