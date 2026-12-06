import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import * as api from '../../api/endpoints/driver-trust'
import { ApiError } from '../../api/client'
import { deliverShipment, getShipmentById, pickupShipment } from '../../api/endpoints/shipments'
import { DriverShipmentDetailPage } from '../driver/DriverShipmentDetailPage'
import { shipmentFixture } from '../customer/shipment-fixture'
import { AdminDriverAccessPage } from './AdminDriverAccessPage'
import { AdminDriverTrustPage } from './AdminDriverTrustPage'
import { DriverAvatarReviewSettings } from './DriverAvatarReviewSettings'
import { ShipmentEvidenceGallery } from './ShipmentEvidenceGallery'
import { trustAvatar, trustDriverId, trustParcel, trustPending, trustReference, trustSelfie, trustShipmentId, trustSummary, trustUser } from './trust-fixtures.test-helper'

const actor = vi.hoisted(() => ({ role: 'CUSTOMER' }))

vi.mock('../../api/endpoints/driver-trust', async original => {
  const actual = await original<typeof api>()
  return Object.fromEntries(Object.keys(actual).map(key => [key, vi.fn()]))
})
vi.mock('../../api/endpoints/shipments', async original => ({ ...await original<object>(), getShipmentById: vi.fn(), pickupShipment: vi.fn(), deliverShipment: vi.fn() }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { ...trustUser, role: actor.role } }) }))
vi.mock('./TrustImage', () => ({ TrustImage: ({ id, label }: { id: string; label: string }) => <span data-image={id}>{label}</span> }))
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.clearAllMocks(); actor.role = 'CUSTOMER'
  vi.mocked(api.getDriverTrustConfig).mockResolvedValue({ enabled: true })
  vi.mocked(api.getAvatarReview).mockResolvedValue({ approved: trustAvatar, pending: null, latest: trustAvatar })
  vi.mocked(api.getTrustAvatarImage).mockResolvedValue(new Blob(['approved'], { type: 'image/webp' }))
  vi.mocked(api.getAvatarSubmissions).mockResolvedValue({ data: [trustPending], nextCursor: null })
  vi.mocked(api.getDriverReports).mockResolvedValue({ data: [], nextCursor: null })
  vi.mocked(api.getShipmentEvidence).mockResolvedValue({ ...trustSummary, requiredKinds: [], evidence: [{ ...trustSelfie, sealedAt: '2026-12-04T00:04:00Z' }] })
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
async function render(element: React.ReactNode, path = '/') {
  await act(async () => root.render(<MemoryRouter initialEntries={[path]}>{element}</MemoryRouter>))
}
async function click(text: string) {
  const button = [...node.querySelectorAll('button')].find(item => item.textContent === text)
  expect(button, text).toBeDefined(); await act(async () => button!.click())
}
async function input(value: string) {
  const field = node.querySelector('textarea')!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(field, value); field.dispatchEvent(new Event('input', { bubbles: true })) })
}
const driverAccess: api.DriverAccess = { driver: { id: trustDriverId, name: 'Nguyễn An', email: 'driver@example.test', phone: null },
  access: { suspended: false, desiredSuspended: false, firebaseSynced: true, reason: null, updatedAt: null }, activeShipmentCount: 0, activeShipments: [], history: [] }

describe('Driver trust user workflows', () => {
  it('blocks the pickup confirmation while either required photo is missing', async () => {
    actor.role = 'DRIVER'
    vi.mocked(getShipmentById).mockResolvedValue({ ...shipmentFixture, driverId: trustDriverId, status: 'ASSIGNED', statusHistory: [] })
    vi.mocked(api.getShipmentEvidence).mockResolvedValue({ ...trustSummary, evidence: [trustSelfie] })
    await render(<Routes><Route path="/driver/shipments/:id" element={<DriverShipmentDetailPage />} /></Routes>, `/driver/shipments/${trustShipmentId}`)
    expect([...node.querySelectorAll('button')].find(button => button.textContent === 'Đã lấy hàng')?.disabled).toBe(true)
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(node.querySelector('.driver-shipment-review')).toBeNull(); expect(pickupShipment).not.toHaveBeenCalled()
  })
  it('allows a pickup review only after both photos belong to the current assignment', async () => {
    actor.role = 'DRIVER'
    const picked = { ...shipmentFixture, driverId: trustDriverId, status: 'PICKED_UP' as const, statusHistory: [] }
    vi.mocked(getShipmentById).mockResolvedValueOnce({ ...picked, status: 'ASSIGNED' }).mockResolvedValue(picked)
    vi.mocked(pickupShipment).mockResolvedValue(picked)
    vi.mocked(api.getShipmentEvidence).mockResolvedValue({ ...trustSummary, evidence: [trustSelfie, trustParcel] })
    await render(<Routes><Route path="/driver/shipments/:id" element={<DriverShipmentDetailPage />} /></Routes>, `/driver/shipments/${trustShipmentId}`)
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(pickupShipment).not.toHaveBeenCalled(); await click('Xác nhận đã lấy hàng')
    expect(pickupShipment).toHaveBeenCalledWith(trustShipmentId, expect.any(AbortSignal))
  })
  it('confirms a handover receipt without calling pickup or delivering prematurely', async () => {
    actor.role = 'DRIVER'
    vi.mocked(getShipmentById).mockResolvedValue({ ...shipmentFixture, driverId: trustDriverId, status: 'PICKED_UP', statusHistory: [] })
    vi.mocked(api.confirmHandoverReceipt).mockResolvedValue(undefined)
    vi.mocked(api.getShipmentEvidence).mockResolvedValue({ ...trustSummary, receiptRequired: true, evidence: [trustSelfie, trustParcel] })
    await render(<Routes><Route path="/driver/shipments/:id" element={<DriverShipmentDetailPage />} /></Routes>, `/driver/shipments/${trustShipmentId}`)
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await click('Xác nhận nhận bàn giao')
    expect(api.confirmHandoverReceipt).toHaveBeenCalledWith(trustShipmentId, expect.any(AbortSignal))
    expect(pickupShipment).not.toHaveBeenCalled(); expect(deliverShipment).not.toHaveBeenCalled()
  })
  it('keeps the approved avatar when a replacement is submitted for review', async () => {
    const approved = vi.fn(); vi.mocked(api.submitDriverAvatar).mockResolvedValue(trustPending)
    await render(<DriverAvatarReviewSettings onApproved={approved} />)
    expect(approved).toHaveBeenCalledOnce()
    const file = new File(['new portrait'], 'new.jpg', { type: 'image/jpeg' }), picker = node.querySelector('input[type=file]')!
    Object.defineProperty(picker, 'files', { configurable: true, value: [file] })
    await act(async () => picker.dispatchEvent(new Event('change', { bubbles: true })))
    expect(api.submitDriverAvatar).toHaveBeenCalledWith(file, expect.any(AbortSignal))
    expect(node.textContent).toContain('Ảnh mới đang chờ duyệt'); expect(node.textContent).toContain('Ảnh đã duyệt trước đó vẫn được giữ')
    expect(approved).toHaveBeenCalledOnce(); expect(api.getTrustAvatarImage).not.toHaveBeenCalledWith(trustPending.id, expect.anything())
  })
  it('submits a Customer report against the displayed evidence without locking the Driver', async () => {
    vi.mocked(api.createDriverReport).mockResolvedValue({ id: '40a00000-0000-4000-8000-000000000001', referenceId: trustReference.id, state: 'OPEN', description: 'Ảnh tài xế khác người đến lấy hàng', resolution: null, createdAt: '2026-12-04T00:05:00Z', updatedAt: '2026-12-04T00:05:00Z' })
    await render(<ShipmentEvidenceGallery shipmentId={trustShipmentId} status="PICKED_UP" />)
    await act(async () => { const details = node.querySelector('details')!; details.open = true; details.dispatchEvent(new Event('toggle')) })
    await click('Báo cáo tài xế không giống ảnh'); await input('Ảnh tài xế khác người đến lấy hàng')
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(api.createDriverReport).toHaveBeenCalledWith(trustShipmentId, trustReference.id, 'Ảnh tài xế khác người đến lấy hàng', expect.any(AbortSignal))
    expect(api.setDriverAccess).not.toHaveBeenCalled()
  })
  it('does not expose the report action before the pickup selfie is confirmed', async () => {
    vi.mocked(api.getShipmentEvidence).mockResolvedValue({ ...trustSummary, evidence: [trustSelfie] })
    await render(<ShipmentEvidenceGallery shipmentId={trustShipmentId} status="ASSIGNED" />)
    await act(async () => { const details = node.querySelector('details')!; details.open = true; details.dispatchEvent(new Event('toggle')) })
    expect(node.textContent).not.toContain('Báo cáo tài xế không giống ảnh')
  })
  it('requires an explicit Admin decision and keeps a stale review open for refresh', async () => {
    vi.mocked(api.reviewDriverAvatar).mockRejectedValue(new ApiError(409, 'AVATAR_REVIEW_STALE'))
    await render(<AdminDriverTrustPage />); expect(api.reviewDriverAvatar).not.toHaveBeenCalled()
    await click('Xem ảnh và duyệt'); expect(node.querySelector(`[data-image="${trustPending.id}"]`)).not.toBeNull()
    await click('Duyệt ảnh này')
    expect(api.reviewDriverAvatar).toHaveBeenCalledWith(trustPending.id, 'APPROVED', '', expect.any(AbortSignal))
    expect(node.querySelector('dialog')?.textContent).toContain('Ảnh đã thay đổi hoặc được xử lý')
  })
  it('does not lock an account until Admin enters a reason and confirms, and shows pending Firebase sync', async () => {
    vi.mocked(api.getDriverAccess).mockResolvedValue(driverAccess)
    vi.mocked(api.setDriverAccess).mockResolvedValue({ ...driverAccess, access: { suspended: true, desiredSuspended: true, firebaseSynced: false, reason: 'Đã xác minh sự việc', updatedAt: '2026-12-04T00:06:00Z' } })
    await render(<Routes><Route path="/admin/drivers/:id/trust" element={<AdminDriverAccessPage />} /></Routes>, `/admin/drivers/${trustDriverId}/trust`)
    await click('Khóa tài khoản'); expect(api.setDriverAccess).not.toHaveBeenCalled()
    await input('Đã xác minh sự việc')
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(api.setDriverAccess).toHaveBeenCalledWith(trustDriverId, true, 'Đã xác minh sự việc', undefined, expect.any(AbortSignal))
    expect(node.textContent).toContain('Tài khoản vẫn bị chặn thao tác trong ParcelFlow')
    expect(node.textContent).toContain('Thử đồng bộ trạng thái đăng nhập')
  })
})
