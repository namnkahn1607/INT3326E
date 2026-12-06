import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { getDrivers } from '../../api/endpoints/drivers'
import { getManualOffer, sendManualOffer, type ManualDispatchOffer } from '../../api/endpoints/driver-assignments'
import { getShipmentById, getShipments } from '../../api/endpoints/shipments'
import { ApiError } from '../../api/client'
import { shipmentFixture } from '../customer/shipment-fixture'
import type { ShipmentDetail } from '../../types/shipment-api'
import { AdminAssignmentPage } from './AdminAssignmentPage'

vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin' } }) }))
vi.mock('../../api/endpoints/drivers', () => ({ getDrivers: vi.fn() }))
vi.mock('../../api/endpoints/shipments', async original => ({ ...await original<object>(), getShipments: vi.fn(), getShipmentById: vi.fn() }))
vi.mock('../../api/endpoints/driver-assignments', () => ({ getManualOffer: vi.fn(), sendManualOffer: vi.fn() }))
const d1 = { id: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', name: 'Tài xế An', activeShipmentCount: 3,
  currentLocation: null, lastLocationUpdatedAt: null, locationClientTimestamp: null, isLocationStale: null }
const d2 = { ...d1, id: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAY', name: 'Tài xế Bình' }
const detail: ShipmentDetail = { ...shipmentFixture, status: 'CREATED', statusHistory: [] }
const offer: ManualDispatchOffer = { offerId: 'c4de9ba8-7112-403c-aaa7-3e573d9b6740',
  shipmentId: detail.id, driverId: d1.id, trackingNumber: detail.trackingNumber, expiresAt: '2026-12-04T10:00:30.000Z' }
const page = <T,>(data: T[], nextCursor: string | null = null) => ({ data, pagination: { limit: 20, hasMore: !!nextCursor, nextCursor } })
const originalShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
beforeAll(() => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false } })
})
afterAll(() => {
  for (const [name, descriptor] of [['showModal', originalShow], ['close', originalClose]] as const) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
})
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(getShipments).mockResolvedValue(page([detail]))
  vi.mocked(getDrivers).mockResolvedValue(page([d1, d2]))
  vi.mocked(getShipmentById).mockResolvedValue(detail)
  vi.mocked(sendManualOffer).mockResolvedValue(offer)
  vi.mocked(getManualOffer).mockResolvedValue(null)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })
async function mount(path = '/admin/assignment') { await act(async () => root.render(<MemoryRouter initialEntries={[path]}><AdminAssignmentPage /></MemoryRouter>)) }
function button(text: string) {
  const found = [...node.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.includes(text) || item.getAttribute('aria-label') === text)
  if (!found) throw new Error('Missing button: ' + text)
  return found
}
async function click(text: string) { await act(async () => button(text).click()) }
async function ready() { await mount(); await click(d1.name); await click(shipmentFixture.trackingNumber) }
const confirm = () => click('Xác nhận lựa chọn')

describe('Admin assignment integration — mocked endpoints', () => {
  it('starts with drivers, selects without reading Detail, then opens the separate confirmation dialog', async () => {
    await mount()
    expect(node.querySelector('.assignment-split-layout')?.firstElementChild?.classList.contains('assignment-drivers')).toBe(true)
    expect(button(detail.trackingNumber).disabled).toBe(true)
    expect(button(d1.name).disabled).toBe(false)
    await click(d1.name); await click(detail.trackingNumber)
    expect(button(detail.trackingNumber).getAttribute('aria-pressed')).toBe('true')
    expect(node.querySelector('.admin-shipment-detail,dialog')).toBeNull()
    expect(getShipmentById).not.toHaveBeenCalled(); expect(sendManualOffer).not.toHaveBeenCalled()
    await confirm()
    const dialog = node.querySelector<HTMLDialogElement>('dialog')!
    expect(dialog.open).toBe(true)
    expect(dialog.getAttribute('aria-labelledby')).toBe('assignment-review-title')
    expect(dialog.querySelector('[aria-label="Thông tin đơn hàng"]')?.textContent).toContain(detail.trackingNumber)
    expect(dialog.querySelector('[aria-label="Thông tin tài xế"]')?.textContent).toContain(d1.name)
    expect(dialog.closest('.assignment-order-item')).toBeNull()
    expect(node.querySelector('.assignment-orders .admin-shipment-detail')).toBeNull()
    expect(getDrivers).toHaveBeenCalledTimes(1); expect(getShipmentById).toHaveBeenCalledTimes(1)
    expect(sendManualOffer).not.toHaveBeenCalled()
    await click('Hủy')
    expect(node.querySelector('dialog')).toBeNull()
    expect(button(detail.trackingNumber).getAttribute('aria-pressed')).toBe('true')
    await click(detail.trackingNumber)
    expect(button(detail.trackingNumber).getAttribute('aria-pressed')).toBe('false')
    expect(node.querySelector('.ui-result-count')).toBeNull()
  })
  it('keeps the confirmed result after the modal closes and the order leaves its filter', async () => {
    vi.mocked(getShipments).mockResolvedValueOnce(page([detail])).mockResolvedValue(page([]))
    await ready(); await confirm(); await click('Xác nhận phân công')
    expect(node.querySelector('dialog')).toBeNull()
    expect(node.querySelector('.assignment-success')?.textContent).toContain('Đã gửi đề nghị')
    expect(node.textContent).toContain(detail.trackingNumber)
    expect(getShipmentById).toHaveBeenCalledTimes(1); expect(sendManualOffer).toHaveBeenCalledTimes(1)
    expect(button('Xác nhận lựa chọn').disabled).toBe(true)
  })
  it('defers a deep-linked order read until a driver and confirmation are chosen', async () => {
    vi.mocked(getShipments).mockResolvedValue(page([]))
    await mount('/admin/assignment?shipmentId=' + detail.id)
    expect(getShipmentById).not.toHaveBeenCalled(); expect(node.querySelector('dialog')).toBeNull()
    await click(d1.name); await confirm()
    expect(node.querySelector('dialog .admin-shipment-detail')?.textContent).toContain(detail.trackingNumber)
  })
  it('loads more drivers by scrolling, keeps earlier rows and leaves the selected driver when changing orders', async () => {
    const second: ShipmentDetail = { ...detail, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261024BCD234' }
    vi.mocked(getShipments).mockResolvedValue(page([detail, second]))
    vi.mocked(getDrivers).mockResolvedValueOnce(page([d1], 'driver-next')).mockResolvedValue(page([d2]))
    await mount()
    await act(async () => node.querySelector('.assignment-drivers .assignment-cards-list')!.dispatchEvent(new Event('scroll')))
    await click(d2.name); await click(detail.trackingNumber); await click(second.trackingNumber)
    expect(node.querySelector('[aria-label="Phân trang tài xế"]')).toBeNull(); expect(getShipmentById).not.toHaveBeenCalled()
    expect(node.querySelector('.assignment-drivers')?.textContent).toContain(d1.name)
    expect(node.querySelector('.assignment-drivers')?.textContent).toContain(d2.name); expect(getDrivers).toHaveBeenCalledTimes(2)
  })
  it('reads current Detail and permits a driver with multiple orders only after the final confirmation', async () => {
    await ready()
    expect(getShipmentById).not.toHaveBeenCalled()
    await confirm()
    expect(getShipmentById).toHaveBeenCalledWith(shipmentFixture.id, expect.any(AbortSignal))
    expect(sendManualOffer).not.toHaveBeenCalled()
    await click('Xác nhận phân công')
    expect(sendManualOffer).toHaveBeenCalledTimes(1)
    expect(sendManualOffer).toHaveBeenCalledWith(shipmentFixture.id, d1.id, expect.any(AbortSignal))
    expect(node.textContent).toContain('Đã gửi đề nghị'); expect(node.textContent).not.toContain('Đang online')
  })
  it('blocks duplicate submits and closing the dialog while a write is pending', async () => {
    let finish!: (value: ManualDispatchOffer) => void
    vi.mocked(sendManualOffer).mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await ready(); await confirm()
    await act(async () => { button('Xác nhận phân công').click(); button('Xác nhận phân công').click() })
    expect(sendManualOffer).toHaveBeenCalledTimes(1)
    expect(button('Đang phân công').disabled).toBe(true)
    expect(button('Đóng cửa sổ').disabled).toBe(true); expect(button('Hủy').disabled).toBe(true)
    const event = new Event('cancel', { cancelable: true })
    await act(async () => node.querySelector('dialog')!.dispatchEvent(event))
    expect(event.defaultPrevented).toBe(true); expect(node.querySelector('dialog[open]')).not.toBeNull()
    await act(async () => finish(offer))
  })
  it('allows explicit reassignment but blocks the current-driver no-op', async () => {
    vi.mocked(getShipmentById).mockResolvedValue({ ...detail, status: 'ASSIGNED', driverId: d1.id })
    await mount('/admin/assignment?shipmentId=' + detail.id); await click(d1.name); await confirm()
    expect(button('Xác nhận phân công').disabled).toBe(true)
    expect(node.textContent).toContain('đã là tài xế hiện hành')
    await click('Hủy'); await click(d2.name); await confirm()
    expect(node.querySelector('#assignment-review-title')?.textContent).toBe('Gán lại tài xế')
    await click('Hủy'); expect(sendManualOffer).not.toHaveBeenCalled()
  })
  it.each(['PICKED_UP', 'DELIVERED', 'DELIVERY_FAILED'] as const)('does not allow assigning %s', async status => {
    vi.mocked(getShipmentById).mockResolvedValue({ ...detail, status, driverId: d1.id })
    await mount('/admin/assignment?shipmentId=' + detail.id); await click(d1.name); await confirm()
    expect(button('Xác nhận phân công').disabled).toBe(true)
    expect(node.textContent).toContain('không còn cho phép phân công')
  })
  it.each([new ApiError(409, 'CONFLICT'), new ApiError(0, 'REQUEST_TIMEOUT'), new ApiError(0, 'NETWORK_ERROR'),
    new ApiError(503, 'SERVICE_UNAVAILABLE'), new ApiError(0, 'INVALID_RESPONSE')])('reconciles %s with GET only and invalidates the previous selection', async error => {
    await ready(); await confirm()
    vi.mocked(sendManualOffer).mockRejectedValue(error)
    vi.mocked(getShipmentById).mockResolvedValue({ ...detail, status: 'ASSIGNED', driverId: d2.id })
    await click('Xác nhận phân công')
    expect(sendManualOffer).toHaveBeenCalledTimes(1); expect(getShipmentById).toHaveBeenCalledTimes(2)
    expect(node.textContent).toContain('Đã đọc lại trạng thái hiện tại')
    expect(node.textContent).not.toContain('Đã gửi đề nghị')
    expect(button('Xác nhận phân công').disabled).toBe(true)
    await click('Hủy'); expect(button('Xác nhận lựa chọn').disabled).toBe(true)
  })
  it('keeps writes locked when reconciliation fails; retry reads without repeating the POST', async () => {
    await ready(); await confirm()
    vi.mocked(sendManualOffer).mockRejectedValue(new ApiError(0, 'REQUEST_TIMEOUT'))
    vi.mocked(getShipmentById).mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await click('Xác nhận phân công')
    expect(button('Xác nhận phân công').disabled).toBe(true)
    vi.mocked(getShipmentById).mockResolvedValue(detail); await click('Đọc lại chi tiết')
    expect(sendManualOffer).toHaveBeenCalledTimes(1); expect(button('Xác nhận phân công').disabled).toBe(true)
    await click('Hủy'); await click(d1.name); await confirm()
    expect(sendManualOffer).toHaveBeenCalledTimes(1)
    expect(button('Xác nhận phân công').disabled).toBe(false)
  })
  it('shows USER_NOT_PROVISIONED as an account issue without trying conflict reconciliation', async () => {
    await ready(); await confirm(); vi.mocked(sendManualOffer).mockRejectedValue(new ApiError(409, 'USER_NOT_PROVISIONED'))
    await click('Xác nhận phân công')
    expect(node.textContent).toContain('Tài khoản chưa được liên kết')
    expect(getShipmentById).toHaveBeenCalledTimes(1)
    expect(button('Xác nhận phân công').disabled).toBe(true)
  })
  it('does not use sample data or read an invalid deep link after list failure', async () => {
    vi.mocked(getShipments).mockRejectedValue(new ApiError(404, 'RESOURCE_NOT_FOUND'))
    await mount('/admin/assignment?shipmentId=bad')
    expect(node.textContent).toContain('API chưa được triển khai')
    expect(getShipmentById).not.toHaveBeenCalled(); expect(sendManualOffer).not.toHaveBeenCalled()
  })
  it('appends drivers independently without discarding the chosen driver or order', async () => {
    vi.mocked(getDrivers).mockResolvedValueOnce(page([d1], 'opaque+/=')).mockResolvedValue(page([d2]))
    await ready()
    await act(async () => node.querySelector('.assignment-drivers .assignment-cards-list')!.dispatchEvent(new Event('scroll')))
    expect(getDrivers).toHaveBeenLastCalledWith({ cursor: 'opaque+/=' }, expect.any(AbortSignal))
    expect(button('Xác nhận lựa chọn').disabled).toBe(false); expect(getShipments).toHaveBeenCalledTimes(1)
    expect(button(d1.name).getAttribute('aria-pressed')).toBe('true')
    expect(button(detail.trackingNumber).getAttribute('aria-pressed')).toBe('true')
    expect(node.querySelector('[aria-label="Phân trang đơn hàng"]')).toBeNull()
  })
  it('ranks loaded pickup points for a fresh driver and keeps server order for stale GPS', async () => {
    const far: ShipmentDetail = { ...detail, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261024BCD234', pickupLocation: { lat: 21.5, lng: 105 } }
    const near = { ...detail, pickupLocation: { lat: 21.001, lng: 105 } }
    const gps = { currentLocation: { lat: 21, lng: 105 }, locationClientTimestamp: new Date().toISOString(), lastLocationUpdatedAt: new Date().toISOString(), isLocationStale: false }
    vi.mocked(getShipments).mockResolvedValue(page([far, near]))
    vi.mocked(getDrivers).mockResolvedValue(page([{ ...d1, ...gps }, { ...d2, ...gps, isLocationStale: true }]))
    await mount()
    const ids = () => [...node.querySelectorAll('.assignment-orders .card-top strong')].map(item => item.textContent)
    expect(ids()).toEqual([far.trackingNumber, near.trackingNumber])
    await click(d1.name); expect(ids()).toEqual([near.trackingNumber, far.trackingNumber])
    await click(near.trackingNumber); await click(d2.name)
    expect(ids()).toEqual([far.trackingNumber, near.trackingNumber])
    expect(button(near.trackingNumber).getAttribute('aria-pressed')).toBe('true')
    expect(getShipmentById).not.toHaveBeenCalled()
    expect(node.textContent).not.toContain('Làm mới đơn')
    expect(node.querySelector('.assignment-orders .col-header')?.contains(button('Xác nhận lựa chọn'))).toBe(true)
  })
  it('aborts a canceled Detail request and ignores its late response after reviewing another order', async () => {
    const second: ShipmentDetail = { ...detail, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261024BCD234' }
    let finish!: (value: ShipmentDetail) => void
    vi.mocked(getShipments).mockResolvedValue(page([detail, second]))
    vi.mocked(getShipmentById).mockImplementationOnce(() => new Promise(resolve => { finish = resolve })).mockResolvedValue(second)
    await ready(); await confirm()
    const oldSignal = vi.mocked(getShipmentById).mock.calls[0][1]!
    await click('Hủy'); await click(second.trackingNumber); await confirm()
    expect(oldSignal.aborted).toBe(true)
    await act(async () => finish(detail))
    expect(node.querySelector('dialog')?.textContent).toContain(second.trackingNumber)
    expect(node.querySelector('dialog')?.textContent).not.toContain(detail.trackingNumber)
    expect(sendManualOffer).not.toHaveBeenCalled()
  })
  it('restores focus when canceling and allows a fresh read on reopening', async () => {
    await ready()
    const trigger = button('Xác nhận lựa chọn'); trigger.focus()
    await confirm()
    expect(document.activeElement).toBe(node.querySelector('#assignment-review-title'))
    const event = new Event('cancel', { cancelable: true })
    await act(async () => node.querySelector('dialog')!.dispatchEvent(event))
    expect(node.querySelector('dialog')).toBeNull(); expect(document.activeElement).toBe(trigger)
    await confirm(); expect(getShipmentById).toHaveBeenCalledTimes(2)
    expect(sendManualOffer).not.toHaveBeenCalled()
  })
  it('aborts a pending write on leaving the page without replay or late success', async () => {
    let finish!: (value: ManualDispatchOffer) => void
    vi.mocked(sendManualOffer).mockImplementation(() => new Promise(resolve => { finish = resolve }))
    await ready(); await confirm(); await click('Xác nhận phân công')
    const writeSignal = vi.mocked(sendManualOffer).mock.calls[0][2]!
    await act(async () => root.render(<p>Đã rời trang phân công</p>))
    expect(writeSignal.aborted).toBe(true)
    await act(async () => finish(offer))
    expect(node.textContent).toBe('Đã rời trang phân công')
    expect(sendManualOffer).toHaveBeenCalledTimes(1); expect(getShipmentById).toHaveBeenCalledTimes(1)
  })
})
