import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { UserRole } from '../auth/enums/user-role.enum';
import { shipmentTrackingResponse, type ShipmentTrackingRow } from './shipment-response.mapper';
import { ShipmentsReadRepository } from './shipments-read.repository';
import { etaSpeedKmhProvider } from './shipments.module';

const DRIVER_ID = 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX';
const CUSTOMER_ID = 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAV';
const SHIPMENT_ID = 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAV';

const OBSERVED_AT = new Date('2026-11-29T06:00:00.000Z');
const EXPECTED_DELIVERY_AT = new Date('2026-11-29T08:00:00.000Z');

function makeRow(overrides: Partial<ShipmentTrackingRow> = {}): ShipmentTrackingRow {
  const status = overrides.status ?? 'PICKED_UP';
  const isTerminal = status === 'DELIVERED' || status === 'DELIVERY_FAILED';
  return {
    id: SHIPMENT_ID,
    trackingCode: 'PF-2026-0001',
    senderId: CUSTOMER_ID,
    driverId: status === 'CREATED' ? null : DRIVER_ID,
    status,
    pickupAddress: '144 Xuan Thuy',
    pickupLat: 21.0378,
    pickupLng: 105.7829,
    deliveryAddress: '1 Dai Co Viet',
    deliveryLat: 21.0061,
    deliveryLng: 105.8431,
    recipientName: 'Nguoi nhan',
    recipientPhone: '+84900000000',
    notes: null,
    packageDescription: null,
    packageWeightKg: null,
    expectedDeliveryAt: EXPECTED_DELIVERY_AT,
    failureReason: null,
    failedByRole: null,
    failedByUserId: null,
    proofOfDeliveryNotes: null,
    createdAt: new Date('2026-11-29T05:00:00.000Z'),
    updatedAt: new Date('2026-11-29T05:30:00.000Z'),
    cursorCreatedAt: '2026-11-29T05:00:00.000000Z',
    observedAt: OBSERVED_AT,
    terminalAt: isTerminal ? new Date('2026-11-29T05:55:00.000Z') : null,
    locationDriverId: status === 'CREATED' ? null : DRIVER_ID,
    currentLat: status === 'CREATED' ? null : 21.0285,
    currentLng: status === 'CREATED' ? null : 105.812,
    locationClientTimestamp: status === 'CREATED' ? null : new Date(OBSERVED_AT.getTime() - 5_000),
    lastLocationUpdatedAt: status === 'CREATED' ? null : new Date(OBSERVED_AT.getTime() - 4_800),
    ...overrides,
  };
}

describe('shipmentTrackingResponse (TC09.1-TC09.4)', () => {
  afterEach(() => {
    delete process.env.ETA_SPEED_KMH;
  });

  it('TC09.1: computes Haversine ETA for PICKED_UP with fresh GPS and respects configured speed', () => {
    const row = makeRow();
    const resDefault = shipmentTrackingResponse(row);

    expect(resDefault.isLocationStale).toBe(false);
    expect(resDefault.etaUnavailableReason).toBeNull();
    expect(resDefault.eta).not.toBeNull();
    expect(resDefault.eta!.distanceMeters).toBeGreaterThan(4000);
    expect(resDefault.eta!.distanceMeters).toBeLessThan(4200);
    expect(resDefault.eta!.estimatedSeconds).toBe(Math.ceil(resDefault.eta!.distanceMeters / ((20 * 1000) / 3600)));
    expect(resDefault.eta!.estimatedArrivalAt).toBe(
      new Date(OBSERVED_AT.getTime() + resDefault.eta!.estimatedSeconds * 1000).toISOString(),
    );

    const resFast = shipmentTrackingResponse(row, { speedKmH: 40 });
    expect(resFast.eta!.distanceMeters).toBe(resDefault.eta!.distanceMeters);
    expect(resFast.eta!.estimatedSeconds).toBe(Math.ceil(resFast.eta!.distanceMeters / ((40 * 1000) / 3600)));
    expect(resFast.eta!.estimatedSeconds).toBeLessThan(resDefault.eta!.estimatedSeconds);
  });

  it('TC09.2: returns 0 distance and 0 seconds without NaN when driver is at dropoffLocation', () => {
    const row = makeRow({
      currentLat: 21.0061,
      currentLng: 105.8431,
    });

    const res = shipmentTrackingResponse(row);

    expect(res.etaUnavailableReason).toBeNull();
    expect(res.eta).toEqual({
      distanceMeters: 0,
      estimatedSeconds: 0,
      estimatedArrivalAt: OBSERVED_AT.toISOString(),
    });
  });

  it('TC09.3a: returns LOCATION_MISSING when PICKED_UP has no GPS record', () => {
    const row = makeRow({
      locationDriverId: null,
      currentLat: null,
      currentLng: null,
      locationClientTimestamp: null,
      lastLocationUpdatedAt: null,
    });

    const res = shipmentTrackingResponse(row);

    expect(res.currentDriverLocation).toBeNull();
    expect(res.isLocationStale).toBeNull();
    expect(res.eta).toBeNull();
    expect(res.etaUnavailableReason).toBe('LOCATION_MISSING');
  });

  it('TC09.3b: returns LOCATION_STALE and keeps location when GPS is older than 30s', () => {
    const staleRow = makeRow({
      locationClientTimestamp: new Date(OBSERVED_AT.getTime() - 31_000),
      lastLocationUpdatedAt: new Date(OBSERVED_AT.getTime() - 30_800),
    });

    const staleRes = shipmentTrackingResponse(staleRow);

    expect(staleRes.currentDriverLocation).toEqual({ lat: 21.0285, lng: 105.812 });
    expect(staleRes.isLocationStale).toBe(true);
    expect(staleRes.eta).toBeNull();
    expect(staleRes.etaUnavailableReason).toBe('LOCATION_STALE');

    const boundaryRow = makeRow({
      locationClientTimestamp: new Date(OBSERVED_AT.getTime() - 30_000),
      lastLocationUpdatedAt: new Date(OBSERVED_AT.getTime() - 29_800),
    });
    const boundaryRes = shipmentTrackingResponse(boundaryRow);
    expect(boundaryRes.isLocationStale).toBe(false);
    expect(boundaryRes.eta).not.toBeNull();
    expect(boundaryRes.etaUnavailableReason).toBeNull();
  });

  it('TC09.4a: returns NOT_PICKED_UP for CREATED and ASSIGNED even when GPS exists', () => {
    const createdRes = shipmentTrackingResponse(makeRow({ status: 'CREATED' }));
    expect(createdRes.driverId).toBeNull();
    expect(createdRes.currentDriverLocation).toBeNull();
    expect(createdRes.eta).toBeNull();
    expect(createdRes.etaUnavailableReason).toBe('NOT_PICKED_UP');

    const assignedRes = shipmentTrackingResponse(makeRow({ status: 'ASSIGNED' }));
    expect(assignedRes.driverId).toBe(DRIVER_ID);
    expect(assignedRes.currentDriverLocation).toEqual({ lat: 21.0285, lng: 105.812 });
    expect(assignedRes.isLocationStale).toBe(false);
    expect(assignedRes.eta).toBeNull();
    expect(assignedRes.etaUnavailableReason).toBe('NOT_PICKED_UP');
  });

  it('TC09.4b: hides location and returns NOT_PICKED_UP for DELIVERED and DELIVERY_FAILED', () => {
    for (const status of ['DELIVERED', 'DELIVERY_FAILED'] as const) {
      const res = shipmentTrackingResponse(makeRow({ status }));
      expect(res.driverId).toBe(DRIVER_ID);
      expect(res.currentDriverLocation).toBeNull();
      expect(res.lastLocationUpdatedAt).toBeNull();
      expect(res.locationClientTimestamp).toBeNull();
      expect(res.isLocationStale).toBeNull();
      expect(res.eta).toBeNull();
      expect(res.etaUnavailableReason).toBe('NOT_PICKED_UP');
    }
  });

  it('TC09.4c: preserves expectedDeliveryAt and isLate without overwriting deadline', () => {
    const res = shipmentTrackingResponse(makeRow());
    expect(res.expectedDeliveryAt).toBe(EXPECTED_DELIVERY_AT.toISOString());
    expect(res.isLate).toBe(false);
  });

  it('reads ETA_SPEED_KMH via provider and passes it into ShipmentsReadRepository.tracking', async () => {
    process.env.ETA_SPEED_KMH = '40';
    const speed = etaSpeedKmhProvider.useFactory();
    expect(speed).toBe(40);

    const query = vi.fn().mockResolvedValue({
      rows: [{ ...makeRow(), allowed: true }],
    });
    const repo = new ShipmentsReadRepository({ query } as unknown as Pool, speed);
    const tracking = await repo.tracking({ id: CUSTOMER_ID, firebaseUid: 'fb_c1', role: UserRole.CUSTOMER }, SHIPMENT_ID);

    expect(tracking.eta).not.toBeNull();
    expect(tracking.eta!.estimatedSeconds).toBe(Math.ceil(tracking.eta!.distanceMeters / ((40 * 1000) / 3600)));
  });
});
