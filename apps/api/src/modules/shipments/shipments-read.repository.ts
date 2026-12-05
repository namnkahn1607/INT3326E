import { HttpException, Inject, Injectable, Optional, ServiceUnavailableException } from '@nestjs/common';
import { DEFAULT_SPEED_KMH } from '@parcelflow/types';
import type { Pool } from 'pg';
import { ApiProblem } from '../../common/api-problem';
import type { ShipmentTrackingResponse } from '../location/dto/tracking-response.dto';
import type { BusinessUser } from '../users/entities/user.entity';
import { USER_DATABASE } from '../users/user-database.provider';
import { driverShipmentSearchClause, encodeShipmentCursor, shipmentScope, type ShipmentListQuery } from './dto/shipment-list-query';
import type { ShipmentDetailDto } from './dto/shipment-response.dto';
import { SHIPMENT_PROJECTION, shipmentResponse, shipmentTrackingResponse, type ShipmentRow, type ShipmentTrackingRow } from './shipment-response.mapper';

export const ETA_SPEED_KMH = Symbol('ETA_SPEED_KMH');

@Injectable()
export class ShipmentsReadRepository {
  constructor(
    @Inject(USER_DATABASE) private readonly pool: Pool | null,
    @Optional() @Inject(ETA_SPEED_KMH) private readonly etaSpeedKmh: number = DEFAULT_SPEED_KMH,
  ) {}

  async list(actor: BusinessUser, query: ShipmentListQuery) {
    if (!this.pool) throw new ServiceUnavailableException();
    try {
      const result = await this.pool.query<ShipmentRow>(`
        SELECT ${SHIPMENT_PROJECTION} FROM shipments s
        WHERE ($1::text = 'ADMIN' OR ($1 = 'CUSTOMER' AND s."senderId" = $2)
          OR ($1 = 'DRIVER' AND s."driverId" = $2))
          AND ($3::text IS NULL OR s.status::text = $3::text)
          AND ($4::text IS NULL OR s."trackingCode" = $4)
          AND ($5::timestamptz IS NULL OR (s."createdAt", s.id) < ($5::timestamptz, $6::text))
          AND ($8::text IS NULL OR strpos(lower(s."trackingCode"), lower($8)) > 0
            OR strpos(lower(s."recipientName"), lower($8)) > 0
            OR ($9::text IS NOT NULL AND strpos(s."recipientPhone", $9) > 0))
          AND ${driverShipmentSearchClause('$10')}
          AND ($11::text IS NULL OR ($11 = 'active' AND s.status IN ('ASSIGNED', 'PICKED_UP'))
            OR ($11 = 'history' AND s.status IN ('DELIVERED', 'DELIVERY_FAILED')))
        ORDER BY s."createdAt" DESC, s.id DESC LIMIT $7`,
      [...shipmentScope(actor), query.status, query.trackingNumber, query.after?.createdAt ?? null,
        query.after?.id ?? null, query.limit + 1, query.search ?? null,
        query.search && /^\+?[\d\s().-]+$/.test(query.search) ? query.search.replace(/\D/g, '') || null : null,
        query.driverSearch ?? null, query.driverView ?? null]);
      const hasMore = result.rows.length > query.limit;
      const page = result.rows.slice(0, query.limit);
      const last = page.at(-1);
      return { data: page.map(shipmentResponse), pagination: { limit: query.limit, hasMore,
        nextCursor: hasMore && last ? encodeShipmentCursor(actor, query, { createdAt: last.cursorCreatedAt, id: last.id }) : null } };
    } catch {
      throw new ServiceUnavailableException();
    }
  }

  async historySummary(driverId: string) {
    if (!this.pool) throw new ServiceUnavailableException();
    try {
      const { rows } = await this.pool.query<{ delivered: number; failed: number }>(`
        SELECT (COUNT(*) FILTER (WHERE status = 'DELIVERED'))::int AS delivered,
          (COUNT(*) FILTER (WHERE status = 'DELIVERY_FAILED'))::int AS failed
        FROM shipments
        WHERE "driverId" = $1 AND status IN ('DELIVERED', 'DELIVERY_FAILED')`, [driverId]);
      return rows[0];
    } catch {
      throw new ServiceUnavailableException();
    }
  }

  async detail(actor: BusinessUser, id: string): Promise<ShipmentDetailDto> {
    if (!this.pool) throw new ServiceUnavailableException();
    try {
      // Một câu SQL đọc cùng phiên bản dữ liệu cho tài xế, quyền xem và lịch sử, tránh lệch khi gán lại.
      const { rows } = await this.pool.query<ShipmentRow & { allowed: boolean; statusHistory: ShipmentDetailDto['statusHistory'] }>(`
        SELECT ${SHIPMENT_PROJECTION},
          ($2::text = 'ADMIN' OR ($2 = 'CUSTOMER' AND s."senderId" = $3)
            OR ($2 = 'DRIVER' AND s."driverId" = $3)) AS allowed,
          COALESCE((SELECT jsonb_agg(jsonb_build_object(
            'id', e.id, 'shipmentId', e."shipmentId", 'action', e.action,
            'fromStatus', e."fromStatus", 'toStatus', e."toStatus",
            'actorUserId', e."actorUserId", 'actorRole', e."actorRole",
            'previousDriverId', e."previousDriverId", 'newDriverId', e."newDriverId", 'reason', e.reason,
            'occurredAt', to_char(e."occurredAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'))
            ORDER BY e."occurredAt", e.id)
            FROM shipment_status_events e WHERE e."shipmentId" = s.id), '[]'::jsonb) AS "statusHistory"
        FROM shipments s WHERE s.id = $1`, [id, ...shipmentScope(actor)]);
      const row = rows[0];
      if (!row) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy đơn hàng');
      if (!row.allowed) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Không có quyền truy cập');
      return { ...shipmentResponse(row), statusHistory: row.statusHistory };
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException();
    }
  }

  async tracking(actor: BusinessUser, id: string): Promise<ShipmentTrackingResponse> {
    if (!this.pool) throw new ServiceUnavailableException();
    try {
      // Đọc đơn, quyền xem và vị trí hiện hành trong cùng một câu SQL (MVCC snapshot) để không lộ vị trí tài xế cũ sau khi gán lại.
      const { rows } = await this.pool.query<ShipmentTrackingRow & { allowed: boolean }>(`
        SELECT ${SHIPMENT_PROJECTION},
          ($2::text = 'ADMIN' OR ($2 = 'CUSTOMER' AND s."senderId" = $3)
            OR ($2 = 'DRIVER' AND s."driverId" = $3)) AS allowed,
          c."driverId" AS "locationDriverId",
          c.lat AS "currentLat",
          c.lng AS "currentLng",
          c."clientTimestamp" AS "locationClientTimestamp",
          c."receivedAt" AS "lastLocationUpdatedAt"
        FROM shipments s
        LEFT JOIN current_locations c ON c."driverId" = s."driverId"
        WHERE s.id = $1`, [id, ...shipmentScope(actor)]);
      const row = rows[0];
      if (!row) throw new ApiProblem(404, 'RESOURCE_NOT_FOUND', 'Không tìm thấy đơn hàng');
      if (!row.allowed) throw new ApiProblem(403, 'FORBIDDEN_RESOURCE', 'Không có quyền truy cập');
      return shipmentTrackingResponse(row, { speedKmH: this.etaSpeedKmh });
    } catch (error) {
      if (error instanceof HttpException) throw error;
      throw new ServiceUnavailableException();
    }
  }
}
