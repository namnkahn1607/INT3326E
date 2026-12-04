import { ApiError, apiClient } from '../client'
import { hasExactKeys, isRecord } from './pagination'
import { parseShipmentResponse } from './shipments'
import type { ShipmentResponse } from '../../types/shipment-api'

const statuses = ['CREATED', 'ASSIGNED', 'PICKED_UP', 'DELIVERED', 'DELIVERY_FAILED'] as const
const countKeys = [...statuses, 'total', 'active', 'completed', 'overdue']
export interface CustomerOverview {
  generatedAt: string
  counts: Record<string, number>
  activeShipments: { data: ShipmentResponse[]; hasMore: boolean; limit: number }
}
export async function getCustomerOverview({ activeLimit = 1 } = {}, signal?: AbortSignal): Promise<CustomerOverview> {
  const value = await apiClient<unknown>('/customer/overview?activeLimit=' + activeLimit, { signal, expectedStatus: 200 })
  const invalid = () => new ApiError(0, 'INVALID_RESPONSE')
  if (!isRecord(value) || !hasExactKeys(value, ['generatedAt', 'counts', 'activeShipments']) ||
    typeof value.generatedAt !== 'string' || !Number.isFinite(Date.parse(value.generatedAt)) || !isRecord(value.counts) ||
    !hasExactKeys(value.counts, countKeys) || !countKeys.every(key => Number.isSafeInteger((value.counts as Record<string, unknown>)[key]) && Number((value.counts as Record<string, unknown>)[key]) >= 0) ||
    !isRecord(value.activeShipments)) throw invalid()
  const counts = value.counts as Record<string, number>, active = value.activeShipments
  if (counts.total !== statuses.reduce((sum, status) => sum + counts[status], 0) ||
    counts.active !== counts.CREATED + counts.ASSIGNED + counts.PICKED_UP || counts.completed !== counts.DELIVERED + counts.DELIVERY_FAILED || counts.overdue > counts.active ||
    !hasExactKeys(active, ['data', 'limit', 'hasMore']) || active.limit !== activeLimit || typeof active.hasMore !== 'boolean' || !Array.isArray(active.data) || active.data.length > activeLimit) throw invalid()
  const data = active.data.map(parseShipmentResponse)
  if (data.some(row => !['CREATED', 'ASSIGNED', 'PICKED_UP'].includes(row.status)) || new Set(data.map(row => row.id)).size !== data.length ||
    data.length !== Math.min(counts.active, activeLimit) || active.hasMore !== (counts.active > data.length)) throw invalid()
  return { generatedAt: value.generatedAt, counts, activeShipments: { data, hasMore: active.hasMore, limit: activeLimit } }
}
