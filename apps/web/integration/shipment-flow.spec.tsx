import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../src/api/client'
import { sendManualOffer } from '../src/api/endpoints/driver-assignments'
import { assignShipment, createShipment, deliverShipment, getDriverHistorySummary, getShipments, pickupShipment } from '../src/api/endpoints/shipments'
import { getShipmentDirections } from '../src/api/endpoints/directions'
import { getShipmentTracking } from '../src/api/endpoints/tracking'
import { getNotifications } from '../src/api/endpoints/notifications'
import { getCustomers } from '../src/api/endpoints/customers'
import { CustomerNotificationsPage } from '../src/features/customer/CustomerNotificationsPage'
import { AdminAccountsPage } from '../src/features/admin/AdminAccountsPage'
import { AdminAssignmentPage } from '../src/features/admin/AdminAssignmentPage'
import { AdminShipmentsPage } from '../src/features/admin/AdminShipmentsPage'
import { AdminShipmentDetailPage } from '../src/features/admin/AdminShipmentDetailPage'
import { CustomerCreatePage } from '../src/features/customer/CustomerCreatePage'
import { CustomerShipmentsPage } from '../src/features/customer/CustomerShipmentsPage'
import { CustomerShipmentDetailPage } from '../src/features/customer/CustomerShipmentDetailPage'
import { CustomerHistoryPage } from '../src/features/customer/CustomerHistoryPage'
import { DriverShipments } from '../src/features/driver/DriverShipments'
import { DriverShipmentDetailPage } from '../src/features/driver/DriverShipmentDetailPage'
import type { ShipmentAddressValue } from '../src/features/customer/ShipmentAddressModal'
import { startServer, userId } from './fixture-client'

const session = vi.hoisted(() => ({ actor: 'customer', saveAddress: null as null | ((value: ShipmentAddressValue) => void) }))
vi.mock('../src/features/auth/useAuth', () => ({ useAuth: () => ({ user: { id: session.actor, displayName: session.actor,
  role: session.actor.startsWith('driver') ? 'DRIVER' : session.actor === 'admin' ? 'ADMIN' : 'CUSTOMER' } }) }))
vi.mock('../src/features/auth/session', () => ({ readSessionToken: async () => session.actor }))
vi.mock('../src/features/customer/ShipmentAddressModal', () => ({ ShipmentAddressModal: ({ onSave }: {
  onSave: (value: ShipmentAddressValue) => void
}) => { session.saveAddress = onSave; return <div data-testid="address-fixture" /> } }))
vi.mock('../src/components/shipment/ShipmentTracking', () => ({ ShipmentTracking: () => null }))

const payload = {
  pickupAddress: '144 Xuan Thuy', pickupLocation: { lat: 21.037, lng: 105.783 },
  dropoffAddress: '1 Dai Co Viet', dropoffLocation: { lat: 21.008, lng: 105.842 },
  recipientName: 'Nguoi nhan', recipientPhone: '0901234567',
}
let server: Awaited<ReturnType<typeof startServer>>
let root: Root, node: HTMLDivElement
let version = 0
let loseAssignmentResponse = false
let failDetail = false
let legacyHistorySummary = false
let requests: { method: string; path: string; status?: number }[] = []
const nativeFetch = globalThis.fetch

const originalShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
beforeAll(async () => {
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false } })
  server = await startServer()
})
afterAll(async () => {
  await server?.close()
  for (const [name, descriptor] of [['showModal', originalShow], ['close', originalClose]] as const) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
})
beforeEach(async () => {
  await server.reset()
  session.actor = 'customer'; session.saveAddress = null
  loseAssignmentResponse = false; failDetail = false; legacyHistorySummary = false; requests = []
  vi.stubEnv('VITE_API_URL', server.base)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? String(input) : input.url)
    if (url.origin !== new URL(server.base).origin) throw new Error('Integration tests only access the isolated local API')
    const record = { method: init?.method ?? 'GET', path: url.pathname + url.search, status: undefined as number | undefined }
    requests.push(record)
    if (failDetail && record.method === 'GET' && /^\/v1\/shipments\/sh_/.test(url.pathname)) {
      record.status = 503
      return Response.json({ code: 'SERVICE_UNAVAILABLE' }, { status: 503 })
    }
    if (legacyHistorySummary && url.pathname === '/v1/shipments/history-summary') {
      record.status = 400
      return Response.json({ code: 'VALIDATION_ERROR', errors: [{ field: 'shipmentId', message: 'Invalid ID' }] }, { status: 400 })
    }
    const response = await nativeFetch(input, init)
    record.status = response.status
    if (loseAssignmentResponse && record.method === 'POST' && url.pathname.endsWith('/assignment-offers')) {
      loseAssignmentResponse = false
      await response.text()
      throw new TypeError('Isolated lost response after server commit')
    }
    return response
  })
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => {
  if (root) await act(async () => root.unmount())
  node?.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs()
})

async function eventually(assertion: () => void) {
  const until = Date.now() + 5000
  for (;;) {
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
    try { assertion(); return } catch (error) { if (Date.now() > until) throw error }
  }
}
async function mount(path: string, actor = 'customer') {
  session.actor = actor
  await act(async () => root.render(<MemoryRouter key={++version} initialEntries={[path]}><Routes>
    <Route path="/customer/create" element={<CustomerCreatePage />} />
    <Route path="/customer/shipments" element={<CustomerShipmentsPage />} />
    <Route path="/customer/history" element={<CustomerHistoryPage />} />
    <Route path="/customer/notifications" element={<CustomerNotificationsPage />} />
    <Route path="/admin/accounts" element={<AdminAccountsPage />} />
    <Route path="/customer/shipments/:id" element={<CustomerShipmentDetailPage />} />
    <Route path="/admin/shipments" element={<AdminShipmentsPage />} />
    <Route path="/admin/shipments/:id" element={<AdminShipmentDetailPage />} />
    <Route path="/admin/assignment" element={<AdminAssignmentPage />} />
    <Route path="/driver" element={<DriverShipments />} />
    <Route path="/driver/shipments/:id" element={<DriverShipmentDetailPage />} />
  </Routes></MemoryRouter>))
}
function button(text: string) {
  const found = [...node.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent?.includes(text))
  if (!found) throw new Error('Missing button: ' + text)
  return found
}
async function click(text: string) { await act(async () => button(text).click()) }
async function follow(text: string) {
  const link = [...node.querySelectorAll<HTMLAnchorElement>('a')].find(item => item.textContent === text)!
  expect(link).toBeTruthy()
  await act(async () => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
}
async function fill(name: string, value: string) {
  await act(async () => {
    const input = node.querySelector<HTMLInputElement>(`[name="${name}"]`)!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function submitSearch() {
  await act(async () => {
    node.querySelector<HTMLFormElement>('form.driver-shipment-search')!
      .dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}
async function create(overrides: Partial<typeof payload> = {}) {
  session.actor = 'customer'
  return createShipment({ ...payload, ...overrides }, crypto.randomUUID())
}
async function assignment(id: string, driver = 'driver1', canSubmit = true) {
  await mount('/admin/assignment?shipmentId=' + id, 'admin')
  await eventually(() => expect(button('driver1').disabled).toBe(false))
  await click(driver); await click('Xác nhận lựa chọn')
  await eventually(() => expect(node.querySelector('.assignment-dialog .admin-shipment-detail')).not.toBeNull())
  expect(button('Xác nhận phân công').disabled).toBe(!canSubmit)
}
const assignmentPosts = () => requests.filter(request => request.method === 'POST' && request.path.endsWith('/assignment-offers'))
async function effects() {
  const result = await server.query(`SELECT
    (SELECT count(*)::int FROM shipments) AS shipments,
    (SELECT count(*)::int FROM shipment_status_events WHERE action <> 'CREATED') AS events,
    (SELECT count(*)::int FROM notifications WHERE kind <> 'CREATED') AS notifications`)
  return result.rows[0]
}

describe('Week 6 UI → real Nest HTTP → isolated SQL (Firebase/address fixtures, no GPS)', () => {
  it('creates from the form and reads the same persisted order in Customer detail/list and Admin list', async () => {
    await mount('/customer/create')
    for (const kind of ['pickup', 'dropoff'] as const) {
      await act(async () => node.querySelector<HTMLButtonElement>(`#shipment-${kind}Location`)!.click())
      await act(async () => session.saveAddress!({ street: payload[`${kind}Address`], area: '', details: '',
        point: payload[`${kind}Location`], divisions: null }))
    }
    await fill('senderName', 'Nguoi gui'); await fill('senderPhone', '0912345678')
    await fill('recipientName', payload.recipientName); await fill('recipientPhone', payload.recipientPhone)
    await fill('packageWeightKg', '3')
    for (const field of ['packageLengthCm', 'packageWidthCm', 'packageHeightCm']) await fill(field, '10')
    await eventually(() => expect(node.querySelector('.shipment-receipt-total')?.textContent).toContain('21.000'))
    expect(requests.filter(request => request.method === 'POST' && request.path === '/v1/shipments')).toHaveLength(0)
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await eventually(() => expect(node.textContent).toContain('Đã tạo đơn thành công'))
    const trackingNumber = node.querySelector('.customer-tracking-number')!.textContent!
    const prices = await server.query('SELECT price FROM shipment_pricing')
    expect(prices.rows[0].price).toMatchObject({ totalVnd: 21000, platformFeeVnd: 4200, driverEarningsVnd: 16800 })
    expect(requests.filter(request => request.method === 'POST' && request.path === '/v1/shipments')).toHaveLength(1)
    await follow('Xem đơn vừa tạo')
    await eventually(() => expect(node.querySelector('.shipment-history')?.textContent).toContain('Đã tạo đơn'))
    expect(node.textContent).toContain(trackingNumber)
    await follow('Về danh sách đơn')
    await eventually(() => expect(node.querySelector('tbody')?.textContent).toContain(trackingNumber))
    await follow('Xem chi tiết')
    await eventually(() => expect(node.querySelector('.customer-result')?.textContent).toContain(trackingNumber))
    await mount('/admin/shipments', 'admin')
    await eventually(() => expect(node.querySelector('tbody')?.textContent).toContain(trackingNumber))
    await follow('Xem chi tiết')
    await eventually(() => expect(node.querySelector('.shipment-history')?.textContent).toContain('Đã tạo đơn'))
    await follow('Phân công tài xế')
    await eventually(() => expect(button('driver1').disabled).toBe(false))
    expect(node.querySelector('.admin-shipment-detail')).toBeNull()
    await click('driver1'); await click('Xác nhận lựa chọn')
    await eventually(() => expect(node.querySelector('.assignment-dialog .admin-shipment-detail')?.textContent).toContain(trackingNumber))
    expect(assignmentPosts()).toHaveLength(0)
    expect(await effects()).toEqual({ shipments: 1, events: 0, notifications: 0 })
  })

  it('assigns and reassigns through the UI, updates history and enforces Driver ownership', async () => {
    const shipment = await create()
    await assignment(shipment.id); await click('Xác nhận phân công')
    await eventually(() => expect(node.textContent).toContain('Đã gửi đề nghị'))
    expect(node.querySelector('dialog')).toBeNull()
    expect(await effects()).toEqual({ shipments: 1, events: 0, notifications: 0 })
    await mount('/driver?view=pending', 'driver1')
    await eventually(() => expect(button('Chấp nhận').disabled).toBe(false))
    await click('Chấp nhận')
    await eventually(() => expect(node.textContent).toContain('Đã chấp nhận đơn'))
    await mount('/driver', 'driver1')
    await eventually(() => expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(shipment.trackingNumber))
    await assignment(shipment.id, 'driver1', false)
    expect(assignmentPosts()).toHaveLength(1)
    await click('Hủy'); await click('driver2'); await click('Xác nhận lựa chọn')
    await eventually(() => expect(button('Xác nhận phân công').disabled).toBe(false))
    await click('Xác nhận phân công')
    await eventually(() => expect(node.querySelector('.admin-api-message[role=status]')?.textContent).toContain('driver2'))
    expect(assignmentPosts()).toHaveLength(2)
    await mount('/driver?view=pending', 'driver2')
    await eventually(() => expect(button('Chấp nhận').disabled).toBe(false))
    await click('Chấp nhận')
    await eventually(() => expect(node.textContent).toContain('Đã chấp nhận đơn'))
    expect(await effects()).toEqual({ shipments: 1, events: 2, notifications: 2 })
    await mount('/customer/shipments/' + shipment.id)
    await eventually(() => expect(node.querySelector('.shipment-history')?.textContent).toContain('Đã gán lại tài xế'))
    expect(node.querySelector('.shipment-history')?.textContent).toContain('Người thực hiện: Quản trị viên')
    expect(node.querySelector('.shipment-history')?.textContent).not.toContain(userId(4))
    for (const [actor, expected] of [['driver1', 403], ['driver2', 200], ['other', 403]] as const) {
      const response = await fetch(server.base + '/shipments/' + shipment.id, { headers: { Authorization: 'Bearer ' + actor } })
      expect(response.status).toBe(expected)
    }
  })

  it('reconciles a lost response after a real commit without sending another assignment', async () => {
    const shipment = await create(); await assignment(shipment.id)
    loseAssignmentResponse = true
    await click('Xác nhận phân công')
    await eventually(() => expect(node.textContent).toContain('Máy chủ đã nhận đề nghị'))
    expect(button('Xác nhận phân công').disabled).toBe(true)
    expect(assignmentPosts()).toHaveLength(1)
    expect(await effects()).toEqual({ shipments: 1, events: 0, notifications: 0 })
    expect((await server.query('SELECT status FROM auto_dispatch_offers')).rows).toEqual([{ status: 'PENDING' }])
  })

  it('rolls back a SQL write failure and blocks double-submit while recovering through GET', async () => {
    const shipment = await create(); await assignment(shipment.id)
    await server.failNextAssignment()
    await act(async () => { button('Xác nhận phân công').click(); button('Xác nhận phân công').click() })
    await eventually(() => expect(node.textContent).toContain('Đã đọc lại trạng thái hiện tại'))
    expect(assignmentPosts()).toHaveLength(1)
    expect(assignmentPosts()[0].status).toBe(503)
    expect(await effects()).toEqual({ shipments: 1, events: 0, notifications: 0 })
    expect(button('Xác nhận phân công').disabled).toBe(true)
  })

  it('keeps writes locked after failed reconciliation; the recovery action only reads', async () => {
    const shipment = await create(); await assignment(shipment.id)
    loseAssignmentResponse = true; failDetail = true
    await click('Xác nhận phân công')
    await eventually(() => expect(node.textContent).toContain('thao tác ghi đang bị khóa'))
    expect(button('Xác nhận phân công').disabled).toBe(true)
    failDetail = false
    await click('Đọc lại chi tiết')
    await eventually(() => expect(node.textContent).toContain('Máy chủ đã nhận đề nghị'))
    expect(assignmentPosts()).toHaveLength(1)
    expect(await effects()).toEqual({ shipments: 1, events: 0, notifications: 0 })
    expect((await server.query('SELECT status FROM auto_dispatch_offers')).rows).toEqual([{ status: 'PENDING' }])
  })

  it('shows rejection and timeout in the Driver history without assigning either shipment', async () => {
    const rejected = await create()
    const expired = await create()
    await assignment(rejected.id); await click('Xác nhận phân công')
    await eventually(() => expect(node.textContent).toContain('Đã gửi đề nghị'))
    await mount('/driver?view=pending', 'driver1')
    await eventually(() => expect(button('Từ chối').disabled).toBe(false))
    await click('Từ chối')
    await eventually(() => expect(node.textContent).toContain('Đã từ chối đơn'))

    await assignment(expired.id); await click('Xác nhận phân công')
    await eventually(() => expect(node.textContent).toContain('Đã gửi đề nghị'))
    await server.query('UPDATE auto_dispatch_offers SET "expiresAt"=clock_timestamp() WHERE "shipmentId"=$1', [expired.id])
    await mount('/driver?view=history', 'driver1')
    await eventually(() => {
      expect(node.textContent).toContain('Đã từ chối')
      expect(node.textContent).toContain('Hết thời gian phản hồi')
      expect(node.textContent).toContain(rejected.trackingNumber)
      expect(node.textContent).toContain(expired.trackingNumber)
    })
    expect(await effects()).toEqual({ shipments: 2, events: 0, notifications: 0 })
  })

  it('reads current state after a real 409 when pickup happens after review', async () => {
    const shipment = await create(); await assignment(shipment.id)
    // Advance the isolated order after review to exercise a concurrent pickup conflict.
    await server.query(`UPDATE shipments SET status='PICKED_UP', "driverId"=$2 WHERE id=$1`, [shipment.id, userId(3)])
    await click('Xác nhận phân công')
    await eventually(() => expect(node.textContent).toContain('Đã đọc lại trạng thái hiện tại'))
    expect(assignmentPosts()[0].status).toBe(409)
    expect(button('Xác nhận phân công').disabled).toBe(true)
    expect(node.textContent).toContain('không còn cho phép phân công')
    expect(await effects()).toEqual({ shipments: 1, events: 0, notifications: 0 })
  })

  it('uses server cursors and exact tracking filters for persisted Customer orders', async () => {
    const shipments: Awaited<ReturnType<typeof create>>[] = []
    for (let index = 0; index < 21; index++) shipments.push(await create())
    await mount('/customer/shipments')
    await eventually(() => expect(node.querySelectorAll('tbody tr')).toHaveLength(20))
    await click('Trang tiếp')
    await eventually(() => expect(node.querySelectorAll('tbody tr')).toHaveLength(1))
    expect(requests.some(request => request.path.includes('cursor='))).toBe(true)
    await fill('trackingNumber', shipments[0].trackingNumber)
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await eventually(() => expect(node.querySelector('tbody')?.textContent).toContain(shipments[0].trackingNumber))
    expect(node.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(button('Trang trước').disabled).toBe(true)
    const lastRead = requests.filter(request => request.path.startsWith('/v1/shipments?')).at(-1)!
    expect(lastRead.path).toContain('trackingNumber=' + shipments[0].trackingNumber)
    expect(lastRead.path).not.toContain('cursor=')
    await mount('/admin/shipments', 'admin')
    await eventually(() => expect(node.querySelectorAll('tbody tr')).toHaveLength(20))
    await click('Trang sau')
    await eventually(() => expect(node.querySelectorAll('tbody tr')).toHaveLength(1))
    await fill('trackingNumber', shipments[0].trackingNumber)
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    await eventually(() => expect(node.querySelector('tbody')?.textContent).toContain(shipments[0].trackingNumber))
    expect(node.querySelectorAll('tbody tr')).toHaveLength(1)
    expect(button('Trang trước').disabled).toBe(true)
  })

  it('shows a real forbidden read as an error rather than old shipment data', async () => {
    const shipment = await create()
    await mount('/customer/shipments/' + shipment.id, 'other')
    await eventually(() => expect(node.querySelector('[role=alert]')).not.toBeNull())
    expect(requests.at(-1)?.status).toBe(403)
    expect(node.textContent).not.toContain(shipment.trackingNumber)
    expect(node.querySelector('.shipment-history')).toBeNull()
  })
})

describe('Driver list/detail → real Nest HTTP → isolated SQL (Firebase fixture)', () => {
  it('counts all of the current driver’s terminal orders across history pages and filters', async () => {
    const delivered = [await create({ recipientName: 'Người nhận cần tìm' })]
    for (let index = 0; index < 20; index++) delivered.push(await create())
    const failed = await create(), active = await create(), other = await create()
    await server.query(`UPDATE shipments SET status='DELIVERED', "driverId"=$1 WHERE id=ANY($2::text[])`,
      [userId(3), delivered.map(order => order.id)])
    await server.query(`UPDATE shipments SET status='DELIVERY_FAILED', "driverId"=$1, "failedByUserId"=$1,
      "failedByRole"='DRIVER', "failureReason"='Không liên hệ được' WHERE id=$2`, [userId(3), failed.id])
    await server.query(`UPDATE shipments SET status='ASSIGNED', "driverId"=$1 WHERE id=$2`, [userId(3), active.id])
    await server.query(`UPDATE shipments SET status='DELIVERED', "driverId"=$1 WHERE id=$2`, [userId(4), other.id])
    await server.query(`INSERT INTO shipment_status_events
      (id, "shipmentId", action, "fromStatus", "toStatus", "actorUserId", "actorRole", reason, "occurredAt")
      SELECT gen_random_uuid(), id, status, 'PICKED_UP', status, "driverId", 'DRIVER', "failureReason", clock_timestamp()
      FROM shipments WHERE status IN ('DELIVERED', 'DELIVERY_FAILED')`)

    const cards = () => [...node.querySelectorAll<HTMLButtonElement>('.driver-overview-stats button')]
    const counts = () => cards().map(card => card.querySelector('.driver-stat-value')?.textContent)
    const list = () => node.querySelector('.driver-shipment-list')
    await mount('/driver?view=history', 'driver1')
    await eventually(() => {
      expect(counts()).toEqual(['21', '1'])
      expect(list()?.children).toHaveLength(20)
    })
    await click('Trang tiếp')
    await eventually(() => expect(list()?.children).toHaveLength(2))
    expect(counts()).toEqual(['21', '1'])
    await act(async () => cards()[1].click())
    await eventually(() => expect(list()?.textContent).toContain(failed.trackingNumber))
    expect(list()?.children).toHaveLength(1)
    expect(button('Trang trước').disabled).toBe(true)

    await act(async () => cards()[0].click())
    await fill('search', 'nhan can tim')
    await submitSearch()
    await eventually(() => expect(list()?.textContent).toContain(delivered[0].trackingNumber))
    expect(list()?.children).toHaveLength(1)
    expect(counts()).toEqual(['21', '1'])
    expect(cards()[0].getAttribute('aria-pressed')).toBe('true')

    session.actor = 'driver2'
    await expect(getDriverHistorySummary()).resolves.toEqual({ delivered: 1, failed: 0 })
    await expect(apiClient('/shipments/history-summary?driverId=' + userId(3))).rejects.toMatchObject({ status: 400 })
    for (const actor of ['customer', 'admin']) {
      session.actor = actor
      await expect(getDriverHistorySummary()).rejects.toMatchObject({ status: 403 })
    }
    legacyHistorySummary = true
    await mount('/driver?view=history', 'driver1')
    await eventually(() => {
      expect(counts()).toEqual(['21', '1'])
      expect(list()?.children).toHaveLength(20)
    })
    expect(node.textContent).not.toContain('Chưa tải được thống kê')
    await act(async () => cards()[1].click())
    await eventually(() => expect(list()?.textContent).toContain(failed.trackingNumber))
    expect(counts()).toEqual(['21', '1'])
  })

  it('finds assigned shipments across pages by code, either address or recipient name', async () => {
    const target = await create({ pickupAddress: '12 Đường Số 7, Hà Nội', dropoffAddress: '18 Phố Bạch Mai, Hà Nội',
      recipientName: 'Nguyễn Thị Ánh' })
    const newerOrders = []
    for (let index = 0; index < 20; index++) newerOrders.push(await create({ dropoffAddress: '60 Phố Huế, Hà Nội' }))
    session.actor = 'admin'
    for (const order of [target, ...newerOrders]) await assignShipment(order.id, userId(3))

    await mount('/driver', 'driver1')
    await eventually(() => expect(node.querySelectorAll('.driver-shipment-list li')).toHaveLength(20))
    expect(node.querySelector('.driver-shipment-list')?.textContent).not.toContain(target.trackingNumber)
    expect(node.querySelectorAll('.driver-shipment-list')).toHaveLength(1)
    await fill('search', 'ha noi'); await submitSearch()
    await eventually(() => expect(button('Trang tiếp').disabled).toBe(false))
    await click('Trang tiếp')
    await eventually(() => expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(target.trackingNumber))
    expect(node.querySelectorAll('.driver-shipment-list li')).toHaveLength(1)
    const firstApiPage = await getShipments({ search: 'ha noi', driverView: 'active', limit: 20 })
    const cursor = firstApiPage.pagination.nextCursor!
    expect(cursor).toBeTruthy()
    const nextApiPage = await getShipments({ search: 'ha noi', driverView: 'active', limit: 20, cursor })
    expect(nextApiPage.data.map(shipment => shipment.id)).toEqual([target.id])
    await expect(getShipments({ search: 'thi anh', driverView: 'active', cursor })).rejects.toMatchObject({ status: 400 })
    await expect(getShipments({ search: 'ha noi', driverView: 'history', cursor })).rejects.toMatchObject({ status: 400 })
    await expect(getShipments({ cursor })).rejects.toMatchObject({ status: 400 })
    await expect(apiClient('/shipments/search?search=thi+anh', {
      method: 'POST', body: JSON.stringify({ search: 'thi anh' }), expectedStatus: 200,
    })).rejects.toMatchObject({ status: 400 })

    await act(async () => {
      node.querySelector<HTMLButtonElement>('.driver-stat-card[data-tone="delivering"]')!.click()
    })
    await eventually(() => expect(node.textContent).toContain('Không tìm thấy đơn khớp với từ khóa và trạng thái đã chọn.'))
    await act(async () => {
      node.querySelector<HTMLButtonElement>('.driver-stat-card[data-tone="pickup"]')!.click()
    })
    for (const keyword of ['duong so 7', 'PHỐ BẠCH MAI', 'thi anh', target.trackingNumber.slice(-6).toLowerCase(),
      target.trackingNumber.slice(-4), '  ' + target.trackingNumber.toLowerCase() + '  ']) {
      await fill('search', keyword); await submitSearch()
      await eventually(() => expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(target.trackingNumber))
      expect(node.querySelectorAll('.driver-shipment-list li')).toHaveLength(1)
    }
    await fill('search', '%')
    await submitSearch()
    await eventually(() => expect(node.textContent).toContain('Không tìm thấy đơn khớp với từ khóa'))
    await fill('search', target.trackingNumber); await submitSearch()
    await eventually(() => expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(target.trackingNumber))
    await follow('Xem đơn lấy hàng')
    await eventually(() => expect(node.querySelector('.driver-detail-card .driver-home-card-identity')?.textContent).toContain(target.trackingNumber))

    await mount('/driver', 'driver2')
    await fill('search', 'thi anh'); await submitSearch()
    await eventually(() => expect(node.textContent).toContain('Không tìm thấy đơn khớp với từ khóa'))
    expect(requests).toContainEqual({ method: 'POST', path: '/v1/shipments/search?limit=100&driverView=active', status: 200 })
    expect(node.querySelector('.driver-shipment-list')).toBeNull()
    expect(node.textContent).not.toContain(target.trackingNumber)
    session.actor = 'customer'
    await expect(getShipments({ search: 'thi anh' })).rejects.toMatchObject({ status: 403 })
  })

  it('searches Driver pending offers and history across partial tracking code, addresses, and recipient name', async () => {
    const match = await create({ pickupAddress: '12 Đường Số 7, Cầu Giấy', dropoffAddress: '18 Phố Bạch Mai, Hai Bà Trưng',
      recipientName: 'Nguyễn Thị Ánh' })
    const other = await create({ pickupAddress: '99 Láng Hạ', dropoffAddress: '55 Kim Mã', recipientName: 'Trần Văn Bình' })
    session.actor = 'admin'
    await sendManualOffer(match.id, userId(3))
    await sendManualOffer(other.id, userId(3))

    await mount('/driver?view=pending', 'driver1')
    await eventually(() => expect(node.querySelectorAll('.driver-shipment-list li')).toHaveLength(2))
    for (const keyword of [match.trackingNumber.slice(-6).toLowerCase(), 'duong so 7', 'PHỐ BẠCH MAI', 'thi anh']) {
      await fill('search', keyword); await submitSearch()
      await eventually(() => expect(node.querySelectorAll('.driver-shipment-list li')).toHaveLength(1))
      expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(match.trackingNumber)
      expect(node.querySelector('.driver-shipment-list')?.textContent).not.toContain(other.trackingNumber)
    }

    await mount('/driver?view=pending', 'driver2')
    await fill('search', 'thi anh'); await submitSearch()
    await eventually(() => expect(node.textContent).toContain('Không tìm thấy đơn khớp với từ khóa.'))

    session.actor = 'admin'
    await assignShipment(other.id, userId(3))
    session.actor = 'driver1'
    await pickupShipment(other.id)
    await deliverShipment(other.id, 'Đã giao')
    await mount('/driver?view=history', 'driver1')
    await fill('search', other.trackingNumber.slice(-6).toLowerCase()); await submitSearch()
    await eventually(() => expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(other.trackingNumber))
  })

  it('shows delivered orders in Customer history and the same lifecycle to Customer and Admin', async () => {
    const shipment = await create(), active = await create()
    session.actor = 'admin'; await assignShipment(shipment.id, userId(3))
    session.actor = 'driver1'; await pickupShipment(shipment.id)
    await mount('/admin/shipments/' + shipment.id, 'admin')
    await eventually(() => expect(node.querySelector('.shipment-history li:last-child')?.textContent).toContain('Đã lấy hàng'))
    expect(node.textContent).not.toContain('Xác nhận đã lấy hàng')
    session.actor = 'driver1'
    await deliverShipment(shipment.id, 'Giao tận tay')
    await mount('/customer/history')
    await eventually(() => expect(node.querySelector('tbody')?.textContent).toContain(shipment.trackingNumber))
    expect(node.textContent).not.toContain(active.trackingNumber)
    expect(requests.at(-1)?.path).toContain('status=DELIVERED')
    expect(node.querySelectorAll('tbody tr')).toHaveLength(1)
    await follow('Xem chi tiết')
    await eventually(() => expect(node.querySelector('.shipment-history li:last-child')?.textContent).toContain('Giao thành công'))
    expect(node.querySelectorAll('.shipment-history li')).toHaveLength(4)
    expect(node.textContent).toContain('Giao tận tay')
    expect(node.querySelector('textarea')).toBeNull()
    await mount('/admin/shipments/' + shipment.id, 'admin')
    await eventually(() => expect(node.querySelectorAll('.shipment-history li')).toHaveLength(4))
    expect(node.textContent).toContain('Giao thành công')
    expect(node.textContent).toContain('Giao tận tay')
    expect(node.querySelector('textarea')).toBeNull()
    await mount('/customer/history', 'other')
    await eventually(() => expect(node.querySelector('.customer-empty h2')?.textContent).toBe('Chưa có đơn giao thành công'))
    expect(node.textContent).not.toContain(shipment.trackingNumber)
    await mount('/customer/shipments/' + shipment.id, 'other')
    await eventually(() => expect(node.querySelector('[role=alert]')).not.toBeNull())
    expect(requests.at(-1)?.status).toBe(403)
    expect(node.textContent).not.toContain(shipment.trackingNumber)
  })

  it('shows only assigned orders and completes real pickup and delivery through the UI', async () => {
    const own = await create(), other = await create()
    session.actor = 'admin'
    await assignShipment(own.id, userId(3)); await assignShipment(other.id, userId(4))
    await mount('/driver', 'driver1')
    await eventually(() => expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(own.trackingNumber))
    expect(node.querySelectorAll('.driver-shipment-list > li')).toHaveLength(1)
    expect(node.textContent).not.toContain(other.trackingNumber)
    await follow('Xem đơn lấy hàng')
    await eventually(() => expect(node.textContent).toContain('Lịch sử trạng thái'))
    await click('Đã lấy hàng'); await click('Xác nhận đã lấy hàng')
    await eventually(() => expect(node.textContent).toContain('Máy chủ đã xác nhận lấy hàng.'))
    const pickups = requests.filter(request => request.path.endsWith('/pickup'))
    expect(pickups).toHaveLength(1); expect(pickups[0].status).toBe(200)
    expect((await server.query('SELECT status FROM shipments WHERE id=$1', [own.id])).rows[0].status).toBe('PICKED_UP')
    await eventually(() => expect(node.querySelector('#driver-delivery-notes')).not.toBeNull())
    await act(async () => {
      const notes = node.querySelector<HTMLTextAreaElement>('#driver-delivery-notes')!
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(notes, '  Giao tận tay  ')
      notes.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await click('Giao thành công'); await click('Xác nhận giao thành công')
    await eventually(() => expect(node.textContent).toContain('Máy chủ đã xác nhận giao thành công.'))
    const deliveries = requests.filter(request => request.path.endsWith('/deliver'))
    expect(deliveries).toHaveLength(1); expect(deliveries[0].status).toBe(200)
    await eventually(() => expect(node.querySelector('.shipment-history')?.textContent).toContain('Đang giao hàng → Giao thành công'))
    expect(node.textContent).toContain('Giao tận tay')
    expect((await server.query('SELECT status, "proofOfDeliveryNotes" FROM shipments WHERE id=$1', [own.id])).rows[0]).toEqual({
      status: 'DELIVERED',
      proofOfDeliveryNotes: 'Giao tận tay',
    })
    await follow('← Về trang chủ')
    await eventually(() => expect(node.querySelector('.driver-list-message')?.textContent).toBe('Chưa có đơn trên trang này.'))
    await mount('/driver?view=history', 'driver1')
    await eventually(() => expect(node.querySelector('.driver-shipment-list')?.textContent).toContain(own.trackingNumber))
  })
  it('removes the old Driver access after a real reassignment', async () => {
    const order = await create(); session.actor = 'admin'; await assignShipment(order.id, userId(3))
    await mount('/driver/shipments/' + order.id, 'driver1')
    await eventually(() => expect(node.textContent).toContain(order.trackingNumber))
    session.actor = 'admin'; await assignShipment(order.id, userId(4)); session.actor = 'driver1'
    await click('Đọc lại thông tin đơn')
    await eventually(() => expect(node.textContent).toContain('Bạn không còn quyền'))
    expect(node.textContent).not.toContain(order.trackingNumber)
    expect(node.textContent).not.toContain(payload.recipientPhone)
    expect(node.querySelector('form')).toBeNull()
    await mount('/driver', 'driver2')
    await eventually(() => expect(node.textContent).toContain(order.trackingNumber))
  })
  it('reads real tracking snapshots across lifecycle and reassignment through API09', async () => {
    await server.query('DELETE FROM current_locations')
    const order = await create()
    const created = await getShipmentTracking(order.id)
    expect(created.currentDriverLocation).toBeNull()
    expect(created.etaUnavailableReason).toBe('NOT_PICKED_UP')

    session.actor = 'admin'; await assignShipment(order.id, userId(3))
    await server.query(`INSERT INTO current_locations ("driverId", lat, lng, "clientTimestamp", "receivedAt")
      VALUES ($1, 21.0285, 105.8048, clock_timestamp() - interval '5 seconds', clock_timestamp())`, [userId(3)])
    session.actor = 'customer'
    const assigned = await getShipmentTracking(order.id)
    expect(assigned.currentDriverLocation).toEqual({ lat: 21.0285, lng: 105.8048 })
    expect(assigned.eta).toBeNull()

    // Gán lại sang driver2 chưa có GPS -> không lộ vị trí của driver1.
    session.actor = 'admin'; await assignShipment(order.id, userId(4))
    session.actor = 'customer'
    const reassigned = await getShipmentTracking(order.id)
    expect(reassigned.driverId).toBe(userId(4))
    expect(reassigned.currentDriverLocation).toBeNull()

    await server.query(`INSERT INTO current_locations ("driverId", lat, lng, "clientTimestamp", "receivedAt")
      VALUES ($1, 21.031, 105.79, clock_timestamp() - interval '4 seconds', clock_timestamp())`, [userId(4)])
    session.actor = 'driver2'; await pickupShipment(order.id)
    session.actor = 'customer'
    const picked = await getShipmentTracking(order.id)
    expect(picked.status).toBe('PICKED_UP')
    expect(picked.isLocationStale).toBe(false)
    expect(picked.eta).not.toBeNull()
    expect(picked.etaUnavailableReason).toBeNull()

    session.actor = 'driver2'; await deliverShipment(order.id, '')
    session.actor = 'customer'
    const delivered = await getShipmentTracking(order.id)
    expect(delivered.currentDriverLocation).toBeNull()
    expect(delivered.etaUnavailableReason).toBe('NOT_PICKED_UP')
    await server.query('DELETE FROM current_locations')
  })
  it('renders notifications from Nest/SQL and isolates another Customer without read receipts', async () => {
    const order = await create()
    const own = await getNotifications()
    expect(own.data.some(item => item.shipmentId === order.id && item.kind === 'CREATED')).toBe(true)
    await mount('/customer/notifications')
    await eventually(() => expect(node.textContent).toContain(order.trackingNumber))
    expect(node.querySelector('a[href="/customer/shipments/' + order.id + '"]')).not.toBeNull()
    expect(node.querySelector('.unread')).toBeNull()
    await mount('/customer/notifications', 'other')
    await eventually(() => expect(node.textContent).toContain('Chưa có thông báo.'))
    expect(node.textContent).not.toContain(order.trackingNumber)
  })
  it('reads the customer directory through Admin UI and rejects a Customer session', async () => {
    await mount('/admin/accounts', 'admin')
    await eventually(() => expect(node.textContent).toContain('other@example.com'))
    expect(node.textContent).toContain('customer@example.com')
    expect(node.textContent).not.toContain('driver1@example.com')
    session.actor = 'customer'
    await expect(getCustomers()).rejects.toMatchObject({ status: 403 })
  })
  it('uses the database-derived late flag on Customer/Admin details and hides unknown lateness', async () => {
    const order = await create()
    session.actor = 'admin'; await assignShipment(order.id, userId(3))
    session.actor = 'driver1'; await pickupShipment(order.id)
    await server.query('UPDATE shipments SET "expectedDeliveryAt" = CURRENT_TIMESTAMP - interval \'5 minutes\' WHERE id=$1', [order.id])
    await mount('/customer/shipments/' + order.id)
    await eventually(() => expect(node.querySelector('.shipment-late-badge')?.textContent).toBe('Giao trễ'))
    await mount('/admin/shipments/' + order.id, 'admin')
    await eventually(() => expect(node.querySelector('.shipment-late-badge')?.textContent).toBe('Giao trễ'))
    await server.query('UPDATE shipments SET "expectedDeliveryAt" = NULL WHERE id=$1', [order.id])
    await mount('/customer/shipments/' + order.id)
    await eventually(() => expect(node.querySelector('.customer-tracking-number')).not.toBeNull())
    expect(node.querySelector('.shipment-late-badge')).toBeNull()
  })
})

describe('Driver directions → Nest → SQL (mock VIETMAP)', () => {
  it('uses the authoritative stop, protects ownership and keeps the route separate from GPS writes', async () => {
    const shipment = await create()
    session.actor = 'admin'; await assignShipment(shipment.id, userId(3))
    await server.query(`UPDATE shipment_routing_budget SET "nextAllowedAt"='1970-01-01T00:00:00Z', period='', requests=0`)
    session.actor = 'driver1'
    const origin = { lat: 21.02, lng: 105.80 }
    const route = await getShipmentDirections(shipment.id, origin)
    expect(route.points).toEqual([origin, payload.pickupLocation])
    expect(route.durationSeconds).toBe(300)
    session.actor = 'driver2'
    await expect(getShipmentDirections(shipment.id, origin)).rejects.toMatchObject({ status: 403 })
    session.actor = 'driver1'
    await pickupShipment(shipment.id)
    await server.query(`UPDATE shipment_routing_budget SET "nextAllowedAt"='1970-01-01T00:00:00Z'`)
    expect((await getShipmentDirections(shipment.id, origin)).points).toEqual([origin, payload.dropoffLocation])
    await deliverShipment(shipment.id, 'Giao tận tay')
    await expect(getShipmentDirections(shipment.id, origin)).rejects.toMatchObject({ status: 409 })
    expect((await server.query('SELECT * FROM current_locations')).rows).toHaveLength(0)
  })
})
