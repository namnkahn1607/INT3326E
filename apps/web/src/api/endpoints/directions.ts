import { ApiError, apiClient } from '../client'
import { hasExactKeys, isRecord } from './pagination'
import { isShipmentId } from './shipments'
import type { Coordinates } from '../../types/shipment-api'

export interface ShipmentDirections { distanceMeters: number; durationSeconds: number; points: Coordinates[] }
const validPoint = (point: unknown): point is Coordinates => isRecord(point) && hasExactKeys(point, ['lat', 'lng']) &&
  typeof point.lat === 'number' && Number.isFinite(point.lat) && Math.abs(point.lat) <= 90 &&
  typeof point.lng === 'number' && Number.isFinite(point.lng) && Math.abs(point.lng) <= 180

export async function getShipmentDirections(id: string, origin: Coordinates, signal?: AbortSignal): Promise<ShipmentDirections> {
  if (!isShipmentId(id) || !validPoint(origin)) throw new ApiError(400, 'INVALID_ROUTE_REQUEST')
  const value = await apiClient<unknown>(`/shipments/${id}/directions`, { method: 'POST',
    body: JSON.stringify(origin), signal, expectedStatus: 200 })
  if (!isRecord(value) || !hasExactKeys(value, ['distanceMeters', 'durationSeconds', 'points']) ||
      typeof value.distanceMeters !== 'number' || !Number.isFinite(value.distanceMeters) || value.distanceMeters < 0 || value.distanceMeters > 50_000_000 ||
      !Number.isSafeInteger(value.durationSeconds) || Number(value.durationSeconds) < 0 || Number(value.durationSeconds) > 2592000 ||
      !Array.isArray(value.points) || value.points.length < 2 || value.points.length > 20000 || !value.points.every(validPoint)) {
    throw new ApiError(0, 'INVALID_RESPONSE')
  }
  return value as unknown as ShipmentDirections
}
