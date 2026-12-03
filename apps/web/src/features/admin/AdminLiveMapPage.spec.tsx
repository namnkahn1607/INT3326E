import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminLiveMapPage } from './AdminLiveMapPage'
import { ApiError } from '../../api/client'
import type { DriverResponse } from '../../types/driver-api'
import type { TrackingPin } from '../../components/map/TrackingMap'

const api = vi.hoisted(() => ({ drivers: vi.fn(), account: 'admin-a' }))
vi.mock('../../api/endpoints/drivers', () => ({ getDrivers: api.drivers }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { id: api.account } }) }))
vi.mock('../../components/map/TrackingMap', () => ({ default: ({ pins }: { pins: TrackingPin[] }) =>
  <div data-testid="map">{pins.map(pin => <span key={pin.id} data-pin={pin.id} data-state={pin.vehicleState}>{pin.label}</span>)}</div> }))
const driver = (id = 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', name = 'Driver A'): DriverResponse => ({ id, name,
  activeShipmentCount: 2, currentLocation: { lat: 0, lng: 0 }, lastLocationUpdatedAt: new Date().toISOString(),
  locationClientTimestamp: new Date().toISOString(), isLocationStale: false })
const page = (data: DriverResponse[], nextCursor: string | null = null) => ({ data, pagination: { limit: 20, hasMore: !!nextCursor, nextCursor } })
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.useFakeTimers(); api.drivers.mockReset(); api.account = 'admin-a'
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => {
  // jsdom defers focus/selection events with zero-delay timers.
  await act(async () => vi.advanceTimersByTimeAsync(0))
  await act(async () => root.unmount()); expect(vi.getTimerCount()).toBe(0)
  node.remove(); vi.useRealTimers(); vi.unstubAllGlobals()
})
const mount = () => act(async () => root.render(<AdminLiveMapPage />))
const button = (text: string) => [...node.querySelectorAll<HTMLButtonElement>('button')].find(item => item.getAttribute('aria-label') === text || item.textContent === text)!
const filter = async (value: string) => {
  await act(async () => button('Lọc tài xế').click())
  await act(async () => node.querySelector<HTMLInputElement>('input[value="' + value + '"]')!.click())
}

describe('Admin paged GPS map', () => {
  it('uses the agreed GPS-derived states and compact filters without inventing missing coordinates', async () => {
    const fresh = driver(), old = { ...driver('usr_01ARZ3NDEKTSV4RRFFQ69G5FAY', 'Driver B'), isLocationStale: true }
    const missing = { ...driver('usr_01ARZ3NDEKTSV4RRFFQ69G5FAZ', 'Driver C'), activeShipmentCount: 0,
      currentLocation: null, lastLocationUpdatedAt: null, locationClientTimestamp: null, isLocationStale: null }
    api.drivers.mockResolvedValue(page([fresh, old, missing])); await mount()
    expect(node.textContent).not.toContain('tài xế đã tải'); expect(node.querySelectorAll('[data-pin]')).toHaveLength(2)
    expect(node.querySelector('h1,.tracking-fleet-stats,.tracking-meta,.map-filter-tabs')).toBeNull()
    expect(node.querySelector('.driver-map-card [role=img]')?.getAttribute('aria-label')).toBe('Đang hoạt động')
    expect(node.querySelector('[data-pin]')?.getAttribute('data-state')).toBe('active')
    expect(node.querySelector('.fleet-filter-options')).toBeNull()
    expect(node.querySelector('.driver-map-card')?.textContent).not.toMatch(/GPS|\d{4}-\d\d-\d\d/)
    const map = node.querySelector('[data-testid=map]')
    await filter('stopped')
    expect(node.querySelectorAll('.driver-map-card')).toHaveLength(1)
    expect(node.querySelector('[data-pin]')?.getAttribute('data-pin')).toBe(old.id)
    expect(node.querySelector('[data-pin]')?.getAttribute('data-state')).toBe('stopped')
    await filter('offline')
    expect(node.querySelector('[data-testid="map"]')).toBe(map)
    expect(node.querySelectorAll('[data-pin]')).toHaveLength(0)
    expect(node.textContent).toContain('Driver C')
    expect(node.querySelector('.driver-map-card [role=img]')?.getAttribute('aria-label')).toBe('Offline')
    await filter('active')
    expect(node.querySelectorAll('.driver-map-card')).toHaveLength(1)
    expect(node.textContent).toContain('Driver A')
    await filter('all')
    expect(node.querySelectorAll('.driver-map-card')).toHaveLength(3)
    expect(api.drivers).toHaveBeenCalledTimes(1)
  })
  it('supports focus, Escape, outside click and selecting a driver from the compact controls', async () => {
    api.drivers.mockResolvedValue(page([driver()])); await mount()
    const trigger = button('Lọc tài xế')
    await act(async () => trigger.click())
    expect(node.querySelectorAll('input[type=radio]')).toHaveLength(4)
    expect(document.activeElement).toBe(node.querySelector('input:checked'))
    await act(async () => document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(node.querySelector('.fleet-filter-options')).toBeNull(); expect(document.activeElement).toBe(trigger)
    await act(async () => trigger.click())
    await act(async () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(trigger.getAttribute('aria-expanded')).toBe('false')
    await act(async () => node.querySelector<HTMLButtonElement>('.driver-map-card')!.click())
    expect(node.querySelector('.driver-map-card')?.getAttribute('aria-pressed')).toBe('true')
  })
  it('updates both the status dot and motorcycle state when a GPS sample ages while a poll is pending', async () => {
    api.drivers.mockResolvedValueOnce(page([driver()])).mockImplementation(() => new Promise(() => {}))
    await mount()
    await act(async () => vi.advanceTimersByTimeAsync(30_000))
    expect(node.querySelector('[data-pin]')?.getAttribute('data-state')).toBe('active')
    await act(async () => vi.advanceTimersByTimeAsync(1000))
    expect(node.querySelector('.fleet-status-dot[role=img]')?.getAttribute('data-state')).toBe('stopped')
    expect(node.querySelector('[data-pin]')?.getAttribute('data-state')).toBe('stopped')
    expect(api.drivers).toHaveBeenCalledTimes(2)
  })
  it('keeps the cursor while polling and aborts a page request on account switch', async () => {
    api.drivers.mockResolvedValueOnce(page([driver()], 'cursor-b')).mockResolvedValue(page([driver(undefined, 'Page B')]))
    await mount(); await act(async () => button('Trang sau').click())
    await act(async () => vi.advanceTimersByTimeAsync(5000))
    expect(api.drivers.mock.calls.slice(1).every(call => call[0].cursor === 'cursor-b')).toBe(true)
    let finish!: (value: ReturnType<typeof page>) => void
    api.drivers.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    await act(async () => vi.advanceTimersByTimeAsync(5000))
    const signal = api.drivers.mock.calls.at(-1)![1] as AbortSignal
    api.account = 'admin-b'; await mount()
    await act(async () => finish(page([driver(undefined, 'Old account')])) )
    expect(signal.aborted).toBe(true); expect(api.drivers.mock.calls.at(-1)![0].cursor).toBeUndefined()
    expect(node.textContent).not.toContain('Old account'); expect(node.textContent).toContain('Trang 1')
  })
  it('removes map and rows after failure instead of retaining an apparent live fleet', async () => {
    api.drivers.mockResolvedValueOnce(page([driver()])).mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await mount(); expect(node.querySelector('[data-testid="map"]')).not.toBeNull()
    await act(async () => vi.advanceTimersByTimeAsync(5000))
    expect(node.querySelector('[data-testid="map"]')).toBeNull()
    expect(node.querySelectorAll('.driver-map-card')).toHaveLength(0)
    expect(node.querySelector('[role="alert"]')).not.toBeNull()
  })
})
