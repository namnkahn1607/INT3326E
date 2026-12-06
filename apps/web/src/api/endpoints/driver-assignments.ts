import { ApiError, apiClient } from '../client'
import { isRecord } from './pagination'
import { isShipmentId, isTrackingNumber, isUserId } from './shipments'

export type AssignmentDecision = 'ACCEPTED' | 'REJECTED'
export type AssignmentView = 'pending' | 'history'

export interface PendingAssignment {
  offerId: string
  expiresAt: string
  serverNow: string
}

export interface DriverAssignment extends PendingAssignment {
  shipmentId: string
  trackingNumber: string
  status: 'PENDING' | 'REJECTED' | 'EXPIRED' | 'CANCELLED'
  resolvedAt: string | null
  pickupAddress: string | null
  dropoffAddress: string | null
}

const uuid = (value: unknown) => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const invalid = () => new ApiError(0, 'INVALID_RESPONSE')
const path = '/driver/dispatch-availability/offers'

export async function getDriverAssignments(
  view: AssignmentView,
  cursor?: string,
  trackingNumber?: string,
  signal?: AbortSignal,
  search?: string,
) {
  const query = new URLSearchParams({ view })
  if (cursor) query.set('cursor', cursor)
  if (trackingNumber) query.set('trackingNumber', trackingNumber)
  const value = search
    ? await apiClient<unknown>(path + '/search?' + query, {
        method: 'POST',
        body: JSON.stringify({ search }),
        signal,
        expectedStatus: 200,
      })
    : await apiClient<unknown>(path + '?' + query, { signal, expectedStatus: 200 })
  if (!isRecord(value) || !Array.isArray(value.data) || value.data.length > 20 ||
    !(value.nextCursor === null || uuid(value.nextCursor)) || !value.data.every(row => {
      if (!isRecord(row) || !uuid(row.offerId) || !isShipmentId(row.shipmentId) || !isTrackingNumber(row.trackingNumber) ||
        !date(row.expiresAt) || !date(row.serverNow)) return false
      return view === 'pending'
        ? row.status === 'PENDING' && row.resolvedAt === null && typeof row.pickupAddress === 'string' && typeof row.dropoffAddress === 'string'
        : ['REJECTED', 'EXPIRED', 'CANCELLED'].includes(String(row.status)) &&
          (row.resolvedAt === null || date(row.resolvedAt)) && row.pickupAddress === null && row.dropoffAddress === null
    })) throw invalid()
  return value as unknown as { data: DriverAssignment[]; nextCursor: string | null }
}

export async function respondToAssignment(assignmentId: string, decision: AssignmentDecision, signal?: AbortSignal) {
  const value = await apiClient<unknown>(`${path}/${encodeURIComponent(assignmentId)}/response`, {
    method: 'POST', body: JSON.stringify({ accept: decision === 'ACCEPTED' }), expectedStatus: 200, signal,
  })
  if (!isRecord(value) || value.offerId !== assignmentId || value.status !== decision) throw invalid()
}

export interface ManualDispatchOffer {
  offerId: string; shipmentId: string; driverId: string; trackingNumber: string; expiresAt: string
}

function parseManualOffer(value: unknown, shipmentId: string) {
  if (!isRecord(value) || value.shipmentId !== shipmentId || !uuid(value.offerId) ||
    !isUserId(value.driverId) || !isTrackingNumber(value.trackingNumber) || !date(value.expiresAt)) throw invalid()
  return value as unknown as ManualDispatchOffer
}

export async function sendManualOffer(shipmentId: string, driverId: string, signal?: AbortSignal) {
  const value = await apiClient<unknown>(`/shipments/${encodeURIComponent(shipmentId)}/assignment-offers`, {
    method: 'POST', body: JSON.stringify({ driverId }), expectedStatus: 200, signal,
  })
  const offer = parseManualOffer(value, shipmentId)
  if (offer.driverId !== driverId) throw invalid()
  return offer
}

export async function getManualOffer(shipmentId: string, signal?: AbortSignal) {
  const value = await apiClient<unknown>(`/shipments/${encodeURIComponent(shipmentId)}/assignment-offers`, { signal, expectedStatus: 200 })
  if (!isRecord(value)) throw invalid()
  return value.offer === null ? null : parseManualOffer(value.offer, shipmentId)
}
