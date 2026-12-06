import { ApiError, apiClient } from '../client'
import type { CreateShipmentPayload } from '../../types/shipment-api'
import { hasExactKeys, isRecord } from './pagination'
import { isShipmentId } from './shipments'

export interface ShipmentPrice {
  currency: 'VND'; distanceSource: 'VIETMAP_MOTORCYCLE' | 'GOOGLE_ROUTES_DRIVE' | 'GOOGLE_ROUTES_TWO_WHEELER'; distanceMeters: number
  dimensionsCm: { length: number; width: number; height: number }
  actualWeightKg: number; volumetricWeightKg: number; chargeableWeightKg: number
  baseFareVnd: number; distanceFeeVnd: number; weightFeeVnd: number; roundingAdjustmentVnd: number
  totalVnd: number; platformFeeVnd: number; driverEarningsVnd: number; platformPercent: 20; driverPercent: 80
  tariff: { version: string; baseFareVnd: number; includedDistanceMeters: number; includedWeightKg: number
    perKmVnd: number; perKgVnd: number; volumetricDivisor: number; roundingVnd: number }
}
export interface ShipmentQuote { id: string; price: ShipmentPrice; createdAt: string; expiresAt: string }
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const date = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value))
const invalid = () => new ApiError(0, 'INVALID_RESPONSE')
export function parseShipmentPrice(value: unknown): ShipmentPrice {
  const money = ['baseFareVnd', 'distanceFeeVnd', 'weightFeeVnd', 'roundingAdjustmentVnd', 'totalVnd', 'platformFeeVnd', 'driverEarningsVnd']
  const measure = ['distanceMeters', 'actualWeightKg', 'volumetricWeightKg', 'chargeableWeightKg']
  const tariffNumbers = ['baseFareVnd', 'includedDistanceMeters', 'includedWeightKg', 'perKmVnd', 'perKgVnd', 'volumetricDivisor', 'roundingVnd']
  const tariff = isRecord(value) ? value.tariff : undefined
  if (!isRecord(value) || !hasExactKeys(value, [...money, ...measure, 'currency', 'distanceSource', 'dimensionsCm', 'platformPercent', 'driverPercent', 'tariff']) ||
      value.currency !== 'VND' || !['VIETMAP_MOTORCYCLE', 'GOOGLE_ROUTES_DRIVE', 'GOOGLE_ROUTES_TWO_WHEELER'].includes(String(value.distanceSource)) || value.platformPercent !== 20 || value.driverPercent !== 80 ||
      !money.every(key => Number.isSafeInteger(value[key]) && Number(value[key]) >= 0) ||
      !measure.every(key => typeof value[key] === 'number' && Number.isFinite(value[key]) && value[key] >= 0) ||
      Number(value.actualWeightKg) <= 0 || Number(value.chargeableWeightKg) < Number(value.actualWeightKg) ||
      !isRecord(value.dimensionsCm) || !hasExactKeys(value.dimensionsCm, ['length', 'width', 'height']) ||
      !Object.values(value.dimensionsCm).every(n => typeof n === 'number' && Number.isFinite(n) && n > 0) ||
      !isRecord(tariff) || !hasExactKeys(tariff, ['version', ...tariffNumbers]) ||
      typeof tariff.version !== 'string' || !/^[A-Za-z0-9._-]{1,80}$/.test(tariff.version) ||
      !tariffNumbers.every(key => Number.isSafeInteger(tariff[key]) && Number(tariff[key]) >= 0) ||
      Number(tariff.volumetricDivisor) < 1 || Number(tariff.roundingVnd) < 1) throw invalid()
  const price = value as unknown as ShipmentPrice
  if (price.platformFeeVnd + price.driverEarningsVnd !== price.totalVnd || price.platformFeeVnd !== Math.round(price.totalVnd * .2) ||
      price.baseFareVnd + price.distanceFeeVnd + price.weightFeeVnd + price.roundingAdjustmentVnd !== price.totalVnd) throw invalid()
  return price
}
export async function requestShipmentQuote(payload: CreateShipmentPayload, signal?: AbortSignal): Promise<ShipmentQuote> {
  const value = await apiClient<unknown>('/shipments/quotes', { method: 'POST', body: JSON.stringify(payload), signal, expectedStatus: 200 })
  if (!isRecord(value) || !hasExactKeys(value, ['id', 'price', 'createdAt', 'expiresAt']) || typeof value.id !== 'string' || !uuid.test(value.id) ||
    !date(value.createdAt) || !date(value.expiresAt) || Date.parse(String(value.expiresAt)) <= Date.parse(String(value.createdAt))) throw invalid()
  return { ...value, price: parseShipmentPrice(value.price) } as ShipmentQuote
}
export async function getShipmentPrice(id: string, signal?: AbortSignal) {
  if (!isShipmentId(id)) throw new ApiError(400, 'INVALID_SHIPMENT_ID')
  const value = await apiClient<unknown>(`/shipments/${id}/pricing`, { signal, expectedStatus: 200 })
  if (!isRecord(value) || !hasExactKeys(value, ['price', 'confirmedAt']) || (value.price === null ? value.confirmedAt !== null : !date(value.confirmedAt))) throw invalid()
  return value.price === null ? null : parseShipmentPrice(value.price)
}
