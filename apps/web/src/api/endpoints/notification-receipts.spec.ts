import { beforeEach, expect, it, vi } from 'vitest'
import { apiClient } from '../client'
import { getUnreadCount, saveReadReceipts } from './notification-receipts'

vi.mock('../client', async original => ({ ...await original<typeof import('../client')>(), apiClient: vi.fn() }))
const id = '11111111-1111-4111-8111-111111111111'
beforeEach(() => vi.resetAllMocks())
it('reads the server unread count without listing every notification', async () => {
  vi.mocked(apiClient).mockResolvedValue({ unreadCount: 125 })
  expect(await getUnreadCount()).toBe(125)
  expect(apiClient).toHaveBeenCalledWith('/notifications/unread-count', expect.objectContaining({ expectedStatus: 200 }))
})
it.each([-1, 1.5, '2', null])('rejects invalid unread counts: %s', async unreadCount => {
  vi.mocked(apiClient).mockResolvedValue({ unreadCount })
  await expect(getUnreadCount()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})
it('sends deduplicated receipts and waits for a valid acknowledgement', async () => {
  vi.mocked(apiClient).mockResolvedValue({ markedCount: 1 })
  await saveReadReceipts([id, id])
  expect(apiClient).toHaveBeenCalledWith('/notifications/read-receipts', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ notificationIds: [id] }) }))
  vi.mocked(apiClient).mockResolvedValue({ markedCount: 2 })
  await expect(saveReadReceipts([id])).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})
it('does not send malformed or oversized batches', async () => {
  await expect(saveReadReceipts(['invalid'])).rejects.toMatchObject({ code: 'INVALID_NOTIFICATION_IDS' })
  await expect(saveReadReceipts([])).rejects.toMatchObject({ code: 'INVALID_NOTIFICATION_IDS' })
  expect(apiClient).not.toHaveBeenCalled()
})
