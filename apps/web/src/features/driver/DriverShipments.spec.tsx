import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { deliverShipment, failShipment, getShipmentById, getShipments, pickupShipment } from '../../api/endpoints/shipments'
import { DriverLayout } from '../../layouts/DriverLayout'
import type { ShipmentDetail, ShipmentPage, ShipmentResponse } from '../../types/shipment-api'
import { AuthContext, type AuthContextType, type UserProfile } from '../auth/context'
import { shipmentFixture } from '../customer/shipment-fixture'
import { DriverPlaceholderPage } from './DriverPlaceholderPage'
import { DriverShipmentDetailPage } from './DriverShipmentDetailPage'

vi.mock('../../api/endpoints/shipments', async original => ({ ...await original<object>(),
  getShipments: vi.fn(), getShipmentById: vi.fn(), pickupShipment: vi.fn(), deliverShipment: vi.fn(), failShipment: vi.fn() }))
const driver: UserProfile = { id: 'firebase-uid', displayName: 'An', email: 'an@example.test', role: 'DRIVER' }
const assigned: ShipmentDetail = { ...shipmentFixture, driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'ASSIGNED', statusHistory: [] }
const picked: ShipmentDetail = { ...assigned, status: 'PICKED_UP' }
const delivered: ShipmentDetail = { ...picked, status: 'DELIVERED', proofOfDeliveryNotes: 'Gửi lễ tân' }
const failed: ShipmentDetail = { ...picked, status: 'DELIVERY_FAILED', failureReason: 'Lý do gốc trên máy chủ',
  failedByRole: 'DRIVER', failedByUserId: picked.driverId }
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(getShipments).mockResolvedValue({ data: [assigned], pagination: { limit: 20, hasMore: false, nextCursor: null } })
  vi.mocked(getShipmentById).mockResolvedValue(assigned)
  vi.mocked(pickupShipment).mockResolvedValue(picked)
  vi.mocked(deliverShipment).mockResolvedValue(delivered)
  vi.mocked(failShipment).mockResolvedValue(failed)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
async function mount(path = '/driver/shipments/' + assigned.id, user: UserProfile | null = driver, withLayout = false) {
  const auth: AuthContextType = { user, token: 'test-token', loading: false, error: null, login: vi.fn(), logout: vi.fn(), refresh: vi.fn() }
  await act(async () => root.render(<StrictMode><AuthContext.Provider value={auth}>
    <MemoryRouter initialEntries={[path]}><Routes>
      <Route element={withLayout ? <DriverLayout /> : undefined}>
        <Route path="/driver" element={<DriverPlaceholderPage />} />
        <Route path="/driver/shipments/:id" element={<DriverShipmentDetailPage />} />
      </Route>
      <Route path="/other" element={<p>Trang khác</p>} />
    </Routes><Link to="/other">Rời trang</Link></MemoryRouter>
  </AuthContext.Provider></StrictMode>))
}
function button(label: string) {
  const result = [...node.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === label)
  if (!result) throw new Error('Missing button: ' + label)
  return result
}
async function click(label: string) { await act(async () => button(label).click()) }
async function enterTrackingNumber(value: string) {
  await act(async () => {
    const input = node.querySelector<HTMLInputElement>('#driver-tracking-number')!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function failureOption(label: string) {
  const option = [...node.querySelectorAll<HTMLInputElement>('input[type="radio"]')].find(input => input.value === label)
  if (!option) throw new Error('Missing failure reason: ' + label)
  return option
}
async function chooseFailureReason(label: string) { await act(async () => failureOption(label).click()) }
async function notes(value: string) {
  await act(async () => {
    const input = node.querySelector('textarea')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>(done => { resolve = done })
  return { promise, resolve }
}

describe('Driver assigned shipments (mock API)', () => {
  it('shows the evening mascot and updates the scene and counts when the driver returns', async () => {
    const hour = vi.spyOn(Date.prototype, 'getHours').mockReturnValue(21)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await mount('/driver')

    const welcome = node.querySelector('.driver-welcome')!
    expect(welcome.getAttribute('data-scene')).toBe('night')
    expect(welcome.textContent).toContain('Chào buổi tối! Bạn còn 1 đơn chờ lấy.')

    hour.mockReturnValue(8)
    vi.mocked(getShipments).mockResolvedValue({ data: [picked], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await act(async () => window.dispatchEvent(new Event('focus')))

    expect(welcome.getAttribute('data-scene')).toBe('delivery')
    expect(welcome.textContent).toContain('Chào buổi sáng! Bạn đang giao 1 đơn.')
    expect(welcome.textContent).toContain('Đi đường an toàn nhé bạn!')
    expect(welcome.textContent).not.toContain('đơn chờ lấy')
  })

  it('uses server scope without Firebase UID filters and links real shipment IDs', async () => {
    await mount('/driver')
    expect(getShipments).toHaveBeenCalledWith({ status: undefined, cursor: undefined, limit: 20 }, expect.any(AbortSignal))
    expect(node.textContent).toContain(assigned.trackingNumber)
    expect(node.querySelector('a[href="/driver/shipments/' + assigned.id + '"]')).not.toBeNull()
    expect(node.textContent).not.toContain('Danh sách đơn chưa được kết nối')
  })
  it('paginates with opaque cursors and resets paging when status changes', async () => {
    vi.mocked(getShipments).mockImplementation(async ({ limit } = {}) => ({
      data: [assigned], pagination: { limit: limit ?? 20, hasMore: limit === 20, nextCursor: limit === 20 ? 'opaque+/=' : null },
    }))
    await mount('/driver'); await click('Trang tiếp')
    expect(getShipments).toHaveBeenLastCalledWith({ status: undefined, cursor: 'opaque+/=', limit: 20 }, expect.any(AbortSignal))
    await act(async () => {
      const select = node.querySelector<HTMLSelectElement>('#driver-shipment-status')!
      select.value = 'PICKED_UP'; select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(getShipments).toHaveBeenLastCalledWith({ status: 'PICKED_UP', cursor: undefined, limit: 20 }, expect.any(AbortSignal))
    expect(button('Trang trước').disabled).toBe(true)
  })
  it('searches by a normalized exact code from the first page and clears only the code filter', async () => {
    vi.mocked(getShipments).mockImplementation(async ({ limit = 20 } = {}) => ({
      data: [assigned], pagination: { limit, hasMore: limit === 20, nextCursor: limit === 20 ? 'next-page' : null },
    }))
    await mount('/driver')
    await act(async () => {
      const select = node.querySelector<HTMLSelectElement>('#driver-shipment-status')!
      select.value = 'ASSIGNED'; select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await click('Trang tiếp')
    const previousListSignal = vi.mocked(getShipments).mock.lastCall![1]!
    vi.mocked(getShipments).mockResolvedValue({ data: [assigned], pagination: { limit: 20, hasMore: false, nextCursor: null } })
    await enterTrackingNumber('  ' + assigned.trackingNumber.toLowerCase() + '  ')
    await click('Tìm đơn')
    expect(previousListSignal.aborted).toBe(true)
    expect(getShipments).toHaveBeenLastCalledWith({ status: 'ASSIGNED', cursor: undefined, limit: 20,
      trackingNumber: assigned.trackingNumber }, expect.any(AbortSignal))
    expect(node.textContent).toContain('Tìm thấy đơn khớp mã vận đơn')
    expect(node.querySelector('.driver-shipment-list a')?.getAttribute('href')).toBe('/driver/shipments/' + assigned.id)
    await click('Xóa tìm kiếm')
    expect(getShipments).toHaveBeenLastCalledWith({ status: 'ASSIGNED', cursor: undefined, limit: 20 }, expect.any(AbortSignal))
    expect(node.querySelector<HTMLInputElement>('#driver-tracking-number')?.value).toBe('')
    expect(button('Trang trước').disabled).toBe(true)
  })
  it('shows an input error for a partial code without sending a request', async () => {
    await mount('/driver')
    vi.mocked(getShipments).mockClear()
    await enterTrackingNumber('PF20261018'); await click('Tìm đơn')
    expect(getShipments).not.toHaveBeenCalled()
    expect(node.querySelector('#driver-tracking-number')?.getAttribute('aria-invalid')).toBe('true')
    expect(node.querySelector('#driver-tracking-error')?.textContent).toContain('nhập đầy đủ mã vận đơn')
    expect(document.activeElement).toBe(node.querySelector('#driver-tracking-number'))
  })
  it('shows loading, read error, retry and a genuine empty state', async () => {
    const pending = deferred<ShipmentPage>(); vi.mocked(getShipments).mockReturnValue(pending.promise)
    await mount('/driver'); expect(node.textContent).toContain('Đang tải đơn được phân công')
    vi.mocked(getShipments).mockRejectedValue(new ApiError(503, 'UNAVAILABLE'))
    await click('Làm mới danh sách'); expect(node.querySelector('[role="alert"]')).not.toBeNull()
    vi.mocked(getShipments).mockResolvedValue({ data: [], pagination: { limit: 20, hasMore: false, nextCursor: null } })
    await click('Thử tải lại danh sách'); expect(node.textContent).toContain('Chưa có đơn trên trang này')
    await act(async () => pending.resolve({ data: [assigned], pagination: { limit: 20, hasMore: false, nextCursor: null } }))
    expect(node.textContent).not.toContain(assigned.trackingNumber)
  })
  it('aborts the old account list and ignores its late result', async () => {
    const pending = deferred<ShipmentPage>(); vi.mocked(getShipments).mockReturnValue(pending.promise)
    await mount('/driver')
    const signals = vi.mocked(getShipments).mock.calls.map(([, signal]) => signal!)
    vi.mocked(getShipments).mockResolvedValue({ data: [], pagination: { limit: 20, hasMore: false, nextCursor: null } })
    await mount('/driver', { ...driver, id: 'other-firebase-uid' })
    expect(signals.every(signal => signal.aborted)).toBe(true)
    await act(async () => pending.resolve({ data: [assigned], pagination: { limit: 20, hasMore: false, nextCursor: null } }))
    expect(node.textContent).not.toContain(assigned.trackingNumber)
  })

  it('refreshes the visible list and marks newly assigned orders from any page once per assignment', async () => {
    const newOrder = { ...assigned, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261203NEW001' }
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const notice = () => node.querySelector('[aria-label="Đơn mới được phân công"]')
    let latest: ShipmentResponse[] = []
    vi.mocked(getShipments).mockImplementation(async query => {
      if (query?.status === 'ASSIGNED' && !query.cursor) {
        return { data: [assigned], pagination: { limit: 100, hasMore: true, nextCursor: 'next-assigned' } }
      }
      return { data: query?.cursor ? latest : [assigned, ...latest],
        pagination: { limit: query?.limit ?? 20, hasMore: false, nextCursor: null } }
    })
    await mount('/driver', driver, true)
    expect(notice()).toBeNull()
    latest = [newOrder]
    const readsBefore = vi.mocked(getShipments).mock.calls.length
    visibility.mockReturnValue('hidden')
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(getShipments).toHaveBeenCalledTimes(readsBefore)

    visibility.mockReturnValue('visible')
    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'))
      window.dispatchEvent(new Event('focus'))
    })
    expect(getShipments).toHaveBeenCalledTimes(readsBefore + 6)
    expect(node.textContent).toContain('Bạn có 1 đơn mới được phân công.')
    expect(node.querySelector('.driver-assignment-heading img')).not.toBeNull()
    expect(node.querySelector('.driver-companion-message')?.textContent).toContain('Bạn còn 2 đơn chờ lấy.')
    expect(notice()?.querySelector('a')?.getAttribute('href')).toBe('/driver/shipments/' + newOrder.id)
    expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(newOrder.trackingNumber)
    await click('Đã xem thông báo')
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()).toBeNull()

    latest = [{ ...newOrder, updatedAt: '2026-12-03T09:05:00.000Z' }]
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()?.textContent).toContain(newOrder.trackingNumber)
    latest = []
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()).toBeNull()
    expect(node.textContent).not.toContain(newOrder.trackingNumber)
  })

  it('keeps the assignment baseline through a failed refresh and discards an old account response', async () => {
    const notice = () => node.querySelector('[aria-label="Đơn mới được phân công"]')
    const newOrder = { ...assigned, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261203NEW002' }
    const page = (...data: ShipmentResponse[]): ShipmentPage => ({ data, pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await mount('/driver', driver, true)
    vi.mocked(getShipments).mockRejectedValue(new ApiError(503, 'UNAVAILABLE'))
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()).toBeNull()

    vi.mocked(getShipments).mockResolvedValue(page(assigned, newOrder))
    await act(async () => window.dispatchEvent(new Event('online')))
    expect(notice()?.textContent).toContain(newOrder.trackingNumber)

    const pending = deferred<ShipmentPage>()
    vi.mocked(getShipments).mockReturnValue(pending.promise)
    await act(async () => window.dispatchEvent(new Event('focus')))
    const oldLookup = vi.mocked(getShipments).mock.calls.filter(([query]) => query?.status === 'ASSIGNED').at(-1)
    vi.mocked(getShipments).mockResolvedValue(page())
    await mount('/driver', { ...driver, id: 'other-firebase-uid' }, true)
    expect(oldLookup?.[1]?.aborted).toBe(true)
    await act(async () => pending.resolve(page(newOrder)))
    expect(notice()).toBeNull()
    expect(node.textContent).not.toContain(newOrder.trackingNumber)
  })
  it('loads every active page and orders the two groups by deadline independently of the history filter', async () => {
    const pickup = { ...assigned, id: 'pickup', trackingNumber: 'PF20261203ABC234' }
    const later = { ...picked, id: 'later', trackingNumber: 'PF20261203ABC235',
      expectedDeliveryAt: '2026-12-03T10:00:00.000Z', isLate: false }
    const overdue = { ...picked, id: 'overdue', trackingNumber: 'PF20261203ABC236',
      expectedDeliveryAt: '2026-12-02T10:00:00.000Z', isLate: true }
    const undated = { ...picked, id: 'undated', trackingNumber: 'PF20261203ABC237' }
    vi.mocked(getShipments).mockImplementation(async ({ status, limit = 20, cursor } = {}) => {
      const nextCursor = limit === 100 && status === 'PICKED_UP' && !cursor ? 'older-active' : null
      const data = limit === 20 ? [delivered] : status === 'ASSIGNED' ? [pickup]
        : cursor ? [overdue] : [undated, later]
      return { data, pagination: { limit, hasMore: nextCursor !== null, nextCursor } }
    })
    await mount('/driver')
    expect(getShipments).toHaveBeenCalledWith({ status: 'PICKED_UP', limit: 100, cursor: 'older-active' }, expect.any(AbortSignal))
    const today = node.querySelector('.driver-today')!
    expect([...today.querySelectorAll('h4')].map(heading => heading.textContent)).toEqual(['Đang giao', 'Chờ lấy hàng'])
    expect([...today.querySelectorAll('a')].map(link => link.getAttribute('href')))
      .toEqual(['/driver/shipments/overdue', '/driver/shipments/later', '/driver/shipments/undated', '/driver/shipments/pickup'])
    expect(today.querySelector('.driver-today-late')?.closest('li')?.textContent).toContain(overdue.trackingNumber)
    expect(today.querySelector('time')?.dateTime).toBe(overdue.expectedDeliveryAt)
    expect(today.textContent).toContain('Chưa có hạn giao')
    expect(today.textContent).not.toContain(delivered.trackingNumber)
    vi.mocked(getShipments).mockClear()
    await act(async () => {
      const select = node.querySelector<HTMLSelectElement>('#driver-shipment-status')!
      select.value = 'DELIVERED'; select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(getShipments).toHaveBeenCalledWith({ status: 'DELIVERED', cursor: undefined, limit: 20 }, expect.any(AbortSignal))
    expect(vi.mocked(getShipments).mock.calls.every(([query]) => query?.limit === 20)).toBe(true)
    expect(node.querySelector('.driver-today')).toBe(today)
    expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(delivered.trackingNumber)
  })
  it('keeps history available when an active group fails and reloads both with the existing refresh', async () => {
    const read = vi.mocked(getShipments)
    read.mockImplementation(async ({ status, limit = 20 } = {}) => {
      if (status === 'PICKED_UP') throw new ApiError(503, 'SERVICE_UNAVAILABLE')
      return { data: [assigned], pagination: { limit, hasMore: false, nextCursor: null } }
    })
    await mount('/driver')
    expect(node.querySelector('.driver-today [role="alert"]')?.textContent).toContain('Chưa tải được việc hôm nay')
    expect(node.querySelector('.driver-companion-message')?.textContent).not.toContain('Hiện chưa có đơn')
    expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(assigned.trackingNumber)
    read.mockResolvedValue({ data: [], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await click('Làm mới danh sách')
    expect(node.querySelector('.driver-today')?.textContent).toContain('Không có đơn đang giao.')
    expect(node.querySelector('.driver-today')?.textContent).toContain('Không có đơn chờ lấy hàng.')
  })
})

describe('Driver pickup/delivery UI (mock API)', () => {
  it('requires a choice and sends the selected preset as the failure reason', async () => {
    vi.mocked(getShipmentById).mockResolvedValue(picked); await mount()
    await click('Báo giao thất bại')
    expect(document.activeElement).toBe(failureOption('Không liên lạc được'))
    await click('Xem lại báo cáo')
    expect(node.querySelector('[role=alert]')?.textContent).toBe('Chọn lý do giao thất bại.')
    expect(document.activeElement).toBe(failureOption('Không liên lạc được'))

    await chooseFailureReason('Sai địa chỉ')
    expect(node.querySelector('#driver-failure-reason')).toBeNull()
    expect(node.querySelector('[role=alert]')).toBeNull()
    await click('Xem lại báo cáo')
    expect(node.querySelector('.driver-shipment-review')?.textContent).toContain('Lý do: Sai địa chỉ')
    expect(failShipment).not.toHaveBeenCalled()
    await click('Hủy xác nhận')
    expect(failureOption('Sai địa chỉ').checked).toBe(true)
    await click('Hủy báo cáo'); await click('Báo giao thất bại')
    expect(node.querySelector('input[type="radio"]:checked')).toBeNull()

    await chooseFailureReason('Không liên lạc được'); await click('Xem lại báo cáo')
    vi.mocked(getShipmentById).mockResolvedValue({ ...failed, failureReason: 'Không liên lạc được' })
    await click('Xác nhận giao thất bại')
    expect(failShipment).toHaveBeenCalledExactlyOnceWith(picked.id, 'Không liên lạc được', expect.any(AbortSignal))
  })
  it('reviews failure reasons, submits once and retains the server outcome after a no-op', async () => {
    vi.mocked(getShipmentById).mockResolvedValue(picked); await mount()
    await click('Báo giao thất bại')
    await chooseFailureReason('Lý do khác')
    await notes('   '); await click('Xem lại báo cáo')
    expect(node.querySelector('[role=alert]')?.textContent).toContain('5 đến 500')
    expect(document.activeElement).toBe(node.querySelector('#driver-failure-reason'))
    expect(failShipment).not.toHaveBeenCalled()
    await notes('  Người nhận từ chối  '); await click('Xem lại báo cáo')
    expect(document.activeElement).toBe(node.querySelector('.driver-shipment-review'))
    await click('Hủy xác nhận')
    expect(document.activeElement).toBe(button('Xem lại báo cáo'))
    expect(failureOption('Lý do khác').checked).toBe(true)
    expect(node.querySelector('textarea')?.value).toBe('Người nhận từ chối')
    await click('Xem lại báo cáo')
    const pending = deferred<ShipmentResponse>(); vi.mocked(failShipment).mockReturnValue(pending.promise)
    await act(async () => { button('Xác nhận giao thất bại').click(); button('Xác nhận giao thất bại').click() })
    expect(failShipment).toHaveBeenCalledExactlyOnceWith(picked.id, 'Người nhận từ chối', expect.any(AbortSignal))
    vi.mocked(getShipmentById).mockResolvedValue(failed)
    await act(async () => pending.resolve(failed))
    expect(node.textContent).toContain('Máy chủ đã xác nhận giao thất bại.')
    expect(node.textContent).toContain(failed.failureReason)
    expect(node.querySelector('form')).toBeNull()
    expect(deliverShipment).not.toHaveBeenCalled()
  })
  it('never retries an uncertain failure and clears the old intent before reading again', async () => {
    vi.mocked(getShipmentById).mockResolvedValue(picked); await mount()
    await click('Báo giao thất bại'); await chooseFailureReason('Không liên lạc được'); await click('Xem lại báo cáo')
    vi.mocked(failShipment).mockRejectedValue(new ApiError(0, 'REQUEST_TIMEOUT'))
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await click('Xác nhận giao thất bại')
    expect(failShipment).toHaveBeenCalledTimes(1)
    expect(node.querySelector('form')).toBeNull()
    expect(node.textContent).not.toContain('Máy chủ đã xác nhận giao thất bại.')
    vi.mocked(getShipmentById).mockResolvedValue(picked); await click('Đọc lại thông tin đơn')
    await click('Báo giao thất bại')
    expect(node.querySelector('input[type="radio"]:checked')).toBeNull()
    expect(failShipment).toHaveBeenCalledTimes(1)
  })
  it('keeps a confirmed failure when the follow-up detail cannot be read', async () => {
    vi.mocked(getShipmentById).mockResolvedValue(picked); await mount()
    await click('Báo giao thất bại'); await chooseFailureReason('Người nhận từ chối'); await click('Xem lại báo cáo')
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await click('Xác nhận giao thất bại')
    expect(node.textContent).toContain('Máy chủ đã xác nhận giao thất bại.')
    expect(node.textContent).toContain(failed.failureReason)
    expect(node.querySelector('form')).toBeNull()
  })
  it.each(['ASSIGNED', 'DELIVERED', 'DELIVERY_FAILED'] as const)('does not offer failure or calling for %s', async status => {
    vi.mocked(getShipmentById).mockResolvedValue({ ...assigned, status }); await mount()
    expect(node.querySelector('.driver-failure-toggle')).toBeNull()
    expect(node.querySelector('a[href^="tel:"]')).toBeNull()
    expect(failShipment).not.toHaveBeenCalled()
  })
  it('requires confirmation, supports cancel, and reads server state/history after pickup', async () => {
    await mount()
    const link = node.querySelector<HTMLAnchorElement>('a[href^="https://www.google.com/maps/dir/"]')!
    const url = new URL(link.href)
    expect(link.textContent).toBe('Chỉ đường đến điểm lấy')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      api: '1',
      destination: `${assigned.pickupLocation.lat},${assigned.pickupLocation.lng}`,
      dir_action: 'navigate',
    })
    expect(link.target).toBe('_blank')
    expect(link.relList.contains('noreferrer')).toBe(true)
    await click('Đã lấy hàng')
    expect(pickupShipment).not.toHaveBeenCalled()
    expect(document.activeElement).toBe(node.querySelector('.driver-shipment-review'))
    await click('Hủy xác nhận'); expect(document.activeElement).toBe(button('Đã lấy hàng'))
    await click('Đã lấy hàng'); vi.mocked(getShipmentById).mockResolvedValue(picked)
    await click('Xác nhận đã lấy hàng')
    expect(pickupShipment).toHaveBeenCalledExactlyOnceWith(assigned.id, expect.any(AbortSignal))
    expect(node.textContent).toContain('Máy chủ đã xác nhận lấy hàng')
    expect(node.textContent).not.toContain('Chỉ đường đến điểm lấy')
    expect(node.querySelector('textarea')).not.toBeNull()
    expect(node.textContent).toContain('Lịch sử trạng thái')
  })
  it('offers a call while delivering, validates notes and keeps the server notes on a no-op', async () => {
    const recipientPhone = '+84901234567'
    vi.mocked(getShipmentById).mockResolvedValue({ ...picked, recipientPhone }); await mount()
    const callLink = node.querySelector('a[href^="tel:"]')
    expect(callLink?.textContent).toBe('Gọi người nhận')
    expect(callLink?.getAttribute('href')).toBe(`tel:${recipientPhone}`)
    await notes('🚚'.repeat(256)); await click('Giao thành công')
    expect(node.querySelector('[role="alert"]')?.textContent).toContain('255')
    expect(deliverShipment).not.toHaveBeenCalled()
    await notes('  Giao cho người nhận  '); await click('Giao thành công')
    vi.mocked(getShipmentById).mockResolvedValue(delivered)
    await click('Xác nhận giao thành công')
    expect(deliverShipment).toHaveBeenCalledExactlyOnceWith(picked.id, 'Giao cho người nhận', expect.any(AbortSignal))
    expect(node.textContent).toContain('Máy chủ đã xác nhận giao thành công')
    expect(node.textContent).toContain('Gửi lễ tân'); expect(node.querySelector('textarea')).toBeNull()
    expect(node.querySelector('a[href^="tel:"]')).toBeNull()
  })
  it.each(['CREATED', 'DELIVERED', 'DELIVERY_FAILED'] as const)('does not offer pickup/deliver for %s', async status => {
    vi.mocked(getShipmentById).mockResolvedValue({ ...assigned, status }); await mount()
    expect(node.querySelector('form')).toBeNull()
    expect(pickupShipment).not.toHaveBeenCalled(); expect(deliverShipment).not.toHaveBeenCalled()
  })
  it.each([new ApiError(404, 'NOT_FOUND'), new ApiError(409, 'INVALID_STATE_TRANSITION'),
    new ApiError(0, 'REQUEST_TIMEOUT'), new ApiError(0, 'NETWORK_ERROR'), new ApiError(503, 'UNAVAILABLE'),
    new ApiError(0, 'INVALID_RESPONSE')])('only reads again after rejected/uncertain POST %s', async cause => {
    await mount(); await click('Đã lấy hàng')
    vi.mocked(pickupShipment).mockRejectedValue(cause); vi.mocked(getShipmentById).mockResolvedValue(picked)
    const before = vi.mocked(getShipmentById).mock.calls.length
    await click('Xác nhận đã lấy hàng')
    expect(pickupShipment).toHaveBeenCalledTimes(1)
    expect(getShipmentById).toHaveBeenCalledTimes(before + 1)
    expect(node.textContent).toContain('Đã đọc lại trạng thái hiện tại')
    expect(node.textContent).not.toContain('Máy chủ đã xác nhận')
    expect(node.querySelector('textarea')?.value).toBe('')
  })
  it('blocks double clicks and preserves a confirmed result through failed history reads', async () => {
    const pending = deferred<ShipmentResponse>(); vi.mocked(pickupShipment).mockReturnValue(pending.promise)
    await mount(); await click('Đã lấy hàng')
    await act(async () => { button('Xác nhận đã lấy hàng').click(); button('Xác nhận đã lấy hàng').click() })
    expect(pickupShipment).toHaveBeenCalledTimes(1)
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(503, 'UNAVAILABLE'))
    await act(async () => pending.resolve(picked))
    expect(node.textContent).toContain('Máy chủ đã xác nhận lấy hàng')
    expect(node.textContent).toContain(assigned.trackingNumber)
    expect(node.querySelector('form')).toBeNull()
    await click('Đọc lại thông tin đơn')
    expect(node.textContent).toContain('Máy chủ đã xác nhận lấy hàng')
  })
  it('clears stale shipment and notes and locks writes after failed reconciliation', async () => {
    vi.mocked(getShipmentById).mockResolvedValue(picked); await mount()
    await notes('Ghi chú cũ'); await click('Giao thành công')
    vi.mocked(deliverShipment).mockRejectedValue(new ApiError(0, 'REQUEST_TIMEOUT'))
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(503, 'UNAVAILABLE'))
    await click('Xác nhận giao thành công')
    expect(node.textContent).not.toContain(assigned.trackingNumber)
    expect(node.querySelector('form')).toBeNull()
    vi.mocked(getShipmentById).mockResolvedValue(picked); await click('Đọc lại thông tin đơn')
    expect(node.querySelector('textarea')?.value).toBe('')
    expect(deliverShipment).toHaveBeenCalledTimes(1)
  })
  it('removes even a confirmed snapshot after access is revoked and does not restore it on later network errors', async () => {
    await mount(); await click('Đã lấy hàng')
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(403, 'FORBIDDEN_RESOURCE'))
    await click('Xác nhận đã lấy hàng')
    expect(node.textContent).not.toContain(assigned.recipientPhone)
    expect(node.textContent).not.toContain(assigned.trackingNumber)
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(503, 'UNAVAILABLE'))
    await click('Đọc lại thông tin đơn')
    expect(node.textContent).not.toContain(assigned.trackingNumber)
  })
  it.each([401, 403, 404])('does not show shipment data when Detail rejects with %s', async status => {
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(status, 'DENIED')); await mount()
    expect(node.querySelector('[role="alert"]')).not.toBeNull()
    expect(node.textContent).not.toContain(assigned.recipientPhone)
    expect(node.querySelector('form')).toBeNull()
  })
  it('aborts a pending POST when leaving the route and ignores late success', async () => {
    const pending = deferred<ShipmentResponse>(); vi.mocked(pickupShipment).mockReturnValue(pending.promise)
    await mount(); await click('Đã lấy hàng'); await click('Xác nhận đã lấy hàng')
    const signal = vi.mocked(pickupShipment).mock.calls[0][1]!
    await act(async () => node.querySelector<HTMLAnchorElement>('a[href="/other"]')!.click())
    expect(signal.aborted).toBe(true)
    const before = vi.mocked(getShipmentById).mock.calls.length
    await act(async () => pending.resolve(picked))
    expect(getShipmentById).toHaveBeenCalledTimes(before)
    expect(node.textContent).not.toContain(assigned.trackingNumber)
  })
  it('clears old account Detail and ignores a late response after sign-out', async () => {
    const pending = deferred<ShipmentDetail>(); vi.mocked(getShipmentById).mockReturnValue(pending.promise)
    await mount(); const signal = vi.mocked(getShipmentById).mock.calls.at(-1)![1]!
    await mount(undefined, null); expect(signal.aborted).toBe(true)
    await act(async () => pending.resolve(assigned))
    expect(node.textContent).toContain('Cần đăng nhập bằng tài khoản Driver')
    expect(node.textContent).not.toContain(assigned.trackingNumber)
  })
  it('aborts a pending write when the Driver account changes', async () => {
    const pending = deferred<ShipmentResponse>(); vi.mocked(pickupShipment).mockReturnValue(pending.promise)
    await mount(); await click('Đã lấy hàng'); await click('Xác nhận đã lấy hàng')
    const signal = vi.mocked(pickupShipment).mock.calls[0][1]!
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(403, 'FORBIDDEN_RESOURCE'))
    await mount(undefined, { ...driver, id: 'new-firebase-uid' })
    expect(signal.aborted).toBe(true)
    await act(async () => pending.resolve(picked))
    expect(node.textContent).not.toContain('Máy chủ đã xác nhận')
    expect(node.textContent).not.toContain(assigned.trackingNumber)
  })
})
