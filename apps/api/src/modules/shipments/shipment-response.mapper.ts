import { ServiceUnavailableException } from '@nestjs/common';
import { buildShipmentTrackingResponse, type EtaCalculationOptions } from '@parcelflow/types';
import type { QueryResultRow } from 'pg';
import type { ShipmentTrackingResponse } from '../location/dto/tracking-response.dto';
import { BUSINESS_USER_ID, SHIPMENT_ID } from './dto/shipment-list-query';
import { SHIPMENT_STATUSES, type ShipmentResponseDto, type ShipmentStatus } from './dto/shipment-response.dto';

export interface ShipmentRow extends QueryResultRow {
  id: string; trackingCode: string; senderId: string; driverId: string | null; status: ShipmentStatus;
  pickupAddress: string; pickupLat: number; pickupLng: number;
  deliveryAddress: string; deliveryLat: number; deliveryLng: number;
  recipientName: string; recipientPhone: string; notes: string | null;
  packageDescription: string | null; packageWeightKg: number | null; expectedDeliveryAt: Date | null;
  failureReason: string | null; failedByRole: 'DRIVER' | 'ADMIN' | null; failedByUserId: string | null;
  proofOfDeliveryNotes: string | null; createdAt: Date; updatedAt: Date;
  cursorCreatedAt: string; observedAt: Date; terminalAt: Date | null;
}

export interface ShipmentTrackingRow extends ShipmentRow {
  locationDriverId: string | null;
  currentLat: number | null;
  currentLng: number | null;
  locationClientTimestamp: Date | null;
  lastLocationUpdatedAt: Date | null;
}

// Đơn đã kết thúc: tính giao trễ theo sự kiện kết thúc, tránh đổi kết quả khi đọc lại sau đó.
export const SHIPMENT_PROJECTION = `s.*,
  to_char(s."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS "cursorCreatedAt",
  statement_timestamp() AS "observedAt",
  (SELECT e."occurredAt" FROM shipment_status_events e
   WHERE e."shipmentId" = s.id AND e.action::text = s.status::text AND e."toStatus"::text = s.status::text
     AND e.action IN ('DELIVERED', 'DELIVERY_FAILED')
   ORDER BY e."occurredAt", e.id LIMIT 1) AS "terminalAt"`;

const iso = (value: Date) => new Date(value).toISOString();

function validCoordinates(lat: unknown, lng: unknown): boolean {
  return typeof lat === 'number' && typeof lng === 'number' &&
    Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function validateShipmentRow(row: ShipmentRow) {
  const terminal = row.status === 'DELIVERED' || row.status === 'DELIVERY_FAILED';
  const observedAtMs = new Date(row.observedAt).getTime();
  if (!SHIPMENT_ID.test(row.id) || !BUSINESS_USER_ID.test(row.senderId) ||
      !SHIPMENT_STATUSES.includes(row.status) || (row.status === 'CREATED') !== (row.driverId === null) ||
      (row.driverId !== null && !BUSINESS_USER_ID.test(row.driverId)) || (terminal && !row.terminalAt) ||
      !validCoordinates(row.pickupLat, row.pickupLng) || !validCoordinates(row.deliveryLat, row.deliveryLng) ||
      !Number.isFinite(observedAtMs)) {
    throw new ServiceUnavailableException();
  }
  const comparisonTime = terminal ? row.terminalAt! : row.observedAt;
  const expectedDeliveryAt = row.expectedDeliveryAt === null ? null : iso(row.expectedDeliveryAt);
  const isLate = row.expectedDeliveryAt === null
    ? null
    : new Date(comparisonTime).getTime() > new Date(row.expectedDeliveryAt).getTime();
  return { terminal, observedAtMs, expectedDeliveryAt, isLate };
}

export function shipmentResponse(row: ShipmentRow): ShipmentResponseDto {
  const { expectedDeliveryAt, isLate } = validateShipmentRow(row);
  // Ánh xạ rõ từng trường để response đúng contract và không lộ cột nội bộ của database.
  return {
    id: row.id, trackingNumber: row.trackingCode, customerId: row.senderId, driverId: row.driverId, status: row.status,
    pickupAddress: row.pickupAddress, pickupLocation: { lat: row.pickupLat, lng: row.pickupLng },
    dropoffAddress: row.deliveryAddress, dropoffLocation: { lat: row.deliveryLat, lng: row.deliveryLng },
    recipientName: row.recipientName, recipientPhone: row.recipientPhone, notes: row.notes,
    packageDescription: row.packageDescription, packageWeightKg: row.packageWeightKg,
    expectedDeliveryAt, isLate,
    failureReason: row.failureReason, failedByRole: row.failedByRole, failedByUserId: row.failedByUserId,
    proofOfDeliveryNotes: row.proofOfDeliveryNotes, createdAt: iso(row.createdAt), updatedAt: iso(row.updatedAt),
  };
}

export function shipmentTrackingResponse(
  row: ShipmentTrackingRow,
  options?: Pick<EtaCalculationOptions, 'speedKmH'>,
): ShipmentTrackingResponse {
  const { observedAtMs, expectedDeliveryAt, isLate } = validateShipmentRow(row);
  if (row.locationDriverId === null) {
    if (row.currentLat !== null || row.currentLng !== null ||
        row.locationClientTimestamp !== null || row.lastLocationUpdatedAt !== null) {
      throw new ServiceUnavailableException();
    }
  } else {
    if (row.locationDriverId !== row.driverId ||
        !validCoordinates(row.currentLat, row.currentLng) ||
        row.locationClientTimestamp === null || row.lastLocationUpdatedAt === null) {
      throw new ServiceUnavailableException();
    }
    const clientMs = new Date(row.locationClientTimestamp).getTime();
    const receivedMs = new Date(row.lastLocationUpdatedAt).getTime();
    if (!Number.isFinite(clientMs) || !Number.isFinite(receivedMs) || clientMs > receivedMs) {
      throw new ServiceUnavailableException();
    }
  }

  const hasLocation = row.locationDriverId !== null;
  return buildShipmentTrackingResponse(
    {
      shipmentId: row.id,
      status: row.status,
      driverId: row.driverId,
      pickupLocation: { lat: row.pickupLat, lng: row.pickupLng },
      dropoffLocation: { lat: row.deliveryLat, lng: row.deliveryLng },
      currentDriverLocation: hasLocation ? { lat: row.currentLat!, lng: row.currentLng! } : null,
      lastLocationUpdatedAt: hasLocation ? iso(row.lastLocationUpdatedAt!) : null,
      locationClientTimestamp: hasLocation ? iso(row.locationClientTimestamp!) : null,
      expectedDeliveryAt,
      isLate,
    },
    {
      serverNowMs: observedAtMs,
      speedKmH: options?.speedKmH,
    },
  );
}
