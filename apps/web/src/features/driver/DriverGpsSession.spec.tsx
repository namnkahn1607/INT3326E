import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { sendLocation } from '../../api/endpoints/locations'
import { deliverShipment, failShipment, getShipmentById, getShipments, pickupShipment } from '../../api/endpoints/shipments'
import type { TrackingPin } from '../../components/map/TrackingMap'
import type { ShipmentDetail } from '../../types/shipment-api'
import { AuthContext, type UserProfile } from '../auth/context'
import { ProtectedRoute } from '../auth/ProtectedRoute'
import { shipmentFixture } from '../customer/shipment-fixture'
import { DriverGpsSession } from './DriverGpsSession'
import { DriverPlaceholderPage } from './DriverPlaceholderPage'
import { DriverShipmentDetailPage } from './DriverShipmentDetailPage'

vi.mock('../../api/endpoints/locations', () => ({ sendLocation: vi.fn() }))
vi.mock('../../api/endpoints/shipments', async original => ({ ...await original<object>(),
  getShipments: vi.fn(), getShipmentById: vi.fn(), pickupShipment: vi.fn(), deliverShipment: vi.fn(), failShipment: vi.fn(),
}))
vi.mock('../../components/map/TrackingMap', () => ({
  default: ({ pins, route }: { pins: TrackingPin[]; route: [number, number][] }) =>
    <div data-testid="route-map" data-pins={JSON.stringify(pins)} data-route={JSON.stringify(route)} />,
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
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-10-26T03:00:00Z'))
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('isSecureContext', true)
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
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})

afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

async function render(path = '/driver', user: UserProfile | null = driver, token = 'driver-token') {
  await act(async () => root.render(<StrictMode><AuthContext.Provider value={{
    user, token, loading: false, error: null, login: vi.fn(), logout: vi.fn(), refresh: vi.fn(),
  }}>
    <MemoryRouter initialEntries={[path]}><Routes>
      <Route path="/login" element={<p>Đăng nhập</p>} />
      <Route path="/driver" element={<ProtectedRoute role="DRIVER"><DriverGpsSession /></ProtectedRoute>}>
        <Route index element={<DriverPlaceholderPage />} />
        <Route path="shipments/:id" element={<DriverShipmentDetailPage />} />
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
  await act(async () => {
    const input = node.querySelector('textarea')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(input, 'Người nhận từ chối')
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await click('Xem lại báo cáo')
  await click('Xác nhận giao thất bại')
}

describe('automatic Driver GPS across the shipment lifecycle', () => {
  it('does not acquire or request permissions with assigned orders only', async () => {
    await render()
    expect(node.textContent).toContain('Chưa chia sẻ vị trí')
    expect(getShipments).toHaveBeenCalledWith({ status: 'PICKED_UP', limit: 100, cursor: undefined }, expect.any(AbortSignal))
    await navigate('Mở chi tiết')
    await tick(32_000)
    expect(locate).not.toHaveBeenCalled()
    expect(queryPermission).not.toHaveBeenCalled()
    expect(sendLocation).not.toHaveBeenCalled()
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
    expect(locate).toHaveBeenCalledTimes(1)
    expect(node.textContent).toContain('Đang lấy vị trí')
    await tick(9000)
    expect(locate).toHaveBeenCalledTimes(1)
    await position()
    expect(sendLocation).toHaveBeenCalledWith({ lat: 10.76, lng: 106.66, seq: 1,
      clientTimestamp: new Date().toISOString() }, expect.any(AbortSignal), 'driver-token')
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
    await navigate('Về đơn được phân công')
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

  it('resumes automatically on open with permission and ignores the shipment list filter', async () => {
    setShipment(picked)
    await render()
    expect(queryPermission).toHaveBeenCalledWith({ name: 'geolocation' })
    expect(locate).toHaveBeenCalledTimes(1)
    await position()
    await act(async () => {
      const select = node.querySelector<HTMLSelectElement>('#driver-shipment-status')!
      select.value = 'DELIVERED'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    await tick(8000)
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(2)
  })

  it('waits for an explicit retry on reopen without permission and reports a browser denial', async () => {
    setShipment(picked)
    queryPermission.mockResolvedValue({ state: 'prompt' })
    await render()
    expect(locate).not.toHaveBeenCalled()
    await click('Thử lại định vị')
    await act(async () => locate.mock.calls[0][1]!({ code: 1 } as GeolocationPositionError))
    expect(node.textContent).toContain('Chưa được cấp quyền')
    await tick(16_000)
    expect(locate).toHaveBeenCalledTimes(1)
    expect(sendLocation).not.toHaveBeenCalled()
    await click('Thử lại định vị')
    await position()
    expect(sendLocation).toHaveBeenCalledTimes(1)
  })

  it('keeps sharing with another active order and stops after the final failed delivery', async () => {
    setShipment(picked)
    setShipment(second)
    await render('/driver/shipments/' + picked.id)
    await position()
    await click('Giao thành công')
    await click('Xác nhận giao thành công')
    expect(node.textContent).toContain('Đang chia sẻ vị trí')
    expect(locate).toHaveBeenCalledTimes(1)
    await navigate('Về đơn được phân công')
    await navigate('Mở hành trình')
    await tick(8000)
    const late = locate.mock.calls.at(-1)![0]
    await finishWithFailure()
    expect(node.textContent).toContain('Chưa chia sẻ vị trí')
    await position(late)
    await tick(16_000)
    expect(locate).toHaveBeenCalledTimes(2)
    expect(sendLocation).toHaveBeenCalledTimes(1)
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

describe('in-page Driver directions during GPS sharing', () => {
  const pickupLabel = 'Chỉ đường đến điểm lấy hàng'
  const dropoffLabel = 'Chỉ đường đến điểm giao'
  const road = [[105.78, 21.03], [105.79, 21.06], [105.80, 21.04]]
  const roadResponse = () => Response.json({ code: 'OK', paths: [{
    distance: 2400, time: 360_000, points: { type: 'LineString', coordinates: road },
  }] })
  const routeMap = () => node.querySelector<HTMLElement>('[data-testid="route-map"]')
  let routeFetch: ReturnType<typeof vi.fn<typeof fetch>>

  beforeEach(() => {
    vi.stubEnv('VITE_VIETMAP_API_KEY', 'browser-test-key')
    routeFetch = vi.fn().mockImplementation(async () => roadResponse())
    vi.stubGlobal('fetch', routeFetch)
  })

  async function resolveRouteLocation(latitude = 21.03) {
    await position(undefined, latitude)
    await act(async () => vi.dynamicImportSettled())
  }

  function expectDestination(call: number, destination: ShipmentDetail['pickupLocation'], latitude = 21.03) {
    const [request, options] = routeFetch.mock.calls[call]
    const url = new URL(String(request))
    expect(url.origin + url.pathname).toBe('https://maps.vietmap.vn/api/route/v4')
    expect(url.searchParams.getAll('point')).toEqual([`${latitude},106.66`, `${destination.lat},${destination.lng}`])
    expect(url.searchParams.get('points_encoded')).toBe('false')
    expect(url.searchParams.get('vehicle')).toBe('motorcycle')
    expect(options?.credentials).toBe('omit')
    expect(new Headers(options?.headers).has('Authorization')).toBe(false)
  }

  it('switches destinations as soon as pickup is confirmed and keeps sending GPS through opening, recalculating and closing', async () => {
    await render('/driver/shipments/' + assigned.id)
    expect(locate).not.toHaveBeenCalled()
    expect(routeFetch).not.toHaveBeenCalled()

    await click(pickupLabel)
    await resolveRouteLocation()
    expectDestination(0, assigned.pickupLocation)
    expect(JSON.parse(routeMap()!.dataset.route!)).toEqual(road.map(([lng, lat]) => [lat, lng]))
    expect(JSON.parse(routeMap()!.dataset.pins!)).toMatchObject([
      { label: 'Vị trí xuất phát', position: { lat: 21.03, lng: 106.66 } },
      { label: 'Điểm lấy hàng', position: assigned.pickupLocation },
    ])
    expect(node.textContent).toContain('Quãng đường 2,4 km')
    expect(node.textContent).toContain('Di chuyển khoảng 6 phút')
    expect(sendLocation).not.toHaveBeenCalled()

    let finishRead!: (value: ShipmentDetail) => void
    vi.mocked(getShipmentById).mockReturnValueOnce(new Promise(resolve => { finishRead = resolve }))
    await click('Đã lấy hàng')
    expect(routeMap()).not.toBeNull()
    await click('Xác nhận đã lấy hàng')
    expect(routeMap()).toBeNull()
    expect(button(dropoffLabel)).toBeDefined()
    expect(routeFetch).toHaveBeenCalledTimes(1)
    await act(async () => finishRead(picked))
    await position()

    await click(dropoffLabel)
    await resolveRouteLocation()
    expectDestination(1, picked.dropoffLocation)
    expect(JSON.parse(routeMap()!.dataset.pins!)).toMatchObject([
      { id: 'origin' }, { label: 'Điểm giao', position: picked.dropoffLocation },
    ])
    await tick(8000)
    await position(undefined, 21.04)
    expect(routeMap()).not.toBeNull()
    expect(routeFetch).toHaveBeenCalledTimes(2)

    await click('Tính lại tuyến')
    await resolveRouteLocation(21.05)
    expectDestination(2, picked.dropoffLocation, 21.05)
    await click('Đóng chỉ đường')
    expect(routeMap()).toBeNull()
    await tick(8000)
    await position(undefined, 21.06)
    expect(vi.mocked(sendLocation).mock.calls.map(([sample]) => sample.seq)).toEqual([1, 2, 3])

    await click(dropoffLabel)
    await resolveRouteLocation()
    await click('Giao thành công')
    await click('Xác nhận giao thành công')
    expect(routeMap()).toBeNull()
    expect(node.textContent).not.toContain(dropoffLabel)
  })

  it('aborts a pickup route request after confirmed pickup and ignores a late response', async () => {
    let complete!: (value: Response) => void
    routeFetch.mockReturnValueOnce(new Promise(resolve => { complete = resolve }))
    await render('/driver/shipments/' + assigned.id)
    await click(pickupLabel)
    await position()
    const signal = routeFetch.mock.calls[0][1]?.signal
    await click('Đã lấy hàng')
    await click('Xác nhận đã lấy hàng')
    expect(signal?.aborted).toBe(true)
    await act(async () => complete(roadResponse()))
    expect(routeMap()).toBeNull()
    expect(button(dropoffLabel)).toBeDefined()
  })

  it('keeps the address when destination coordinates are missing and skips geolocation', async () => {
    vi.mocked(getShipmentById).mockResolvedValue({ ...assigned, pickupLocation: null })
    await render('/driver/shipments/' + assigned.id)
    await click(pickupLabel)
    expect(node.textContent).toContain('Đơn chưa có tọa độ hợp lệ cho điểm lấy hàng.')
    expect(node.textContent).toContain(assigned.pickupAddress)
    expect(locate).not.toHaveBeenCalled()
    expect(routeFetch).not.toHaveBeenCalled()
  })

  it('keeps the addresses on denied permission, provider failure and invalid geometry, then retries', async () => {
    await render('/driver/shipments/' + assigned.id)
    await click(pickupLabel)
    await act(async () => locate.mock.calls[0][1]!({ code: 1 } as GeolocationPositionError))
    expect(node.textContent).toContain('Chưa được cấp quyền định vị')
    expect(routeFetch).not.toHaveBeenCalled()

    routeFetch.mockResolvedValueOnce(new Response(null, { status: 503 }))
    await click('Tính lại tuyến')
    await position()
    expect(node.textContent).toContain('Chưa tính được tuyến đường')
    expect(node.textContent).toContain(assigned.pickupAddress)
    expect(node.textContent).toContain(assigned.dropoffAddress)

    routeFetch.mockResolvedValueOnce(Response.json({ code: 'OK', paths: [{
      points: { type: 'LineString', coordinates: [[105.78, 21.03], [105.79, 99]] },
    }] }))
    await click('Tính lại tuyến')
    await position()
    expect(node.textContent).toContain('Dữ liệu tuyến đường không hợp lệ')
    expect(routeMap()).toBeNull()

    await click('Tính lại tuyến')
    await resolveRouteLocation()
    expect(routeMap()).not.toBeNull()
    expect(sendLocation).not.toHaveBeenCalled()
  })

  it('clears the open route when the API confirms failed delivery', async () => {
    setShipment(picked)
    await render('/driver/shipments/' + picked.id)
    await position()
    await click(dropoffLabel)
    await resolveRouteLocation()
    expect(routeMap()).not.toBeNull()
    await finishWithFailure()
    expect(routeMap()).toBeNull()
    expect(node.textContent).not.toContain(dropoffLabel)
  })
})
