import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { getDriverAvailability, setDriverAvailability } from '../../api/endpoints/auto-dispatch'
import { getShipmentDirections } from '../../api/endpoints/directions'
import { sendLocation } from '../../api/endpoints/locations'
import { getDriverTrustConfig } from '../../api/endpoints/driver-trust'
import { deliverShipment, failShipment, getShipmentById, getShipments, pickupShipment } from '../../api/endpoints/shipments'
import { DriverLayout } from '../../layouts/DriverLayout'
import type { ShipmentDetail } from '../../types/shipment-api'
import { AuthContext, type UserProfile } from '../auth/context'
import { ProtectedRoute } from '../auth/ProtectedRoute'
import { shipmentFixture } from '../customer/shipment-fixture'
import { DriverGpsSession } from './DriverGpsSession'
import { DriverPlaceholderPage } from './DriverPlaceholderPage'
import { DriverShipmentDetailPage } from './DriverShipmentDetailPage'

vi.mock('../../api/endpoints/directions', () => ({ getShipmentDirections: vi.fn() }))
vi.mock('./DriverRouteMap', () => ({ default: () => <div data-testid="route-map" /> }))
vi.mock('../../api/endpoints/locations', () => ({ sendLocation: vi.fn() }))
vi.mock('../../api/endpoints/auto-dispatch', async original => ({ ...await original<object>(),
  getDriverAvailability: vi.fn(), setDriverAvailability: vi.fn(),
}))
vi.mock('../../api/endpoints/driver-trust', async original => ({ ...await original<object>(), getDriverTrustConfig: vi.fn() }))
vi.mock('../../api/endpoints/shipments', async original => ({ ...await original<object>(),
  getShipments: vi.fn(), getShipmentById: vi.fn(), pickupShipment: vi.fn(), deliverShipment: vi.fn(), failShipment: vi.fn(),
}))

const driver: UserProfile = { id: 'driver-uid', email: 'an@example.test', displayName: 'An', role: 'DRIVER' }
const assigned: ShipmentDetail = { ...shipmentFixture, driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'ASSIGNED', statusHistory: [] }
const picked: ShipmentDetail = { ...assigned, status: 'PICKED_UP' }
const second: ShipmentDetail = { ...picked, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAY', trackingNumber: 'PF-SECOND' }
const accepted = { status: 'ACCEPTED' as const, eventId: 'gps-test-1', receivedAt: '2026-10-26T03:00:00.120Z' }
let root: Root, node: HTMLDivElement
let shipments: Map<string, ShipmentDetail>
let online: boolean
let queryPermission: ReturnType<typeof vi.fn>
let locate: ReturnType<typeof vi.fn<Geolocation['getCurrentPosition']>>

function setShipment(shipment: ShipmentDetail) {
  shipments.set(shipment.id, shipment)
  return shipment
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(getDriverTrustConfig).mockResolvedValue({ enabled: false })
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-26T03:00:00Z'))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('isSecureContext', true)
  vi.mocked(getShipmentDirections).mockResolvedValue({ distanceMeters: 2500, durationSeconds: 300, points: [assigned.pickupLocation, assigned.dropoffLocation] })
  online = true
  queryPermission = vi.fn().mockResolvedValue({ state: 'granted' })
  locate = vi.fn()
  vi.stubGlobal('navigator', { get onLine() { return online }, geolocation: { getCurrentPosition: locate },
    permissions: { query: queryPermission } })
  shipments = new Map([[assigned.id, assigned]])
  vi.mocked(getShipments).mockImplementation(async ({ status, limit } = {}) => ({
    data: [...shipments.values()].filter(shipment => !status || shipment.status === status),
    pagination: { limit: limit ?? 20, hasMore: false, nextCursor: null },
  }))
  vi.mocked(getShipmentById).mockImplementation(async id => shipments.get(id)!)
  vi.mocked(pickupShipment).mockImplementation(async id => setShipment({ ...shipments.get(id)!, status: 'PICKED_UP' }))
  vi.mocked(deliverShipment).mockImplementation(async id => setShipment({ ...shipments.get(id)!, status: 'DELIVERED' }))
  vi.mocked(failShipment).mockImplementation(async id => setShipment({ ...shipments.get(id)!, status: 'DELIVERY_FAILED' }))
  vi.mocked(sendLocation).mockResolvedValue(accepted)
  vi.mocked(getDriverAvailability).mockResolvedValue({ mode: 'PAUSED', sharingLocation: false })
  vi.mocked(setDriverAvailability).mockImplementation(async (mode, sharingLocation) => ({ mode, sharingLocation }))
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})

afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
})

async function render(path = '/driver', user: UserProfile | null = driver, token = 'driver-token') {
  await act(async () => root.render(<StrictMode><AuthContext.Provider value={{
    user, token, loading: false, error: null, login: vi.fn(), logout: vi.fn(), refresh: vi.fn(),
  }}>
    <MemoryRouter initialEntries={[path]}><Routes>
      <Route path="/login" element={<p>Đăng nhập</p>} />
      <Route path="/driver" element={<ProtectedRoute role="DRIVER"><DriverGpsSession /></ProtectedRoute>}>
        <Route element={<DriverLayout />}>
          <Route index element={<DriverPlaceholderPage />} />
          <Route path="shipments/:id" element={<DriverShipmentDetailPage />} />
        </Route>
      </Route>
    </Routes><Link to={'/driver/shipments/' + assigned.id}>Mở chi tiết</Link></MemoryRouter>
  </AuthContext.Provider></StrictMode>))
}

function button(label: string) {
  const item = [...node.querySelectorAll('button')].find(element => element.textContent === label)
  if (!item) throw new Error('Missing button: ' + label)
  return item
}

async function click(label: string) { await act(async () => button(label).click()) }
function gpsButton() { return node.querySelector<HTMLButtonElement>('header button[aria-label="Chia sẻ GPS"]')! }
async function toggleGps() { await act(async () => gpsButton().click()) }
async function tick(ms: number) { await act(async () => vi.advanceTimersByTimeAsync(ms)) }
async function navigate(label: string) {
  await act(async () => [...node.querySelectorAll('a')].find(element => element.textContent?.includes(label))!.click())
}
async function position(callback = locate.mock.calls.at(-1)![0], latitude = 10.76) {
  await act(async () => callback({ timestamp: Date.now(), coords: { latitude, longitude: 106.66, accuracy: 12 } } as GeolocationPosition))
}
async function setOnline(value: boolean) {
  online = value
  await act(async () => window.dispatchEvent(new Event(value ? 'online' : 'offline')))
}
async function finishWithFailure() {
  await click('Báo giao thất bại')
  await act(async () => node.querySelector<HTMLInputElement>('input[type="radio"][value="Người nhận từ chối"]')!.click())
  await click('Xem lại báo cáo')
  await click('Xác nhận giao thất bại')
}

describe('automatic Driver GPS across the shipment lifecycle', () => {
  it('chooses dispatch modes independently of the GPS switch and renews only while ready', async () => {
    await render()
    const menu = node.querySelector('#driver-dispatch-menu')!
    expect(gpsButton().nextElementSibling?.getAttribute('popovertarget')).toBe(menu.id)
    expect(button('Tạm ngừng nhận').getAttribute('aria-pressed')).toBe('true')
    await click('Hỏi trước khi nhận')
    expect(setDriverAvailability).toHaveBeenLastCalledWith('CONFIRM', false, expect.any(AbortSignal))
    expect(locate).not.toHaveBeenCalled()
    await toggleGps()
    await position()
    expect(setDriverAvailability).toHaveBeenLastCalledWith('CONFIRM', true, expect.any(AbortSignal))
    await click('Tự động nhận')
    expect(setDriverAvailability).toHaveBeenLastCalledWith('AUTO', true, expect.any(AbortSignal))
    await tick(15_000)
    expect(setDriverAvailability).toHaveBeenCalledTimes(4)
    await click('Tạm ngừng nhận')
    expect(setDriverAvailability).toHaveBeenLastCalledWith('PAUSED', true, expect.any(AbortSignal))
    expect(gpsButton().getAttribute('aria-pressed')).toBe('true')
    await tick(15_000)
    expect(setDriverAvailability).toHaveBeenCalledTimes(5)
  })

  it('reports GPS off with the saved mode even when an availability renewal is still pending', async () => {
    vi.mocked(getDriverAvailability).mockResolvedValue({ mode: 'AUTO', sharingLocation: false })
    await render()
    await toggleGps()
    await position()
    let finishRenewal!: () => void
    vi.mocked(setDriverAvailability).mockImplementationOnce(() => new Promise(resolve => {
      finishRenewal = () => resolve({ mode: 'AUTO', sharingLocation: true })
    }))
    await tick(15_000)
    await toggleGps()
    expect(setDriverAvailability).toHaveBeenCalledTimes(2)
    await act(async () => finishRenewal())
    expect(setDriverAvailability).toHaveBeenLastCalledWith('AUTO', false, expect.any(AbortSignal))
    expect(button('Tự động nhận').getAttribute('aria-pressed')).toBe('true')
    await tick(15_000)
    expect(setDriverAvailability).toHaveBeenCalledTimes(3)
  })

  it('reads back a mode change after a lost response before showing the saved choice', async () => {
    await render()
    vi.mocked(setDriverAvailability).mockRejectedValueOnce(new ApiError(0, 'REQUEST_TIMEOUT'))
    vi.mocked(getDriverAvailability).mockResolvedValueOnce({ mode: 'CONFIRM', sharingLocation: false })
    await click('Hỏi trước khi nhận')
    expect(button('Hỏi trước khi nhận').getAttribute('aria-pressed')).toBe('true')
    expect(document.querySelector('#driver-dispatch-menu [role="alert"]')).toBeNull()
    expect(setDriverAvailability).toHaveBeenCalledTimes(1)
  })

  it('does not acquire or request permissions with assigned orders only', async () => {
    await render()
    const topbar = node.querySelector('header.driver-topbar')!
    expect(topbar.querySelector('a.driver-wordmark img[alt="ParcelFlow"]')).not.toBeNull()
    expect(topbar.querySelector('nav.driver-navigation')).not.toBeNull()
    expect(topbar.contains(gpsButton())).toBe(true)
    expect(node.querySelector('main .driver-gps')).toBeNull()
    expect(node.textContent).toContain('Chưa chia sẻ vị trí')
    expect(gpsButton().getAttribute('aria-pressed')).toBe('false')
    expect(gpsButton().disabled).toBe(false)
    expect(getShipments).toHaveBeenCalledWith({ status: 'PICKED_UP', limit: 100, cursor: undefined }, expect.any(AbortSignal))
    await navigate('Mở chi tiết')
    expect(node.querySelector('main .driver-gps')).toBeNull()
    await tick(32_000)
    expect(locate).not.toHaveBeenCalled()
    expect(queryPermission).not.toHaveBeenCalled()
    expect(sendLocation).not.toHaveBeenCalled()
  })

  it('starts GPS from the toolbar and aborts sending when switched off on another route', async () => {
    vi.mocked(sendLocation).mockImplementationOnce(() => new Promise(() => {}))
    await render()
    await toggleGps()
    expect(gpsButton().getAttribute('aria-pressed')).toBe('true')
    expect(queryPermission).not.toHaveBeenCalled()
    await position()
    const signal = vi.mocked(sendLocation).mock.calls[0][1]!
    await navigate('Mở chi tiết')
    expect(gpsButton().getAttribute('aria-pressed')).toBe('true')
    await tick(8000)
    const late = locate.mock.calls.at(-1)![0]
    await toggleGps()
    expect(gpsButton().getAttribute('aria-pressed')).toBe('false')
    expect(signal.aborted).toBe(true)
    await position(late)
    await tick(16_000)
    expect(locate).toHaveBeenCalledTimes(2)
    expect(sendLocation).toHaveBeenCalledTimes(1)
    await toggleGps()
    await position()
    expect(vi.mocked(sendLocation).mock.calls[1][0].seq).toBe(2)
  })

  it('locks manual sharing during delivery and unlocks it once the order is finished', async () => {
    await render('/driver/shipments/' + assigned.id)
    await toggleGps()
    await click('Đã lấy hàng')
    await click('Xác nhận đã lấy hàng')
    expect(gpsButton().disabled).toBe(true)
    await toggleGps()
    await position()
    expect(gpsButton().getAttribute('aria-pressed')).toBe('true')
    expect(locate).toHaveBeenCalledTimes(1)
    expect(sendLocation).toHaveBeenCalledTimes(1)
    await click('Giao thành công')
    await click('Xác nhận giao thành công')
    expect(gpsButton().disabled).toBe(false)
    expect(gpsButton().getAttribute('aria-pressed')).toBe('true')
    await toggleGps()
    expect(gpsButton().getAttribute('aria-pressed')).toBe('false')
  })

  it('starts after confirmed pickup, immediately sends measured coordinates and continues across routes', async () => {
    queryPermission.mockResolvedValue({ state: 'prompt' })
    let confirm!: (shipment: ShipmentDetail) => void
    vi.mocked(pickupShipment).mockReturnValueOnce(new Promise(resolve => { confirm = resolve }))
    await render('/driver/shipments/' + assigned.id)
    await click('Đã lấy hàng')
    expect(node.textContent).toContain('App sẽ chia sẻ vị trí')
    await click('Xác nhận đã lấy hàng')
    expect(locate).not.toHaveBeenCalled()
    await act(async () => confirm(setShipment(picked)))
    expect(gpsButton().disabled).toBe(true)
    expect(gpsButton().getAttribute('aria-pressed')).toBe('true')
    expect(locate).toHaveBeenCalledTimes(1)
    expect(node.textContent).toContain('Đang lấy vị trí')
    await tick(9000)
    expect(locate).toHaveBeenCalledTimes(1)
    await position()
    expect(sendLocation).toHaveBeenCalledWith({ lat: 10.76, lng: 106.66, seq: 1,
      clientTimestamp: new Date().toISOString() }, expect.any(AbortSignal), 'driver-token')
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
    await navigate('Về trang chủ')
    expect(gpsButton().disabled).toBe(true)
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
    await tick(7000)
    expect(locate).toHaveBeenCalledTimes(2)
    await position(undefined, 10.77)
    expect(vi.mocked(sendLocation).mock.calls[1][0]).toMatchObject({ seq: 2, lat: 10.77 })
  })

  it('reconciles a timed-out pickup before starting GPS', async () => {
    vi.mocked(pickupShipment).mockImplementationOnce(async () => {
      setShipment(picked)
      throw new ApiError(0, 'REQUEST_TIMEOUT')
    })
    await render('/driver/shipments/' + assigned.id)
    await click('Đã lấy hàng')
    await click('Xác nhận đã lấy hàng')
    expect(locate).toHaveBeenCalledTimes(1)
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })

  it('gets pickup directions without starting GPS sharing and clears the route after pickup', async () => {
    await render('/driver/shipments/' + assigned.id)
    expect(locate).not.toHaveBeenCalled()
    expect(node.querySelector('[data-testid=route-map]')).toBeNull()
    await click('Chỉ đường đến điểm lấy')
    expect(button('Chỉ đường đến điểm lấy').disabled).toBe(true)
    await act(async () => locate.mock.calls[0][1]!({ code: 1 } as GeolocationPositionError))
    expect(node.textContent).toContain('Hãy cho phép ParcelFlow dùng vị trí')
    await click('Chỉ đường đến điểm lấy')
    await position()
    expect(node.querySelector('[data-testid=route-map]')).not.toBeNull()
    expect(getShipmentDirections).toHaveBeenLastCalledWith(assigned.id, { lat: 10.76, lng: 106.66 }, expect.any(AbortSignal))
    expect(gpsButton().getAttribute('aria-pressed')).toBe('false')
    expect(sendLocation).not.toHaveBeenCalled()
    expect(pickupShipment).not.toHaveBeenCalled()
    await click('Đã lấy hàng')
    await click('Xác nhận đã lấy hàng')
    expect(node.querySelector('[data-testid=route-map]')).toBeNull()
    expect(button('Xem đường đến điểm giao').getAttribute('aria-expanded')).toBe('false')
  })

  it('reuses GPS from another delivery and keeps sharing while pickup directions are open', async () => {
    setShipment(second)
    await render('/driver/shipments/' + assigned.id)
    await position()
    await click('Chỉ đường đến điểm lấy')
    expect(locate).toHaveBeenCalledTimes(1)
    const frame = node.querySelector('[data-testid=route-map]')!
    expect(getShipmentDirections).toHaveBeenLastCalledWith(assigned.id, { lat: 10.76, lng: 106.66 }, expect.any(AbortSignal))
    await tick(8000)
    await position(undefined, 10.77)
    expect(vi.mocked(sendLocation).mock.calls[1][0]).toMatchObject({ seq: 2, lat: 10.77 })
    expect(gpsButton().disabled).toBe(true)
    expect(node.querySelector('[data-testid=route-map]')).toBe(frame)
    expect(getShipmentDirections).toHaveBeenCalledTimes(1)
    expect(pickupShipment).not.toHaveBeenCalled()
  })

  it('loads delivery directions on demand and continues sharing GPS while the route is open', async () => {
    await render('/driver/shipments/' + assigned.id)
    expect(node.textContent).not.toContain('Xem đường đến điểm giao')
    await click('Đã lấy hàng')
    await click('Xác nhận đã lấy hàng')
    expect(node.querySelector('[data-testid=route-map]')).toBeNull()
    await click('Xem đường đến điểm giao')
    expect(node.textContent).toContain('Chưa có vị trí mới')
    expect(locate).toHaveBeenCalledTimes(1)

    await position()
    await click('Xem đường đến điểm giao')
    const frame = node.querySelector('[data-testid=route-map]')!
    expect(getShipmentDirections).toHaveBeenLastCalledWith(picked.id, { lat: 10.76, lng: 106.66 }, expect.any(AbortSignal))
    expect(node.textContent).not.toContain('Chưa có vị trí mới')
    await tick(8000)
    await position(undefined, 10.77)
    expect(vi.mocked(sendLocation).mock.calls[1][0]).toMatchObject({ seq: 2, lat: 10.77 })
    expect(locate).toHaveBeenCalledTimes(2)
    expect(node.querySelector('[data-testid=route-map]')).toBe(frame)
    expect(getShipmentDirections).toHaveBeenCalledTimes(1)

    await click('Ẩn đường đến điểm giao')
    expect(node.querySelector('[data-testid=route-map]')).toBeNull()
    await click('Xem đường đến điểm giao')
    expect(getShipmentDirections).toHaveBeenLastCalledWith(picked.id, { lat: 10.77, lng: 106.66 }, expect.any(AbortSignal))
    await click('Giao thành công')
    await click('Xác nhận giao thành công')
    expect(node.querySelector('[data-testid=route-map]')).toBeNull()
    expect(node.textContent).not.toContain('Xem đường đến điểm giao')
    await tick(8000)
    expect(locate).toHaveBeenCalledTimes(2)
  })

  it('waits for a new position when the latest GPS sample is stale', async () => {
    setShipment(picked)
    await render('/driver/shipments/' + picked.id)
    await position()
    vi.setSystemTime(Date.now() + 31_000)
    await click('Xem đường đến điểm giao')
    expect(node.querySelector('[data-testid=route-map]')).toBeNull()
    expect(node.textContent).toContain('Chưa có vị trí mới')
  })

  it('keeps sharing GPS when the routing service is unavailable', async () => {
    vi.mocked(getShipmentDirections).mockRejectedValue(new ApiError(503, 'ROUTE_UNAVAILABLE'))
    setShipment(picked)
    await render('/driver/shipments/' + picked.id)
    await position()
    await click('Xem đường đến điểm giao')
    expect(node.textContent).toContain('Chưa tải được tuyến đường')
    expect(node.querySelector('[data-testid=route-map]')).toBeNull()
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })

  it('resumes automatically on open with permission and ignores the shipment list filter', async () => {
    setShipment(picked)
    await render()
    expect(queryPermission).toHaveBeenCalledWith({ name: 'geolocation' })
    expect(locate).toHaveBeenCalledTimes(1)
    await position()
    await act(async () => {
      node.querySelector<HTMLButtonElement>('.driver-stat-card[data-tone="pickup"]')!.click()
    })
    await tick(8000)
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(2)
  })

  it.each(['prompt', 'unavailable'])('starts geolocation directly on reopen when permission is %s', async state => {
    setShipment(picked)
    if (state === 'prompt') queryPermission.mockResolvedValue({ state })
    else queryPermission.mockRejectedValue(new TypeError('Permission unavailable'))
    await render()
    expect(locate).toHaveBeenCalledTimes(1)
    expect(node.querySelector('.driver-gps button')).toBeNull()
    expect(sendLocation).not.toHaveBeenCalled()
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })

  it('reports an existing browser block and allows retry after permission is restored', async () => {
    setShipment(picked)
    queryPermission.mockResolvedValue({ state: 'denied' })
    await render()
    expect(node.textContent).toContain('Chưa được cấp quyền')
    expect(locate).not.toHaveBeenCalled()
    await tick(32_000)
    expect(locate).not.toHaveBeenCalled()
    expect(sendLocation).not.toHaveBeenCalled()
    await click('Thử lại định vị')
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })

  it('reports a browser denial and shows only the retry for the current blocker', async () => {
    setShipment(picked)
    queryPermission.mockResolvedValue({ state: 'prompt' })
    await render()
    expect(locate).toHaveBeenCalledTimes(1)
    await act(async () => locate.mock.calls[0][1]!({ code: 1 } as GeolocationPositionError))
    expect(node.textContent).toContain('Chưa được cấp quyền')
    const orders = vi.mocked(getShipments)
    orders.mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await tick(30_000)
    expect([...node.querySelectorAll('.driver-gps-feedback button')].map(button => button.textContent)).toEqual(['Thử lại định vị'])
    await tick(30_000)
    expect([...node.querySelectorAll('.driver-gps-feedback button')].map(button => button.textContent)).toEqual(['Thử lại kiểm tra đơn'])
    expect(locate).toHaveBeenCalledTimes(1)
    expect(sendLocation).not.toHaveBeenCalled()

    orders.mockResolvedValue({ data: [picked], pagination: { limit: 100, hasMore: false, nextCursor: null } })
    queryPermission.mockResolvedValue({ state: 'denied' })
    await click('Thử lại kiểm tra đơn')
    await click('Thử lại định vị')
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })

  it('retries a position timeout and ignores the timed-out request when the next request is pending', async () => {
    setShipment(picked)
    await render()
    await position()
    await tick(8000)
    const [latePosition, lateError] = locate.mock.calls[1]
    await tick(7000)
    expect(node.textContent).toContain('Đang thử lại định vị')
    await tick(1000)
    expect(locate).toHaveBeenCalledTimes(3)
    await position(latePosition, 10.75)
    await act(async () => lateError!({ code: 3 } as GeolocationPositionError))
    expect(sendLocation).toHaveBeenCalledTimes(1)
    await position(undefined, 10.77)
    expect(vi.mocked(sendLocation).mock.calls[1][0]).toMatchObject({ seq: 2, lat: 10.77 })
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
  })

  it('stops automatic retries after three temporary failures following the first attempt', async () => {
    setShipment(picked)
    await render()
    for (let attempt = 1; attempt <= 4; attempt++) {
      expect(locate).toHaveBeenCalledTimes(attempt)
      await act(async () => locate.mock.calls[attempt - 1][1]!({ code: 2 } as GeolocationPositionError))
      await tick(8000)
    }
    expect(locate).toHaveBeenCalledTimes(4)
    expect(sendLocation).not.toHaveBeenCalled()
    expect(node.textContent).toContain('Đã tạm dừng chia sẻ vị trí')
    await click('Thử lại định vị')
    await position()
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
  })

  it('waits for server acceptance to show sharing and reports failed sends', async () => {
    setShipment(picked)
    let acceptFirstSample!: (response: typeof accepted) => void
    vi.mocked(sendLocation)
      .mockImplementationOnce(() => new Promise(resolve => { acceptFirstSample = resolve }))
      .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE'))
      .mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await render()
    await position()
    expect(node.textContent).toContain('Đang gửi vị trí')
    expect(node.textContent).not.toContain('Đang chia sẻ vị trí')
    await act(async () => acceptFirstSample(accepted))
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
    await tick(8000)
    await position()
    expect(node.textContent).toContain('Chưa gửi được vị trí mới')
    expect(node.textContent).not.toContain('Đang chia sẻ vị trí')
    await tick(3000)
    expect(sendLocation).toHaveBeenCalledTimes(4)
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
  })

  it('keeps sharing with another active order and stops after the final failed delivery', async () => {
    setShipment(picked)
    setShipment(second)
    await render('/driver/shipments/' + picked.id)
    await position()
    await click('Giao thành công')
    await click('Xác nhận giao thành công')
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
    expect(gpsButton().disabled).toBe(true)
    expect(locate).toHaveBeenCalledTimes(1)
    await navigate('Về trang chủ')
    await navigate('Tiếp tục giao')
    await tick(8000)
    const late = locate.mock.calls.at(-1)![0]
    await finishWithFailure()
    expect(node.textContent).toContain('Chưa chia sẻ vị trí')
    expect(gpsButton().disabled).toBe(false)
    expect(gpsButton().getAttribute('aria-pressed')).toBe('false')
    await position(late)
    await tick(16_000)
    expect(locate).toHaveBeenCalledTimes(2)
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })

  it.each(['DELIVERED', 'PICKED_UP'] as const)('pauses GPS on stale confirmation and rechecks %s before resuming', async status => {
    setShipment(picked)
    await render()
    await position()
    const orders = vi.mocked(getShipments)
    orders.mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    for (let elapsed = 8_000; elapsed < 56_000; elapsed += 8_000) {
      await tick(8_000)
      await position()
    }

    const send = vi.mocked(sendLocation)
    send.mockImplementationOnce((_, signal) => new Promise((_, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason), { once: true })
    }))
    await tick(8_000)
    await position()
    const [pendingSample, signal] = send.mock.calls.at(-1)!
    expect(send).toHaveBeenCalledTimes(8)
    await tick(3_999)
    expect(signal?.aborted).toBe(false)
    await tick(1)
    expect(signal?.aborted).toBe(true)
    expect(node.textContent).toContain('Đã tạm dừng chia sẻ vị trí vì chưa xác nhận được đơn đang giao.')
    expect(gpsButton().disabled).toBe(true)

    await tick(24_000)
    expect(locate).toHaveBeenCalledTimes(8)
    expect(send).toHaveBeenCalledTimes(8)
    orders.mockResolvedValue({ data: status === 'PICKED_UP' ? [picked] : [],
      pagination: { limit: 100, hasMore: false, nextCursor: null } })
    await tick(6_000)

    if (status === 'PICKED_UP') {
      expect(locate).toHaveBeenCalledTimes(9)
      await position()
      expect(send.mock.calls[8][0]).toEqual(pendingSample)
      expect(send.mock.calls[9][0]).toMatchObject({ seq: 9, clientTimestamp: '2026-10-26T03:01:30.000Z' })
      expect(node.textContent).toContain('Đang chia sẻ vị trí')
    } else {
      await tick(16_000)
      expect(locate).toHaveBeenCalledTimes(8)
      expect(send).toHaveBeenCalledTimes(8)
      expect(node.textContent).toContain('Chưa chia sẻ vị trí')
    }
  })

  it('counts the GPS confirmation deadline from the last successful refresh', async () => {
    setShipment(picked)
    await render()
    await tick(30_000)
    vi.mocked(getShipments).mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await tick(34_000)
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(1)
    await tick(26_000)
    expect(node.textContent).toContain('Đã tạm dừng chia sẻ vị trí vì chưa xác nhận được đơn đang giao.')
  })

  it('validates active orders before flushing on reconnect and keeps original sample timestamps', async () => {
    setShipment(picked)
    await render()
    await setOnline(false)
    await position()
    await tick(8000)
    await position()
    expect(sendLocation).not.toHaveBeenCalled()
    expect(node.textContent).toContain('Đang mất mạng')
    expect(node.textContent).not.toContain('Đang chia sẻ vị trí')
    await setOnline(true)
    expect(vi.mocked(sendLocation).mock.calls.map(([sample]) => sample.clientTimestamp)).toEqual([
      '2026-10-26T03:00:00.000Z', '2026-10-26T03:00:08.000Z',
    ])
  })

  it.each(['local completion', 'completion on another device', 'logout'])('drops waiting samples after %s', async exit => {
    setShipment(picked)
    await render('/driver/shipments/' + picked.id)
    await setOnline(false)
    await position()
    await tick(8000)
    await position()
    if (exit === 'local completion') {
      await click('Giao thành công')
      await click('Xác nhận giao thành công')
    } else if (exit === 'completion on another device') {
      setShipment({ ...picked, status: 'DELIVERED' })
    } else {
      await render('/driver', null)
    }
    await setOnline(true)
    await tick(16_000)
    expect(sendLocation).not.toHaveBeenCalled()
  })

  it('stops an in-flight request and ignores late positions after an account switch', async () => {
    setShipment(picked)
    vi.mocked(sendLocation).mockImplementationOnce(() => new Promise(() => {}))
    await render()
    await position()
    const signal = vi.mocked(sendLocation).mock.calls[0][1]!
    await tick(8000)
    const late = locate.mock.calls.at(-1)![0]
    shipments.clear()
    await render('/driver', { ...driver, id: 'other-driver' }, 'other-token')
    expect(signal.aborted).toBe(true)
    await position(late)
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })
})
