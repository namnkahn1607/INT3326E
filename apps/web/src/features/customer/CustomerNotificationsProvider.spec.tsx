import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getUnreadCount, saveReadReceipts } from '../../api/endpoints/notification-receipts'
import { getNotifications, type NotificationPage } from '../../api/endpoints/notifications'
import { CustomerLayout } from '../../layouts/CustomerLayout'
import { CustomerNotificationsPage } from './CustomerNotificationsPage'
import { loadUnreadNotificationIds } from './customer-notifications'
import { shipmentFixture } from './shipment-fixture'

const auth = vi.hoisted(() => ({ id: 'customer-a' }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { id: auth.id, role: 'CUSTOMER', displayName: 'Phương Em' }, logout: vi.fn() }) }))
vi.mock('../../api/endpoints/notifications', () => ({ getNotifications: vi.fn() }))
vi.mock('../../api/endpoints/notification-receipts', () => ({ getUnreadCount: vi.fn(), saveReadReceipts: vi.fn() }))
const receipts = new Map<string, Set<string>>()
const item = (id: string) => ({ id, shipmentId: shipmentFixture.id, trackingNumber: shipmentFixture.trackingNumber,
  kind: 'CREATED' as const, title: 'Đã tạo đơn', body: 'Đơn hàng đã được tiếp nhận.', createdAt: shipmentFixture.createdAt })
const page = (ids: string[], nextCursor: string | null = null): NotificationPage => ({ data: ids.map(item),
  pagination: { limit: 20, hasMore: nextCursor !== null, nextCursor } })
const storageKey = (id = auth.id) => `parcelflow:customer:${id}:read-notifications`
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.resetAllMocks(); vi.useFakeTimers(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  localStorage.clear(); auth.id = 'customer-a'; receipts.clear()
  vi.mocked(getUnreadCount).mockImplementation(async () => 3 - (receipts.get(auth.id)?.size ?? 0))
  vi.mocked(saveReadReceipts).mockImplementation(async ids => {
    const read = receipts.get(auth.id) ?? new Set<string>(); ids.forEach(id => read.add(id)); receipts.set(auth.id, read)
  })
  vi.mocked(getNotifications).mockResolvedValue(page(['one', 'two', 'three']))
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => {
  await act(async () => root.unmount()); node.remove(); localStorage.clear(); vi.useRealTimers(); vi.unstubAllGlobals()
})
async function mount() {
  await act(async () => root.render(<MemoryRouter initialEntries={['/customer']}><Routes>
    <Route path="/customer" element={<CustomerLayout />}>
      <Route index element={<p>Tổng quan</p>} />
      <Route path="notifications" element={<CustomerNotificationsPage />} />
    </Route>
  </Routes></MemoryRouter>))
}
const badge = () => node.querySelector('.customer-unread-badge')
async function followNotifications() {
  await act(async () => node.querySelector<HTMLAnchorElement>('.pf-home-nav a[href="/customer/notifications"]')!.click())
}

it('counts actual unread notifications across pages and only marks the displayed page as read', async () => {
  vi.mocked(getNotifications).mockImplementation(async cursor => cursor ? page(['three']) : page(['one', 'two'], 'next'))
  await mount()
  expect(badge()?.textContent).toBe('3')
  expect(badge()?.getAttribute('aria-label')).toBe('3 thông báo chưa đọc')
  expect(node.querySelector('.customer-account-avatar')?.textContent).toBe('PE')
  await followNotifications()
  expect(badge()?.textContent).toBe('1')
  expect([...(receipts.get(auth.id) ?? [])]).toEqual(['one', 'two'])
  await act(async () => [...node.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === 'Trang sau')!.click())
  expect(badge()).toBeNull()
  expect([...(receipts.get(auth.id) ?? [])]).toEqual(['one', 'two', 'three'])
})

it('restores receipts after remount and isolates them from another account', async () => {
  await mount(); await followNotifications()
  await act(async () => root.render(<p>Đóng cổng khách hàng</p>))
  await mount(); expect(badge()).toBeNull()
  auth.id = 'customer-b'; await mount()
  expect(badge()?.textContent).toBe('3')
  expect([...(receipts.get('customer-a') ?? [])]).toHaveLength(3)
  expect([...(receipts.get('customer-b') ?? [])]).toEqual([])
})

it('hides an unknown count on read failure and retries through normal polling', async () => {
  vi.mocked(getUnreadCount).mockRejectedValue(new Error('offline'))
  await mount(); expect(badge()).toBeNull()
  vi.mocked(getUnreadCount).mockResolvedValue(1)
  await act(async () => vi.advanceTimersByTimeAsync(10_000))
  expect(badge()?.textContent).toBe('1')
})

it('aborts old-account requests and removes polling when the layout unmounts', async () => {
  let finish!: (value: number) => void
  vi.mocked(getUnreadCount).mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await mount()
  const signal = vi.mocked(getUnreadCount).mock.calls[0][0]!
  auth.id = 'customer-b'; await mount()
  expect(signal.aborted).toBe(true)
  await act(async () => finish(99))
  expect(badge()?.textContent).toBe('3')
  const currentSignal = vi.mocked(getUnreadCount).mock.calls.at(-1)![0]!
  const requests = vi.mocked(getUnreadCount).mock.calls.length
  await act(async () => root.render(<p>Đã rời cổng khách hàng</p>))
  expect(currentSignal.aborted).toBe(true)
  await act(async () => vi.advanceTimersByTimeAsync(30_000))
  expect(getUnreadCount).toHaveBeenCalledTimes(requests)
})

it('syncs server receipts from another window and ignores corrupt browser storage', async () => {
  localStorage.setItem(storageKey(), 'invalid-json')
  await mount(); expect(badge()?.textContent).toBe('3')
  await act(async () => {
    localStorage.setItem(storageKey(), JSON.stringify(['one', 'two']))
    receipts.set(auth.id, new Set(['one', 'two']))
    await vi.advanceTimersByTimeAsync(10_000)
  })
  expect(badge()?.textContent).toBe('1')
})

it('shows 99+ without fetching unnecessary older pages', async () => {
  vi.mocked(getNotifications).mockImplementation(async cursor => {
    const index = cursor ? Number(cursor) : 0
    return page(Array.from({ length: 20 }, (_, id) => String(index * 20 + id)), String(index + 1))
  })
  vi.mocked(getUnreadCount).mockResolvedValue(125)
  await mount()
  expect(badge()?.textContent).toBe('99+')
  expect(getNotifications).not.toHaveBeenCalled()
  expect(getUnreadCount).toHaveBeenCalledTimes(1)
})

it('rejects repeated pagination cursors rather than looping forever', async () => {
  vi.mocked(getNotifications).mockResolvedValue(page(['one'], 'same-cursor'))
  await expect(loadUnreadNotificationIds(new Set(), new AbortController().signal)).rejects.toThrow('Invalid notification pagination')
  expect(getNotifications).toHaveBeenCalledTimes(2)
})

it('keeps the count until the server confirms receipts and allows retry after failure', async () => {
  vi.mocked(saveReadReceipts).mockRejectedValueOnce(new Error('offline'))
  await mount(); await followNotifications()
  expect(badge()?.textContent).toBe('3')
  expect(node.querySelector('[role="alert"]')).not.toBeNull()
  const retry = node.querySelector<HTMLButtonElement>('[role="alert"] button')!
  await act(async () => retry.click())
  expect(saveReadReceipts).toHaveBeenCalledTimes(2)
  expect(badge()).toBeNull()
})
