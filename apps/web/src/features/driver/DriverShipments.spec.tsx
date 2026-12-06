import { StrictMode, act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { getDriverAssignments, respondToAssignment, type DriverAssignment } from '../../api/endpoints/driver-assignments'
import { getDriverTrustConfig } from '../../api/endpoints/driver-trust'
import { deliverShipment, failShipment, getDriverHistorySummary, getShipmentById, getShipments, pickupShipment } from '../../api/endpoints/shipments'
import { MapContainer } from '../../components/map/google-map'
import { DriverLayout } from '../../layouts/DriverLayout'
import type { ShipmentDetail, ShipmentPage, ShipmentResponse } from '../../types/shipment-api'
import { AuthContext, type AuthContextType, type UserProfile } from '../auth/context'
import { shipmentFixture } from '../customer/shipment-fixture'
import { DriverPlaceholderPage } from './DriverPlaceholderPage'
import { DriverShipmentDetailPage } from './DriverShipmentDetailPage'
import { DriverHistoryPage } from './DriverShipments'

vi.mock('../../api/endpoints/shipments', async original => ({ ...await original<object>(),
  getShipments: vi.fn(), getDriverHistorySummary: vi.fn(), getShipmentById: vi.fn(), pickupShipment: vi.fn(),
  deliverShipment: vi.fn(), failShipment: vi.fn() }))
vi.mock('../../api/endpoints/driver-assignments', () => ({ getDriverAssignments: vi.fn(), respondToAssignment: vi.fn() }))
vi.mock('../../api/endpoints/driver-avatar', () => ({
  getDriverAvatar: async () => { throw new ApiError(404, 'RESOURCE_NOT_FOUND') }, replaceDriverAvatar: vi.fn(),
}))
vi.mock('../../api/endpoints/driver-trust', async original => ({ ...await original<object>(), getDriverTrustConfig: vi.fn() }))
vi.mock('../../api/endpoints/pricing', () => ({ getShipmentPrice: async () => null }))
vi.mock('../../components/map/OpenFreeMapBaseLayer', () => ({ OpenFreeMapBaseLayer: () => null }))
const driver: UserProfile = { id: 'firebase-uid', displayName: 'An', email: 'an@example.test', role: 'DRIVER' }
const assigned: ShipmentDetail = { ...shipmentFixture, driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'ASSIGNED', statusHistory: [] }
const activeShipments = [assigned, ...Array.from({ length: 20 }, (_, index) => ({ ...assigned, id: 'assigned-' + index }))]
const firstOffer: DriverAssignment = { offerId: 'c4de9ba8-7112-403c-aaa7-3e573d9b6740',
  shipmentId: assigned.id, trackingNumber: 'PF20261203ABC734', status: 'PENDING',
  pickupAddress: assigned.pickupAddress, dropoffAddress: assigned.dropoffAddress, resolvedAt: null,
  serverNow: '2026-12-04T10:00:00.000Z', expiresAt: '2026-12-04T10:00:30.000Z' }
const offerPage = (...data: DriverAssignment[]) => ({ data, nextCursor: null })
const picked: ShipmentDetail = { ...assigned, status: 'PICKED_UP' }
const delivered: ShipmentDetail = { ...picked, status: 'DELIVERED', proofOfDeliveryNotes: 'Gửi lễ tân' }
const failed: ShipmentDetail = { ...picked, status: 'DELIVERY_FAILED', failureReason: 'Lý do gốc trên máy chủ',
  failedByRole: 'DRIVER', failedByUserId: picked.driverId }
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(getDriverTrustConfig).mockResolvedValue({ enabled: false })
  vi.mocked(getShipments).mockResolvedValue({ data: [assigned], pagination: { limit: 20, hasMore: false, nextCursor: null } })
  vi.mocked(getDriverHistorySummary).mockResolvedValue({ delivered: 24, failed: 3 })
  vi.mocked(getShipmentById).mockResolvedValue(assigned)
  vi.mocked(getDriverAssignments).mockResolvedValue(offerPage())
  vi.mocked(respondToAssignment).mockResolvedValue(undefined)
  vi.mocked(pickupShipment).mockResolvedValue(picked)
  vi.mocked(deliverShipment).mockResolvedValue(delivered)
  vi.mocked(failShipment).mockResolvedValue(failed)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })
async function mount(path = '/driver/shipments/' + assigned.id, user: UserProfile | null = driver, withLayout = false,
  overview: ReactNode = <DriverPlaceholderPage />) {
  const auth: AuthContextType = { user, token: 'test-token', loading: false, error: null, login: vi.fn(), logout: vi.fn(), refresh: vi.fn() }
  await act(async () => root.render(<StrictMode><AuthContext.Provider value={auth}>
    <MemoryRouter initialEntries={[path]}><Routes>
      <Route element={withLayout ? <DriverLayout /> : undefined}>
        <Route path="/driver" element={overview} />
        <Route path="/driver/history" element={<DriverHistoryPage />} />
        <Route path="/driver/shipments/:id" element={<DriverShipmentDetailPage />} />
      </Route>
      <Route path="/other" element={<p>Trang khác</p>} />
    </Routes><Link to="/other">Rời trang</Link></MemoryRouter>
  </AuthContext.Provider></StrictMode>))
}
function button(label: string) {
  const result = [...node.querySelectorAll<HTMLButtonElement>('button')].find(item =>
    item.textContent === label || item.getAttribute('aria-label') === label)
  if (!result) throw new Error('Missing button: ' + label)
  return result
}
async function click(label: string) { await act(async () => button(label).click()) }
async function openOrderHistory() {
  const historyTab = node.querySelector<HTMLAnchorElement>('.driver-navigation a[href="/driver?view=history"]')!
  await act(async () => historyTab.click())
  expect(historyTab.getAttribute('aria-current')).toBe('page')
}
async function enterSearch(value: string) {
  await act(async () => {
    const input = node.querySelector<HTMLInputElement>('#driver-shipment-search')!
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
  it.each([
    [4, 'tối'], [5, 'sáng'], [11, 'sáng'], [12, 'trưa'],
    [13, 'trưa'], [14, 'chiều'], [17, 'chiều'], [18, 'tối'],
  ] as const)('greets the driver at %i:00 with the %s greeting', async (hour, period) => {
    vi.spyOn(Date.prototype, 'getHours').mockReturnValue(hour)
    await mount('/driver')
    expect(node.querySelector('.driver-overview .driver-greeting')?.textContent).toBe(`Chào buổi ${period}, An`)
  })

  it('keeps swipes that start on the map separate from mobile tab navigation', async () => {
    vi.stubGlobal('innerWidth', 390)
    vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
    await mount('/driver', driver, true, <>
      <MapContainer center={[21, 105]} />
      <p id="swipe-area">Nội dung trang</p>
    </>)
    const map = node.querySelector('.google-map-canvas')!
    const content = node.querySelector('#swipe-area')!
    const currentTab = () => node.querySelector('nav [aria-current="page"]')?.getAttribute('href')
    const swipeLeft = (target: Element) => act(async () => {
      target.dispatchEvent(Object.assign(new Event('touchstart', { bubbles: true }), {
        touches: [{ clientX: 240, clientY: 110 }],
      }))
      target.dispatchEvent(Object.assign(new Event('touchend', { bubbles: true }), {
        touches: [], changedTouches: [{ clientX: 100, clientY: 110 }],
      }))
    })

    expect([...node.querySelectorAll('.driver-navigation a')].map(link => link.textContent))
      .toEqual(['Lịch sử', 'Đơn mới', 'Trang chủ', 'Bản đồ', 'Cài đặt'])
    expect(currentTab()).toBe('/driver')
    await swipeLeft(map)
    expect(currentTab()).toBe('/driver')
    await swipeLeft(content)
    expect(currentTab()).toBe('/driver?view=map')
    await swipeLeft(content)
    expect(currentTab()).toBe('/driver?view=profile')
    expect(node.querySelector('main h1')?.textContent).toBe('Cài đặt')
  })

  it('shows one actionable stop per active shipment and chooses the earliest delivery across pages', async () => {
    const early = { ...picked, id: 'early-delivery', trackingNumber: 'PF20261205ABC235',
      dropoffAddress: '55 Trần Hưng Đạo, Hà Nội', expectedDeliveryAt: '2026-12-05T07:00:00.000Z' }
    const later = { ...picked, id: 'later-delivery', trackingNumber: 'PF20261205ABC236',
      dropoffAddress: '90 Kim Mã, Hà Nội', expectedDeliveryAt: '2026-12-05T08:00:00.000Z' }
    vi.mocked(getShipments).mockImplementation(async query => query?.cursor
      ? { data: [early], pagination: { limit: 100, hasMore: false, nextCursor: null } }
      : { data: [assigned, later, delivered], pagination: { limit: 100, hasMore: true, nextCursor: 'page-2' } })
    await mount('/driver?view=map', driver, true)
    await act(async () => { await import('./DriverMapPage') })
    const selected = () => node.querySelector('#driver-map-stop-title')?.textContent
    expect(selected()).toBe('55 Trần Hưng Đạo')
    expect(node.querySelectorAll('.tracking-pin-shell')).toHaveLength(3)
    expect(node.querySelectorAll('.driver-map-stops li')).toHaveLength(3)
    expect(getShipments).toHaveBeenCalledWith({ cursor: 'page-2', limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(node.querySelector('.driver-navigation [aria-current="page"]')?.textContent).toBe('Bản đồ')

    const pickupPin = node.querySelector<HTMLElement>('.tracking-pin-shell[title="Điểm lấy · ' + assigned.trackingNumber + '"]')!
    await act(async () => pickupPin.click())
    expect(selected()).toBe(assigned.pickupAddress)
    const detail = node.querySelector<HTMLAnchorElement>('.driver-map-actions a')!
    expect(detail.getAttribute('href')).toBe('/driver/shipments/' + assigned.id)
    await act(async () => detail.click())
    const back = node.querySelector<HTMLAnchorElement>('.driver-back')!
    expect(back.getAttribute('href')).toBe('/driver?view=map&shipmentId=' + assigned.id)
    await act(async () => back.click())
    expect(selected()).toBe(assigned.pickupAddress)
  })

  it('keeps the selected delivery visible when GPS is unavailable', async () => {
    vi.mocked(getShipments).mockResolvedValue({ data: [picked], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await mount('/driver?view=map', driver, true)
    await act(async () => { await import('./DriverMapPage') })
    await click('Chỉ đường')
    expect(node.querySelector('#driver-map-directions')?.textContent).toContain('Chưa có vị trí mới')
    expect(node.querySelector('#driver-map-stop-title')?.textContent).toBe(picked.dropoffAddress)
    expect(node.querySelectorAll('.tracking-pin-shell')).toHaveLength(1)
  })

  it('updates the greeting and active shipments when the driver returns', async () => {
    const hour = vi.spyOn(Date.prototype, 'getHours').mockReturnValue(21)
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    await mount('/driver')

    const greeting = node.querySelector('.driver-overview .driver-greeting')!
    expect(greeting.textContent).toBe(`Chào buổi tối, ${driver.displayName}`)
    expect(node.querySelector('.driver-overview h1')?.textContent).toBe('Đơn đang xử lý')
    expect(node.querySelector('.driver-shipment-list [data-status]')?.getAttribute('data-status')).toBe('ASSIGNED')

    hour.mockReturnValue(8)
    vi.mocked(getShipments).mockResolvedValue({ data: [picked], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await act(async () => window.dispatchEvent(new Event('focus')))

    expect(greeting.textContent).toBe(`Chào buổi sáng, ${driver.displayName}`)
    expect(node.querySelector('.driver-shipment-list [data-status]')?.getAttribute('data-status')).toBe('PICKED_UP')
    expect(node.querySelector('.driver-shipment-list a')?.textContent).toBe('Tiếp tục giao')
  })

  it('uses server scope without Firebase UID filters and links real shipment IDs', async () => {
    await mount('/driver')
    expect(getShipments).toHaveBeenCalledWith({ status: undefined, cursor: undefined, limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(node.textContent).toContain(assigned.trackingNumber)
    expect(node.querySelector('a[href="/driver/shipments/' + assigned.id + '"]')).not.toBeNull()
    expect(node.textContent).not.toContain('Danh sách đơn chưa được kết nối')
  })
  it('follows opaque API cursors and resets the displayed page when status changes', async () => {
    const read = vi.mocked(getShipments)
    read.mockImplementation(async ({ status, cursor } = {}) => {
      const nextCursor = status || cursor ? null : 'opaque+/='
      const data = status === 'PICKED_UP' ? [picked] : cursor ? activeShipments.slice(20) : activeShipments.slice(0, 20)
      return { data, pagination: { limit: 100, hasMore: nextCursor !== null, nextCursor } }
    })
    await mount('/driver')
    expect(read).toHaveBeenLastCalledWith({ status: undefined, cursor: 'opaque+/=', limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(node.querySelectorAll('.driver-shipment-list > li')).toHaveLength(20)
    read.mockClear()
    await click('Trang tiếp')
    expect(read).not.toHaveBeenCalled()
    expect(node.querySelector('.driver-list-count')?.textContent).toBe('1 đơn trên trang 2.')
    expect(node.querySelector('.driver-shipment-list a')?.getAttribute('href')).toBe('/driver/shipments/assigned-19')
    expect(node.querySelector('#driver-shipment-status')).toBeNull()
    await act(async () => {
      node.querySelector<HTMLButtonElement>('.driver-stat-card[data-tone="delivering"]')!.click()
    })
    expect(read).toHaveBeenLastCalledWith({ status: 'PICKED_UP', cursor: undefined, limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(node.querySelector('.driver-list-count')?.textContent).toBe('1 đơn trên trang 1.')
    expect(button('Trang trước').disabled).toBe(true)
  })
  it('filters automatically as the driver types trimmed text and clears it while retaining status', async () => {
    vi.mocked(getShipments).mockResolvedValue({ data: activeShipments, pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await mount('/driver')
    await act(async () => {
      node.querySelector<HTMLButtonElement>('.driver-stat-card[data-tone="pickup"]')!.click()
    })
    await click('Trang tiếp')
    const previousListSignal = vi.mocked(getShipments).mock.lastCall![1]!
    vi.mocked(getShipments).mockResolvedValue({ data: [assigned], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await enterSearch('  ' + assigned.trackingNumber.toLowerCase() + '  ')
    await act(async () => new Promise(resolve => window.setTimeout(resolve, 350)))
    expect(previousListSignal.aborted).toBe(true)
    expect(getShipments).toHaveBeenLastCalledWith({ status: 'ASSIGNED', cursor: undefined, limit: 100, driverView: 'active',
      search: assigned.trackingNumber.toLowerCase() }, expect.any(AbortSignal))
    expect(node.textContent).toContain('1 đơn trên trang 1.')
    expect(node.querySelector('.driver-shipment-list a')?.getAttribute('href')).toBe('/driver/shipments/' + assigned.id)
    await click('Xóa tìm kiếm')
    expect(getShipments).toHaveBeenLastCalledWith({ status: 'ASSIGNED', cursor: undefined, limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(node.querySelector<HTMLInputElement>('#driver-shipment-search')?.value).toBe('')
    expect(button('Trang trước').disabled).toBe(true)
  })
  it('shows an input error for an oversized search without sending a request', async () => {
    await mount('/driver')
    vi.mocked(getShipments).mockClear()
    await enterSearch('a'.repeat(256))
    await act(async () => {
      node.querySelector<HTMLFormElement>('.driver-shipment-search')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(getShipments).not.toHaveBeenCalled()
    expect(node.querySelector('#driver-shipment-search')?.getAttribute('aria-invalid')).toBe('true')
    expect(node.querySelector('#driver-shipment-search-error')?.textContent).toContain('tối đa 255 ký tự')
    expect(document.activeElement).toBe(node.querySelector('#driver-shipment-search'))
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

  it('finds a new offer on a later page while another tab is open and dismisses it once', async () => {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible')
    const notice = () => node.querySelector('[aria-label="Đơn mới được phân công"]')
    const badge = () => node.querySelector('.driver-navigation-badge')?.textContent
    await mount('/driver?view=history', driver, true)
    expect(notice()).toBeNull()
    expect(badge()).toBeUndefined()
    let latest = firstOffer
    const earlier = { ...firstOffer, shipmentId: 'other-shipment', trackingNumber: 'PF20261203ABC735',
      offerId: 'f76dbe18-700d-437e-8dca-9a34622b0e2f' }
    vi.mocked(getDriverAssignments).mockImplementation(async (view, cursor) => {
      if (view === 'history') return offerPage()
      if (cursor) return offerPage(latest)
      return { data: [earlier], nextCursor: 'next-page' }
    })
    const readsBefore = vi.mocked(getDriverAssignments).mock.calls.length
    visibility.mockReturnValue('hidden')
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(getDriverAssignments).toHaveBeenCalledTimes(readsBefore)
    visibility.mockReturnValue('visible')
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(notice()?.querySelector('li:last-child a')?.getAttribute('href')).toBe('/driver?view=pending&trackingNumber=' + latest.trackingNumber)
    expect(notice()?.querySelector('img')).toBeNull()
    expect(badge()).toBe('2')
    expect(node.querySelector('#driver-pending-count')?.textContent).toBe('2 đơn chờ phản hồi')
    await click('Đã xem thông báo')
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()).toBeNull()
    expect(badge()).toBe('2')
    latest = { ...latest, offerId: 'bdbbd3f5-92b6-4085-9a3c-ec919d62a10b' }
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()?.textContent).toContain(latest.trackingNumber)
    vi.mocked(getDriverAssignments).mockResolvedValue(offerPage())
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()).toBeNull()
    expect(badge()).toBeUndefined()
  })
  it('keeps notices through a failed refresh and discards an old account response', async () => {
    const notice = () => node.querySelector('[aria-label="Đơn mới được phân công"]')
    vi.mocked(getDriverAssignments).mockResolvedValue(offerPage(firstOffer))
    await mount('/driver', driver, true)
    vi.mocked(getDriverAssignments).mockRejectedValue(new ApiError(503, 'UNAVAILABLE'))
    await act(async () => window.dispatchEvent(new Event('focus')))
    expect(notice()?.textContent).toContain(firstOffer.trackingNumber)
    expect(node.querySelector('.driver-navigation-badge')?.textContent).toBe('1')

    const pending = deferred<ReturnType<typeof offerPage>>()
    vi.mocked(getDriverAssignments).mockReturnValue(pending.promise)
    await act(async () => window.dispatchEvent(new Event('online')))
    const oldLookup = vi.mocked(getDriverAssignments).mock.lastCall
    vi.mocked(getDriverAssignments).mockResolvedValue(offerPage())
    await mount('/driver', { ...driver, id: 'other-firebase-uid' }, true)
    expect(oldLookup?.[3]?.aborted).toBe(true)
    await act(async () => pending.resolve(offerPage(firstOffer)))
    expect(notice()).toBeNull()
    expect(node.querySelector('.driver-navigation-badge')).toBeNull()
  })
  it('shows the server countdown, confirms the decision and displays both kinds of closed offers', async () => {
    vi.mocked(getDriverAssignments).mockResolvedValue(offerPage(firstOffer))
    await mount('/driver?view=pending', driver, true)
    expect(node.querySelector('[role="timer"]')?.textContent).toBe('Còn 30 giây để phản hồi')
    vi.mocked(getDriverAssignments).mockResolvedValue(offerPage())
    await click('Chấp nhận')
    expect(respondToAssignment).toHaveBeenCalledWith(firstOffer.offerId, 'ACCEPTED', expect.any(AbortSignal))
    expect(node.textContent).toContain('Đã chấp nhận đơn')
    const closed = { ...firstOffer, pickupAddress: null, dropoffAddress: null, resolvedAt: firstOffer.expiresAt }
    vi.mocked(getDriverAssignments).mockResolvedValue(offerPage({ ...closed, status: 'EXPIRED' },
      { ...closed, status: 'REJECTED', offerId: 'bdbbd3f5-92b6-4085-9a3c-ec919d62a10b' }))
    await openOrderHistory()
    expect(node.textContent).toContain('Đã từ chối')
    expect(node.textContent).toContain('Hết thời gian phản hồi')
    expect(node.querySelectorAll('.driver-compact-card')).toHaveLength(2)
    expect(node.querySelector('.driver-compact-card .driver-home-stops')).toBeNull()
  })
  it('ranks active shipments in home cards without a panel backdrop and keeps history cards aligned', async () => {
    const pickup = { ...assigned, id: 'pickup', trackingNumber: 'PF20261203ABC234',
      expectedDeliveryAt: '2026-12-01T10:00:00.000Z', isLate: true }
    const later = { ...picked, id: 'later', trackingNumber: 'PF20261203ABC235',
      dropoffAddress: '42 Nguyễn Chí Thanh, Ngọc Khánh, Hà Nội',
      expectedDeliveryAt: '2026-12-03T10:00:00.000Z', isLate: false }
    const overdue = { ...picked, id: 'overdue', trackingNumber: 'PF20261203ABC236',
      expectedDeliveryAt: '2026-12-02T10:00:00.000Z', isLate: true }
    const undated = { ...picked, id: 'undated', trackingNumber: 'PF20261203ABC237', pickupAddress: '', recipientName: '  ' }
    vi.mocked(getShipments).mockImplementation(async ({ driverView, limit = 20, cursor } = {}) => {
      const nextCursor = driverView === 'active' && !cursor ? 'older-active' : null
      const data = driverView === 'history' ? [delivered] : cursor ? [overdue] : [pickup, undated, later]
      return { data, pagination: { limit, hasMore: nextCursor !== null, nextCursor } }
    })
    await mount('/driver', driver, true)
    expect(getShipments).toHaveBeenCalledWith({ status: undefined, limit: 100, cursor: 'older-active', driverView: 'active' }, expect.any(AbortSignal))
    expect(node.querySelectorAll('.driver-shipment-list')).toHaveLength(1)
    expect(node.querySelector('#driver-shipments-title')?.textContent).toBe('Đơn đang xử lý')
    expect(node.querySelector('.driver-orders')?.classList.contains('driver-panel')).toBe(false)
    expect(node.textContent).not.toContain('Việc hôm nay')
    const list = node.querySelector('.driver-shipment-list')!
    expect([...list.querySelectorAll('a')].map(link => link.getAttribute('href')))
      .toEqual(['/driver/shipments/overdue', '/driver/shipments/later', '/driver/shipments/undated', '/driver/shipments/pickup'])
    expect(list.querySelector('.driver-card-late')?.closest('li')?.textContent).toContain(overdue.trackingNumber)
    expect(list.querySelector('a')?.textContent).toBe('Tiếp tục giao')
    expect(list.children[0].textContent).toContain('Đã lấy hàng')
    expect(list.children[1].querySelector('.driver-home-dropoff-primary')?.textContent).toBe('42 Nguyễn Chí Thanh')
    expect(list.children[1].querySelector('.driver-home-dropoff-secondary')?.textContent).toBe('Ngọc Khánh, Hà Nội')
    expect(list.children[3].textContent).toContain('Điểm lấy')
    expect(list.children[3].querySelector('a')?.textContent).toBe('Xem đơn lấy hàng')
    const card = list.children[2]!
    expect(card.className).toBe('driver-home-card')
    expect(card.querySelector('.driver-card-address')?.textContent).toBe('...')
    expect(card.querySelector('.driver-home-recipient-name')?.textContent).toBe('...')
    expect(list.textContent).not.toContain(delivered.trackingNumber)
    vi.mocked(getShipments).mockClear()
    await openOrderHistory()
    await click('Giao thành công: 24 đơn')
    expect(button('Giao thành công: 24 đơn').getAttribute('aria-pressed')).toBe('true')
    expect(getShipments).toHaveBeenCalledWith({ status: 'DELIVERED', cursor: undefined, limit: 20, driverView: 'history' }, expect.any(AbortSignal))
    expect(vi.mocked(getShipments).mock.calls.every(([query]) => query?.limit === 20)).toBe(true)
    const historyOrders = node.querySelector('.driver-orders')!
    expect(historyOrders.classList.contains('driver-panel')).toBe(false)
    expect(historyOrders.getAttribute('aria-labelledby')).toBe(node.querySelector('main h1')?.id)
    expect([...historyOrders.querySelectorAll('h2')].map(heading => heading.textContent))
      .toEqual(['Đơn đã kết thúc', 'Lượt gán đã kết thúc'])
    const historyCard = historyOrders.querySelector('.driver-shipment-list > li')!
    expect(historyCard.getAttribute('data-tone')).toBe('history')
    expect(historyCard.textContent).toContain(delivered.trackingNumber)
    expect([...historyCard.children].map(child => child.className)).toEqual(['driver-home-card-head', 'driver-home-card-body'])
    expect(historyCard.textContent).toContain('Hạn giao...')
    vi.mocked(getShipmentById).mockResolvedValue(delivered)
    await act(async () => node.querySelector<HTMLAnchorElement>('.driver-shipment-list a')!.click())
    expect(node.querySelector('.driver-back')?.textContent).toContain('Về lịch sử')
    await act(async () => node.querySelector<HTMLAnchorElement>('.driver-back')!.click())
    expect(node.querySelector('main h1')?.textContent).toBe('Lịch sử')
    expect(node.querySelector('.driver-navigation [aria-current="page"]')?.getAttribute('href')).toBe('/driver?view=history')
  })
  it('returns to the standalone history page after opening a completed order', async () => {
    vi.mocked(getShipments).mockResolvedValue({ data: [delivered], pagination: { limit: 20, hasMore: false, nextCursor: null } })
    vi.mocked(getShipmentById).mockResolvedValue(delivered)
    await mount('/driver/history', driver, true)
    await act(async () => node.querySelector<HTMLAnchorElement>('.driver-shipment-list a')!.click())
    const back = node.querySelector<HTMLAnchorElement>('.driver-back')!
    expect(back.getAttribute('href')).toBe('/driver/history')
    await act(async () => back.click())
    expect(node.querySelector('main h1')?.textContent).toBe('Lịch sử đơn hàng')
  })
  it('keeps history filters usable while the totals are unavailable and retries on refresh', async () => {
    const stats = vi.mocked(getDriverHistorySummary)
    stats.mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await mount('/driver?view=history')
    expect(node.textContent).toContain('Chưa tải được thống kê')
    await click('Giao thất bại: chưa có số liệu')
    expect(getShipments).toHaveBeenLastCalledWith({ status: 'DELIVERY_FAILED', cursor: undefined, limit: 20, driverView: 'history' },
      expect.any(AbortSignal))
    stats.mockResolvedValue({ delivered: 0, failed: 3 })
    await click('Làm mới danh sách')
    expect(node.textContent).not.toContain('Chưa tải được thống kê')
    expect(button('Giao thành công: 0 đơn').getAttribute('aria-pressed')).toBe('false')
    expect(button('Giao thất bại: 3 đơn').getAttribute('aria-pressed')).toBe('true')
    await click('Giao thất bại: 3 đơn')
    expect(getShipments).toHaveBeenLastCalledWith({ status: undefined, cursor: undefined, limit: 20, driverView: 'history' },
      expect.any(AbortSignal))
  })
  it('retries the whole active result when a later API page fails', async () => {
    const read = vi.mocked(getShipments)
    read.mockImplementation(async ({ cursor } = {}) => {
      if (cursor) throw new ApiError(503, 'SERVICE_UNAVAILABLE')
      return { data: [assigned], pagination: { limit: 100, hasMore: true, nextCursor: 'later' } }
    })
    await mount('/driver')
    expect(node.querySelector('[role="alert"]')?.textContent).toContain('Chưa kết nối được máy chủ')
    expect(node.querySelector('.driver-shipment-list')).toBeNull()
    read.mockResolvedValue({ data: [assigned], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await click('Làm mới danh sách')
    expect(read.mock.lastCall?.[0]?.cursor).toBeUndefined()
    expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(assigned.trackingNumber)
  })
  it('shows delivering and waiting-pickup counts below the active heading and toggles status filters', async () => {
    const read = vi.mocked(getShipments)
    const pending = deferred<ShipmentPage>()
    read.mockReturnValue(pending.promise)
    await mount('/driver', driver, true)

    const statCards = () => [...node.querySelectorAll<HTMLButtonElement>('.driver-overview-stats .driver-stat-card')]
    expect(statCards().map(card => card.querySelector('.driver-stat-label')?.textContent)).toEqual(['Đang giao', 'Chờ lấy hàng'])
    expect(statCards().map(card => card.querySelector('.driver-stat-value')?.textContent)).toEqual(['—', '—'])
    expect(node.querySelector('#driver-shipments-title')?.nextElementSibling?.className).toBeUndefined()
    expect(node.querySelector('.driver-overview-header')?.nextElementSibling?.className).toBe('driver-overview-stats')

    const firstPicked = { ...picked, id: 'picked-1', trackingNumber: 'PF20261203ABC738' }
    const secondPicked = { ...picked, id: 'picked-2', trackingNumber: 'PF20261203ABC739' }
    await act(async () => pending.resolve({ data: [assigned, firstPicked, secondPicked], pagination: { limit: 100, hasMore: false, nextCursor: null } }))
    expect(statCards().map(card => card.querySelector('.driver-stat-value')?.textContent)).toEqual(['2', '1'])

    read.mockResolvedValue({ data: [firstPicked, secondPicked], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await act(async () => statCards()[0].click())
    expect(read).toHaveBeenLastCalledWith({ status: 'PICKED_UP', cursor: undefined, limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(statCards()[0].getAttribute('aria-pressed')).toBe('true')
    expect(statCards()[1].getAttribute('aria-pressed')).toBe('false')
    expect(statCards().map(card => card.querySelector('.driver-stat-value')?.textContent)).toEqual(['2', '1'])

    read.mockResolvedValue({ data: [assigned], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await act(async () => statCards()[1].click())
    expect(read).toHaveBeenLastCalledWith({ status: 'ASSIGNED', cursor: undefined, limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(statCards()[1].getAttribute('aria-pressed')).toBe('true')
    expect(statCards().map(card => card.querySelector('.driver-stat-value')?.textContent)).toEqual(['2', '1'])

    read.mockResolvedValue({ data: [assigned, firstPicked, secondPicked], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await act(async () => statCards()[1].click())
    expect(read).toHaveBeenLastCalledWith({ status: undefined, cursor: undefined, limit: 100, driverView: 'active' }, expect.any(AbortSignal))
    expect(statCards().every(card => card.getAttribute('aria-pressed') === 'false')).toBe(true)

    await openOrderHistory()
    expect(node.querySelector('[aria-label="Thống kê đơn đang xử lý"]')).toBeNull()
    expect(statCards().map(card => card.querySelector('.driver-stat-label')?.textContent))
      .toEqual(['Giao thành công', 'Giao thất bại'])
  })

  it('shows pending offer statistics on the assigned tab and updates immediately after responding', async () => {
    const read = vi.mocked(getDriverAssignments)
    const pending = deferred<{ data: DriverAssignment[]; nextCursor: string | null }>()
    read.mockReturnValue(pending.promise)
    await mount('/driver?view=pending', driver, true)

    const heading = node.querySelector('main h1')
    const orders = node.querySelector('.driver-orders')
    expect(heading?.textContent).toBe('Đơn mới')
    expect(orders?.getAttribute('aria-labelledby')).toBe(heading?.id)
    expect(orders?.querySelector('h2')).toBeNull()

    const stats = () => node.querySelector<HTMLElement>('.driver-pending-stats .driver-pending-card')
    expect(stats()?.getAttribute('data-state')).toBe('loading')
    expect(stats()?.querySelector('.driver-stat-value')?.textContent).toBe('—')
    expect(stats()?.querySelector('.driver-stat-pill')).toBeNull()

    const secondOffer: DriverAssignment = {
      ...firstOffer,
      offerId: 'bdbbd3f5-92b6-4085-9a3c-ec919d62a10b',
      shipmentId: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAY',
      trackingNumber: 'PF20261203ABC739',
    }
    read.mockImplementation(async (view, cursor, trackingNumber) => {
      if (view !== 'pending') return offerPage()
      if (trackingNumber) return offerPage(firstOffer)
      if (cursor) return offerPage(secondOffer)
      return { data: [firstOffer], nextCursor: 'f76dbe18-700d-437e-8dca-9a34622b0e2f' }
    })
    await act(async () => pending.resolve({ data: [firstOffer], nextCursor: 'f76dbe18-700d-437e-8dca-9a34622b0e2f' }))
    expect(stats()?.getAttribute('data-state')).toBe('pending')
    expect(stats()?.querySelector('.driver-stat-value')?.textContent).toBe('2')
    expect(stats()?.querySelector('.driver-stat-pill')?.textContent).toBe('Cần xác nhận')

    read.mockResolvedValue(offerPage(secondOffer))
    await click('Chấp nhận')
    expect(stats()?.getAttribute('data-state')).toBe('pending')
    expect(stats()?.querySelector('.driver-stat-value')?.textContent).toBe('1')

    read.mockResolvedValue(offerPage())
    await click('Từ chối')
    expect(stats()?.getAttribute('data-state')).toBe('empty')
    expect(stats()?.querySelector('.driver-stat-value')?.textContent).toBe('0')
    expect(stats()?.querySelector('.driver-stat-pill')).toBeNull()

    await act(async () => node.querySelector<HTMLAnchorElement>('a[href="/driver"]')!.click())
    expect(stats()).toBeNull()
  })

  it('searches pending and history offers by partial code, address, or recipient name', async () => {
    const read = vi.mocked(getDriverAssignments)
    const matchingOffer: DriverAssignment = {
      ...firstOffer,
      pickupAddress: '12 Đường Số 7, Cầu Giấy',
      dropoffAddress: '18 Phố Bạch Mai, Hai Bà Trưng',
    }
    read.mockImplementation(async (view, _cursor, _trackingNumber, _signal, search) => {
      if (view === 'pending') return search === 'không khớp' ? offerPage() : offerPage(matchingOffer)
      return search === 'thi anh' ? offerPage({ ...matchingOffer, status: 'REJECTED', pickupAddress: null, dropoffAddress: null, resolvedAt: firstOffer.expiresAt }) : offerPage()
    })

    await mount('/driver?view=pending', driver, true)
    const searchInput = node.querySelector<HTMLInputElement>('#driver-shipment-search')!
    expect(searchInput.placeholder).toBe('Mã đơn, địa chỉ hoặc người nhận…')

    await enterSearch('  thi anh  ')
    await act(async () => new Promise(resolve => window.setTimeout(resolve, 350)))
    expect(read).toHaveBeenLastCalledWith('pending', undefined, undefined, expect.any(AbortSignal), 'thi anh')
    expect(node.textContent).toContain(matchingOffer.trackingNumber)

    await enterSearch('abc734')
    await act(async () => {
      node.querySelector<HTMLFormElement>('.driver-shipment-search')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(read).toHaveBeenLastCalledWith('pending', undefined, undefined, expect.any(AbortSignal), 'abc734')

    await enterSearch('không khớp')
    await act(async () => {
      node.querySelector<HTMLFormElement>('.driver-shipment-search')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(node.textContent).toContain('Không tìm thấy đơn khớp với từ khóa.')

    await enterSearch('a'.repeat(256))
    await act(async () => {
      node.querySelector<HTMLFormElement>('.driver-shipment-search')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
    })
    expect(node.querySelector('#driver-shipment-search-error')?.textContent).toContain('tối đa 255 ký tự')

    await click('Xóa tìm kiếm')
    expect(read).toHaveBeenLastCalledWith('pending', undefined, undefined, expect.any(AbortSignal), undefined)

    await openOrderHistory()
    await enterSearch('thi anh')
    await act(async () => new Promise(resolve => window.setTimeout(resolve, 350)))
    expect(getShipments).toHaveBeenLastCalledWith({ status: undefined, cursor: undefined, limit: 20, driverView: 'history', search: 'thi anh' }, expect.any(AbortSignal))
    expect(read).toHaveBeenLastCalledWith('history', undefined, undefined, expect.any(AbortSignal), 'thi anh')
    expect(node.textContent).toContain(matchingOffer.trackingNumber)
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
  it('collapses lifecycle history on active orders, shows late badge, and expands history on terminal orders', async () => {
    vi.mocked(getShipmentById).mockResolvedValue({ ...picked, isLate: true })
    await mount()
    expect(node.querySelector('.driver-card-late')?.textContent).toBe('Quá hạn')
    expect(node.querySelector('details.shipment-history-disclosure')?.hasAttribute('open')).toBe(false)
    vi.mocked(getShipmentById).mockResolvedValue(delivered)
    await click('Đọc lại thông tin đơn')
    expect(node.querySelector('details.shipment-history-disclosure')?.hasAttribute('open')).toBe(true)
  })
})
