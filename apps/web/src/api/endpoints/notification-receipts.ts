import { ApiError, apiClient } from '../client'
import { hasExactKeys, isRecord } from './pagination'

export async function getUnreadCount(signal?: AbortSignal): Promise<number> {
  const value = await apiClient<unknown>('/notifications/unread-count', { signal, expectedStatus: 200 })
  if (!isRecord(value) || !hasExactKeys(value, ['unreadCount']) || !Number.isSafeInteger(value.unreadCount) || Number(value.unreadCount) < 0) throw new ApiError(0, 'INVALID_RESPONSE')
  return Number(value.unreadCount)
}
export async function saveReadReceipts(ids: string[], signal?: AbortSignal): Promise<void> {
  const notificationIds = [...new Set(ids)]
  if (!notificationIds.length || notificationIds.length > 100 || notificationIds.some(id => !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))) throw new ApiError(400, 'INVALID_NOTIFICATION_IDS')
  const value = await apiClient<unknown>('/notifications/read-receipts', { method: 'PUT', body: JSON.stringify({ notificationIds }), signal, expectedStatus: 200 })
  if (!isRecord(value) || !hasExactKeys(value, ['markedCount']) || !Number.isSafeInteger(value.markedCount) || Number(value.markedCount) < 0 || Number(value.markedCount) > notificationIds.length) throw new ApiError(0, 'INVALID_RESPONSE')
}
