import { ApiError, apiClient } from '../client'
import { isRecord } from './pagination'
import { isShipmentId, isUserId } from './shipments'

export interface DispatchPolicy {
  enabled: boolean
  runtimeEnabled: boolean
  updatedByUserId: string | null
  updatedAt: string
  rules: { radiusMeters: number; gpsMaxAgeSeconds: number; maxActiveShipments: number; availabilityTtlSeconds: number; offerTtlSeconds: number }
}
export interface DispatchOffer {
  offerId: string; shipmentId: string; trackingNumber: string; driverId: string; driverName: string
  distanceMeters: number; expiresAt: string; pickupAddress: string; dropoffAddress: string
}
export interface DispatchRun {
  status: 'COMPLETED' | 'DISABLED' | 'BUSY'
  assigned: { shipmentId: string; driverId: string; distanceMeters: number }[]
  offered: { offerId: string; shipmentId: string; driverId: string; expiresAt: string }[]
  waiting: number
}
const invalid = () => new ApiError(200, 'INVALID_RESPONSE')
const date = (value: unknown): value is string => typeof value === 'string' && Number.isFinite(Date.parse(value))
const count = (value: unknown): value is number => Number.isSafeInteger(value) && (value as number) >= 0
const uuid = (value: unknown): value is string => typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)

export const dispatchModes = ['AUTO', 'CONFIRM', 'PAUSED'] as const
export type DispatchMode = typeof dispatchModes[number]
const availabilityPath = '/driver/dispatch-availability'

function driverAvailability(value: unknown) {
  if (!isRecord(value) || !dispatchModes.includes(value.mode as DispatchMode) ||
    typeof value.sharingLocation !== 'boolean' || typeof value.available !== 'boolean' ||
    !(value.expiresAt === null || date(value.expiresAt))) throw invalid()
  return { mode: value.mode as DispatchMode, sharingLocation: value.sharingLocation }
}

export async function getDriverAvailability(signal: AbortSignal) {
  return driverAvailability(await apiClient<unknown>(availabilityPath, { signal, expectedStatus: 200 }))
}

export async function setDriverAvailability(mode: DispatchMode, sharingLocation: boolean, signal: AbortSignal) {
  const result = driverAvailability(await apiClient<unknown>(availabilityPath, {
    method: 'PATCH', body: JSON.stringify({ mode, sharingLocation }), signal, expectedStatus: 200,
  }))
  if (result.mode !== mode || result.sharingLocation !== sharingLocation) throw invalid()
  return result
}

function policy(value: unknown): DispatchPolicy {
  if (!isRecord(value) || typeof value.enabled !== 'boolean' || typeof value.runtimeEnabled !== 'boolean' ||
    !(value.updatedByUserId === null || isUserId(value.updatedByUserId)) || !date(value.updatedAt) || !isRecord(value.rules) ||
    !['radiusMeters', 'gpsMaxAgeSeconds', 'maxActiveShipments', 'availabilityTtlSeconds', 'offerTtlSeconds'].every(key =>
      count((value.rules as Record<string, unknown>)[key]) && ((value.rules as Record<string, number>)[key] > 0))) throw invalid()
  return value as unknown as DispatchPolicy
}
export async function getDispatchPolicy(signal?: AbortSignal) {
  return policy(await apiClient<unknown>('/admin/auto-dispatch', { signal, expectedStatus: 200 }))
}
export async function setDispatchPolicy(enabled: boolean, signal?: AbortSignal) {
  return policy(await apiClient<unknown>('/admin/auto-dispatch', { method: 'PATCH', body: JSON.stringify({ enabled }), signal, expectedStatus: 200 }))
}
export async function getDispatchOffers(signal?: AbortSignal): Promise<DispatchOffer[]> {
  const value = await apiClient<unknown>('/admin/auto-dispatch/offers', { signal, expectedStatus: 200 })
  if (!isRecord(value) || !Array.isArray(value.data) || value.data.length > 20 || !value.data.every(row =>
    isRecord(row) && uuid(row.offerId) && isShipmentId(row.shipmentId) && isUserId(row.driverId) && date(row.expiresAt) &&
    count(row.distanceMeters) && ['trackingNumber', 'driverName', 'pickupAddress', 'dropoffAddress'].every(key => typeof row[key] === 'string')) ||
    new Set(value.data.map(row => (row as DispatchOffer).offerId)).size !== value.data.length) throw invalid()
  return value.data as DispatchOffer[]
}
export async function runDispatch(signal?: AbortSignal): Promise<DispatchRun> {
  const value = await apiClient<unknown>('/admin/auto-dispatch/runs', { method: 'POST', body: '{}', signal, expectedStatus: 200 })
  if (!isRecord(value) || !['COMPLETED', 'DISABLED', 'BUSY'].includes(value.status as string) || !count(value.waiting) ||
    !Array.isArray(value.assigned) || !Array.isArray(value.offered) || !value.assigned.every(row =>
      isRecord(row) && isShipmentId(row.shipmentId) && isUserId(row.driverId) && count(row.distanceMeters)) ||
    !value.offered.every(row => isRecord(row) && uuid(row.offerId) && isShipmentId(row.shipmentId) && isUserId(row.driverId) && date(row.expiresAt))) throw invalid()
  return value as unknown as DispatchRun
}
