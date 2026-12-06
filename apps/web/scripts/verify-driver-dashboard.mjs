import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { assertGpsLocationRequest } from '../../../packages/types/src/gps.ts'
import { priceFixture } from '../src/features/customer/pricing-fixture.ts'
import { shipmentFixture } from '../src/features/customer/shipment-fixture.ts'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.DRIVER_REVIEW_PLAYWRIGHT || 'playwright')
const { createServer } = await import('vite')
const repo = fileURLToPath(new URL('../../../', import.meta.url))
const web = path.join(repo, 'apps/web')
const fixture = path.join(web, '.vitest/driver-dashboard-review')
const output = path.resolve(process.env.DRIVER_REVIEW_OUTPUT || path.join(repo, '.vitest/driver-dashboard-review'))
const filter = process.env.DRIVER_REVIEW_FILTER
const usePublicMap = process.env.DRIVER_REVIEW_PUBLIC_MAP === '1'
const origin = 'http://127.0.0.1:5179'
const errors = []
const externalRequests = []
const checks = []
const avatarPixel = Buffer.from('UklGRjIAAABXRUJQVlA4ICYAAABQAQCdASoBAAEAAUAmJQBOgCgAAP7w+ivih5rewdyeRzvSowAAAA==', 'base64')
let server
let browser

async function eventually(check) {
  const deadline = Date.now() + 5000
  for (;;) {
    try { return await check() }
    catch (error) {
      if (Date.now() >= deadline) throw error
      await new Promise(resolve => setTimeout(resolve, 50))
    }
  }
}

async function text(page) { return page.locator('body').innerText() }
async function contains(page, value) { await eventually(async () => assert.ok((await text(page)).includes(value), value)) }
async function gpsStatus(page, value) { await eventually(async () => assert.equal(await page.locator('#driver-gps-status').textContent(), value)) }
async function check(name, run) {
  if (filter && !name.includes(filter)) return
  await run()
  checks.push(name)
  console.log(`PASS ${name}`)
}

function driverTab(page, name) { return page.getByRole('navigation', { name: 'Cổng tài xế' }).getByRole('link', { name, exact: true }) }

async function clickAction(page, action) {
  if (action === 'Đăng xuất') await driverTab(page, 'Cài đặt').click()
  await page.getByRole(action === 'Rời trang thử' ? 'link' : 'button', { name: action, exact: true }).click()
}

const fixtureSource = `
import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Link, MemoryRouter, Route, Routes } from 'react-router'
import { AuthContext } from '../../src/features/auth/context'
import { setTokenReader } from '../../src/features/auth/session'
import { ProtectedRoute } from '../../src/features/auth/ProtectedRoute'
import { DriverLayout } from '../../src/layouts/DriverLayout'
import { DriverPlaceholderPage } from '../../src/features/driver/DriverPlaceholderPage'
import { DriverGpsPreview } from '../../src/features/driver/DriverGpsPreview'
import { DriverGpsSession } from '../../src/features/driver/DriverGpsSession'
import { DriverShipmentDetailPage } from '../../src/features/driver/DriverShipmentDetailPage'
import '../../src/index.css'
import '../../src/components/ui/ui.css'
import '../../src/features/auth/auth.css'
import '../../src/dark-dashboard.css'
setTokenReader(async () => 'local-review-token')
export function Review() {
  const params = new URLSearchParams(location.search)
  const [user, setUser] = useState(params.has('signedout') ? null : {
    id: 'driver-review-uid', email: 'driver@example.test',
    displayName: params.has('long') ? 'Driver'.repeat(30) : 'Tài xế thử',
    fullName: params.has('long') ? 'Driver'.repeat(30) : undefined,
    photoURL: params.has('photo') ? 'https://driver-avatar.example.test/' + params.get('photo') + '.png' : undefined,
    role: params.get('role') || 'DRIVER',
  })
  return <AuthContext.Provider value={{ user, token: user ? 'local-review-token' : null,
    loading: false, error: null, login: async () => {}, refresh: async () => {},
    logout: async () => setUser(null) }}>
    <MemoryRouter initialEntries={[params.has('detail') ? '/driver/shipments/${shipmentFixture.id}' : '/driver']}>
      <p className="ui-visually-hidden">Local review: Auth và API được giả lập.</p>
      <div className="app-experience"><Routes>
        <Route path="/login" element={<h1>Đăng nhập thử</h1>} />
        <Route path="/other" element={<h1>Đã rời trang Driver</h1>} />
        <Route path="/driver" element={<ProtectedRoute role="DRIVER">
          {params.has('automatic') ? <DriverGpsSession /> : <DriverLayout />}
        </ProtectedRoute>}>
          {params.has('automatic') ? <Route element={<DriverLayout />}>
            <Route index element={<DriverPlaceholderPage />} />
            <Route path="shipments/:id" element={<DriverShipmentDetailPage />} />
          </Route> : <>
            <Route index element={<><DriverPlaceholderPage />
              {user && <DriverGpsPreview key={user.id} accountId={user.id} token="local-review-token" />}
            </>} />
            <Route path="shipments/:id" element={<DriverShipmentDetailPage />} />
          </>}
        </Route>
      </Routes></div>
      <aside style={{ padding: '8px 8px 130px', display: 'flex', flexWrap: 'wrap', gap: 12 }}>
        <Link to="/other">Rời trang thử</Link>
        <button onClick={() => setUser({ id: 'second-driver', email: 'second@example.test',
          displayName: 'Tài xế thứ hai', role: 'DRIVER' })}>Đổi tài khoản thử</button>
      </aside>
    </MemoryRouter>
  </AuthContext.Provider>
}
createRoot(document.getElementById('root')).render(<StrictMode><Review /></StrictMode>)
`

async function reviewPage({ width = 390, height = 844, query = '', mode = 'accepted', shipmentMode = 'accepted', geolocation,
  permissions = [], hidePermissionsApi = false, clockStart = new Date(), timezoneId, reducedMotion = 'reduce',
  extraShipment = null, historyShipments = [], legacyHistorySummary = false } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: width < 768, reducedMotion, serviceWorkers: 'block',
    geolocation, permissions, timezoneId })
  if (hidePermissionsApi) {
    await context.addInitScript(() => Object.defineProperty(navigator, 'permissions', { value: undefined }))
  }
  const page = await context.newPage()
  const sent = []
  const aborted = []
  const shipmentRequests = []
  const shipmentAborted = []
  const availabilityUpdates = []
  let currentShipment = { ...shipmentFixture, driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX',
    status: shipmentMode === 'picked' || shipmentMode === 'deliver-pending' ? 'PICKED_UP' : 'ASSIGNED' }
  const extraAssignment = extraShipment
  let pendingOffer = null
  let failReads = false
  let avatar = null
  let availability = { mode: 'PAUSED', sharingLocation: false, available: false, expiresAt: null }
  page.on('pageerror', error => errors.push(error.message))
  page.on('requestfailed', request => {
    if (request.url() === `${origin}/v1/locations`) aborted.push(request.failure()?.errorText)
    if (/\/v1\/shipments\/.+\/(pickup|deliver)$/.test(request.url())) shipmentAborted.push(request.failure()?.errorText)
  })
  await context.route('**/*', async route => {
    const request = route.request()
    const url = new URL(request.url())
    if (url.hostname === 'driver-avatar.example.test') {
      if (url.pathname === '/missing.png') return route.fulfill({ status: 404 })
      const pixel = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAACklEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=', 'base64')
      return route.fulfill({ contentType: 'image/png', body: pixel })
    }
    if (url.origin === 'https://tiles.openfreemap.org') {
      if (usePublicMap) return route.continue()
      return route.fulfill({ json: { version: 8, sources: {},
        layers: [{ id: 'background', type: 'background', paint: { 'background-color': '#eaf1ed' } }] } })
    }
    if (url.origin !== origin) { externalRequests.push(url.origin); await route.abort(); return }
    if (url.pathname === '/v1/driver-trust/config') return route.fulfill({ json: { enabled: false } })
    if (/^\/v1\/shipments\/[^/]+\/pricing$/.test(url.pathname)) {
      assert.equal(request.method(), 'GET')
      return route.fulfill({ json: { price: priceFixture, confirmedAt: shipmentFixture.createdAt } })
    }
    if (url.pathname === '/v1/driver/dispatch-availability/offers' || url.pathname === '/v1/driver/dispatch-availability/offers/search') {
      const trackingNumber = url.searchParams.get('trackingNumber')
      const search = request.method() === 'POST' ? request.postDataJSON()?.search : null
      const matchesSearch = !search || (pendingOffer && [
        pendingOffer.trackingNumber, pendingOffer.pickupAddress, pendingOffer.dropoffAddress, shipmentFixture.recipientName,
      ].some(value => value?.toLowerCase().includes(search.toLowerCase())))
      const include = pendingOffer && url.searchParams.get('view') === 'pending' &&
        (!trackingNumber || trackingNumber === pendingOffer.trackingNumber) && matchesSearch
      return route.fulfill({ json: { data: include ? [pendingOffer] : [], nextCursor: null } })
    }
    if (url.pathname === '/v1/driver/dispatch-availability') {
      assert.equal(request.headers().authorization, 'Bearer local-review-token')
      if (request.method() === 'PATCH') {
        const payload = request.postDataJSON()
        availabilityUpdates.push(payload)
        const available = payload.mode !== 'PAUSED' && payload.sharingLocation
        availability = { ...payload, available, expiresAt: available ? new Date().toISOString() : null }
      }
      return route.fulfill({ json: availability })
    }
    if (url.pathname === '/v1/drivers/me') {
      assert.equal(request.headers().authorization, 'Bearer local-review-token')
      if (page.url().includes('photo=')) return route.fulfill({ status: 404, json: { code: 'RESOURCE_NOT_FOUND' } })
      return route.fulfill({
        json: {
          id: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX',
          fullName: 'Nguyễn Văn An',
          email: 'driver@example.test',
          phone: '0901234567',
          createdAt: '2026-12-01T08:00:00.000Z',
        },
      })
    }
    if (url.pathname === '/v1/drivers/me/avatar') {
      assert.equal(request.headers().authorization, 'Bearer local-review-token')
      if (request.method() === 'PUT') {
        assert.match(request.headers()['content-type'], /^multipart\/form-data; boundary=/)
        assert.match(request.postData(), /name="file"; filename="avatar.webp"/)
        avatar = avatarPixel
      }
      return avatar ? route.fulfill({ contentType: 'image/webp', body: avatar })
        : route.fulfill({ status: 404, json: { code: 'RESOURCE_NOT_FOUND' } })
    }
    if (url.pathname.startsWith('/v1/shipments')) {
      assert.equal(request.headers().authorization, 'Bearer local-review-token')
      shipmentRequests.push({ method: request.method(), path: url.pathname + url.search, body: request.postDataJSON() })
      const limit = Number(url.searchParams.get('limit') || 20)
      const statusFilter = url.searchParams.get('status')
      const view = url.searchParams.get('driverView')
      const allowed = view === 'active' ? ['ASSIGNED', 'PICKED_UP'] : view === 'history' ? ['DELIVERED', 'DELIVERY_FAILED'] : null
      const shipments = [...(extraAssignment ? [extraAssignment] : []), currentShipment, ...historyShipments]
        .filter(item => (!statusFilter || item.status === statusFilter) && (!allowed || allowed.includes(item.status)))
      let status = 200
      let body
      if (request.method() === 'POST' && url.pathname === '/v1/shipments/search') {
        const { search } = request.postDataJSON()
        const data = shipments.filter(item => [item.trackingNumber, item.pickupAddress, item.dropoffAddress, item.recipientName]
          .some(value => value.toLowerCase().includes(search.toLowerCase())))
        body = { data, pagination: { limit, hasMore: false, nextCursor: null } }
      } else if (request.method() === 'POST' && url.pathname.endsWith('/directions')) {
        const id = url.pathname.split('/').at(-2)
        const shipment = shipments.find(item => item.id === id)
        assert.ok(shipment && ['ASSIGNED', 'PICKED_UP'].includes(shipment.status))
        const start = request.postDataJSON()
        assert.deepEqual(Object.keys(start).sort(), ['lat', 'lng'])
        const destination = shipment.status === 'ASSIGNED' ? shipment.pickupLocation : shipment.dropoffLocation
        body = { distanceMeters: 4800, durationSeconds: 780, points: [start, destination] }
      } else if (request.method() === 'GET') {
        if (failReads || shipmentMode === 'read-error') { status = 503; body = { code: 'SERVICE_UNAVAILABLE' } }
        else if (url.pathname === '/v1/shipments/history-summary') {
          if (legacyHistorySummary) {
            status = 400
            body = { code: 'VALIDATION_ERROR', errors: [{ field: 'shipmentId', message: 'Mã đơn phải có dạng sh_ULID' }] }
          } else {
            body = { delivered: shipments.filter(item => item.status === 'DELIVERED').length,
              failed: shipments.filter(item => item.status === 'DELIVERY_FAILED').length }
          }
        }
        else if (url.pathname === '/v1/shipments') {
          body = { data: shipmentMode === 'empty' ? [] : shipments,
            pagination: { limit, hasMore: false, nextCursor: null } }
        }
        else {
          const shipment = extraAssignment && url.pathname.endsWith('/' + extraAssignment.id) ? extraAssignment : currentShipment
          body = { ...shipment, statusHistory: [] }
        }
      } else {
        assert.equal(request.method(), 'POST')
        assert.ok(/\/(pickup|deliver|fail)$/.test(url.pathname))
        if (shipmentMode === 'pending' || shipmentMode === 'deliver-pending') return
        if (shipmentMode === 'unsupported') { status = 404; body = { code: 'NOT_FOUND' } }
        else if (shipmentMode === 'invalid') body = { status: 'OK' }
        else if (url.pathname.endsWith('/pickup')) {
          assert.equal(request.postData(), null)
          currentShipment = { ...currentShipment, status: 'PICKED_UP' }
          body = currentShipment
          if (shipmentMode === 'conflict') { status = 409; body = { code: 'INVALID_STATE_TRANSITION' } }
        } else if (url.pathname.endsWith('/fail')) {
          const { reason } = request.postDataJSON()
          currentShipment = { ...currentShipment, status: 'DELIVERY_FAILED', failureReason: reason, failedByRole: 'DRIVER',
            failedByUserId: currentShipment.driverId }
          body = currentShipment
        } else {
          const payload = request.postDataJSON()
          assert.ok(Object.keys(payload).every(key => key === 'proofOfDeliveryNotes'))
          currentShipment = { ...currentShipment, status: 'DELIVERED', proofOfDeliveryNotes: payload.proofOfDeliveryNotes || null }
          body = currentShipment
        }
        if (shipmentMode === 'confirmed-read-error') failReads = true
      }
      await route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) })
      return
    }
    if (url.pathname !== '/v1/locations') { await route.continue(); return }
    assert.equal(request.method(), 'POST')
    assert.equal(request.headers().authorization, 'Bearer local-review-token')
    const payload = request.postDataJSON()
    assertGpsLocationRequest(payload)
    assert.deepEqual(Object.keys(payload).sort(), ['clientTimestamp', 'lat', 'lng', 'seq'])
    sent.push(payload)
    if (mode === 'pending') return
    if (mode === 'network' || mode === 'network-once' && sent.length === 1) { await route.abort('failed'); return }
    const body = mode === 'invalid' ? { status: 'OK' } : typeof mode === 'number'
      ? { code: 'REVIEW_REJECTED', detail: 'private server details' }
      : { status: 'ACCEPTED', eventId: 'gps-browser-review', receivedAt: new Date().toISOString() }
    await route.fulfill({ status: typeof mode === 'number' ? mode : 202, contentType: 'application/json', body: JSON.stringify(body) })
  })
  await page.clock.install({ time: clockStart })
  await page.clock.pauseAt(new Date(clockStart.getTime() + 1000))
  await page.goto(`${origin}/.vitest/driver-dashboard-review/index.html${query}`)
  await page.locator('h1').first().waitFor()
  return { page, sent, context, aborted, shipmentRequests, shipmentAborted, availabilityUpdates,
    setPendingOffer: value => { pendingOffer = value } }
}

async function start(page) { await page.getByRole('button', { name: 'Bắt đầu phát mẫu', exact: true }).click() }
async function stop(page) { await page.getByRole('button', { name: 'Dừng', exact: true }).click() }
async function noOverflow(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'horizontal page overflow')
}

try {
  await mkdir(fixture, { recursive: true })
  await mkdir(output, { recursive: true })
  await writeFile(path.join(fixture, 'fixture.tsx'), fixtureSource)
  await writeFile(path.join(fixture, 'index.html'), '<!doctype html><html lang="vi"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Driver dashboard local review</title></head><body><div id="root"></div><script type="module" src="./fixture.tsx"></script></body></html>')
  server = await createServer({ root: web, configFile: path.join(web, 'vite.config.ts'),
    clearScreen: false, logLevel: 'error', define: {
      'import.meta.env.VITE_API_URL': JSON.stringify(`${origin}/v1`),
    },
    server: { host: '127.0.0.1', port: 5179, strictPort: true } })
  await server.listen()
  browser = await chromium.launch({ channel: process.env.DRIVER_REVIEW_CHANNEL || 'msedge', headless: true })

  for (const { period, clock, shipmentMode, width } of [
    { period: 'tối', clock: '2026-12-04T21:00:00+07:00', shipmentMode: 'accepted', width: 320 },
    { period: 'sáng', clock: '2026-12-04T08:00:00+07:00', shipmentMode: 'picked', width: 390 },
    { period: 'trưa', clock: '2026-12-04T12:00:00+07:00', shipmentMode: 'empty', width: 375 },
    { period: 'chiều', clock: '2026-12-04T14:00:00+07:00', shipmentMode: 'empty', width: 1440 },
  ]) {
    await check(`Driver greeting at ${clock} and ${width}px`, async () => {
      const { page, context } = await reviewPage({ width, shipmentMode, clockStart: new Date(clock),
        timezoneId: 'Asia/Ho_Chi_Minh' })
      try {
        const heading = page.locator('.driver-overview .driver-greeting')
        assert.equal(await heading.textContent(), `Chào buổi ${period}, Tài xế thử`)
        assert.equal(await page.locator('.driver-overview h1').textContent(), 'Đơn đang xử lý')
        assert.equal(await heading.evaluate(element => getComputedStyle(element).backgroundColor), 'rgba(0, 0, 0, 0)')
        assert.equal(await page.getByText('driver@example.test', { exact: false }).count(), 0)
        await page.getByRole('region', { name: 'Đơn đang xử lý' }).waitFor()
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `greeting-${width}.png`) })
      } finally { await context.close() }
    })
  }

  for (const width of [320, 375, 390, 1440]) {
    await check(`five Driver sections and GPS placement at ${width}px`, async () => {
      const { page, context, sent } = await reviewPage({ width, query: width < 390 ? '?long=1&automatic=1' : '?automatic=1' })
      try {
        await page.getByRole('region', { name: 'Đơn đang xử lý' }).getByRole('link', { name: /^Xem đơn lấy hàng/ }).waitFor()
        const nav = page.getByRole('navigation', { name: 'Cổng tài xế' })
        const links = nav.getByRole('link')
        assert.deepEqual(await links.allTextContents(), ['Lịch sử', 'Đơn mới', 'Trang chủ', 'Bản đồ', 'Cài đặt'])
        assert.equal(await driverTab(page, 'Trang chủ').getAttribute('aria-current'), 'page')
        await noOverflow(page)
        const gps = page.getByRole('button', { name: 'Chia sẻ GPS', exact: true })
        const gpsBox = await gps.boundingBox()
        const navBox = await nav.boundingBox()
        const mainBox = await page.getByRole('main').boundingBox()
        const [historyBox, assignedBox] = await Promise.all([links.nth(0).boundingBox(), links.nth(1).boundingBox()])
        assert.ok(gpsBox.width >= 44 && gpsBox.height >= 44)
        assert.equal(await page.getByRole('img', { name: 'ParcelFlow' }).isVisible(), true)
        if (width >= 768) {
          assert.ok(historyBox.y + historyBox.height <= assignedBox.y)
          assert.ok(gpsBox.x < 32)
          assert.ok(navBox.x + navBox.width <= mainBox.x)
          assert.ok(navBox.y + navBox.height < gpsBox.y)
        } else {
          assert.ok(historyBox.x + historyBox.width <= assignedBox.x)
          assert.equal(historyBox.y, assignedBox.y)
          assert.ok(historyBox.width >= 44 && historyBox.height >= 44)
          const iconTops = await nav.locator('a > svg').evaluateAll(icons => icons.map(icon => icon.getBoundingClientRect().top))
          assert.deepEqual(iconTops, Array(5).fill(iconTops[0]))
          const topbarBox = await page.locator('.driver-topbar').boundingBox()
          const wordmarkBox = await page.locator('.driver-wordmark').boundingBox()
          assert.ok(topbarBox.y <= 1)
          assert.ok(wordmarkBox.x + wordmarkBox.width <= gpsBox.x)
          assert.ok(gpsBox.y >= topbarBox.y && gpsBox.y + gpsBox.height <= topbarBox.y + topbarBox.height)
          assert.ok(mainBox.y >= topbarBox.y + topbarBox.height - 1)
          assert.ok(navBox.y + navBox.height >= 841)
        }
        await page.emulateMedia({ colorScheme: 'dark' })
        assert.equal(await page.locator('.driver-shell').evaluate(el => getComputedStyle(el).colorScheme), 'light')
        await page.clock.runFor(16000)
        assert.equal(sent.length, 0)
        assert.equal(await gps.getAttribute('aria-pressed'), 'false')
        assert.equal(await gps.isDisabled(), false)
        await page.screenshot({ path: path.join(output, `navigation-${width}.png`) })

        const homeStats = await page.getByRole('group', { name: 'Thống kê đơn đang xử lý' }).boundingBox()
        const homeSearch = await page.getByRole('searchbox').boundingBox()
        await driverTab(page, 'Đơn mới').click()
        const pendingStats = await page.getByRole('region', { name: 'Thống kê đơn chờ phản hồi' }).boundingBox()
        const pendingSearch = await page.getByRole('searchbox').boundingBox()
        assert.ok(homeStats && homeSearch && pendingStats && pendingSearch)
        const homeGap = homeSearch.y - (homeStats.y + homeStats.height)
        const pendingGap = pendingSearch.y - (pendingStats.y + pendingStats.height)
        assert.equal(pendingGap, homeGap, 'Khoảng cách từ thống kê đến ô tìm kiếm ở Đơn mới')
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `pending-search-${width}.png`) })

        await driverTab(page, 'Lịch sử').click()
        const historyOrders = page.getByRole('region', { name: 'Lịch sử', exact: true })
        await historyOrders.getByRole('heading', { name: 'Đơn đã kết thúc', level: 2 }).waitFor()
        assert.deepEqual(await historyOrders.getByRole('heading', { level: 2 }).allTextContents(), ['Đơn đã kết thúc', 'Lượt gán đã kết thúc'])
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `history-headings-${width}.png`) })

        await driverTab(page, 'Cài đặt').click()
        const choices = page.locator('.driver-profile-page').getByRole('group', { name: 'Chế độ nhận đơn' })
        await choices.getByRole('button', { name: 'Tạm dừng', pressed: true }).waitFor()
        const bounds = await choices.getByRole('button').evaluateAll(buttons =>
          buttons.map(button => ({ top: Math.round(button.getBoundingClientRect().top), height: button.getBoundingClientRect().height })))
        assert.equal(new Set(bounds.map(button => button.top)).size, 1)
        assert.ok(bounds.every(button => button.height >= 44))
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `profile-dispatch-${width}.png`) })
      } finally { await context.close() }
    })
  }
  for (const width of [320, 375, 390, 1440]) {
    await check(`Driver map selects stops and draws a route at ${width}px`, async () => {
      const extraShipment = { ...shipmentFixture, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW',
        trackingNumber: 'PF20261205ABC235', driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'ASSIGNED',
        pickupAddress: '144 Xuân Thủy, Cầu Giấy, Hà Nội', pickupLocation: { lat: 21.0366, lng: 105.7826 } }
      const { page, context, sent, shipmentRequests } = await reviewPage({ width, query: '?automatic=1',
        shipmentMode: 'picked', extraShipment, geolocation: { latitude: 21.0305, longitude: 105.8151, accuracy: 10 },
        permissions: ['geolocation'] })
      try {
        await driverTab(page, 'Bản đồ').click()
        await page.clock.resume()
        const map = page.getByRole('region', { name: 'Bản đồ', exact: true })
        const stops = page.getByRole('region', { name: /^Điểm dừng/ })
        const selected = page.locator('#driver-map-stop-title')
        const routeRequests = () => shipmentRequests.filter(request => request.path.endsWith('/directions'))
        await stops.waitFor()
        assert.equal(await stops.getByRole('button').count(), 2)
        assert.equal(await driverTab(page, 'Bản đồ').getAttribute('aria-current'), 'page')
        assert.equal(await selected.textContent(), shipmentFixture.dropoffAddress)
        assert.equal(await map.locator('.tracking-pin-shell').count(), 2)
        assert.deepEqual(routeRequests(), [])
        if (usePublicMap) await page.locator('.driver-map-canvas .interactive-map-status').waitFor({ state: 'hidden' })
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `map-stops-${width}.png`) })

        await map.locator(`[title="Điểm lấy · ${extraShipment.trackingNumber}"]`).click()
        assert.equal(await selected.textContent(), '144 Xuân Thủy')
        assert.equal(await stops.getByRole('button', { name: /PF20261205ABC235/ }).getAttribute('aria-pressed'), 'true')
        await eventually(() => assert.ok(sent.length > 0))
        await page.getByRole('button', { name: 'Chỉ đường', exact: true }).click()
        await page.getByText('4,8 km · khoảng 13 phút bằng xe máy').waitFor()
        await map.locator('.leaflet-overlay-pane path[stroke="#ea580c"]').waitFor()
        assert.deepEqual(routeRequests(), [{ method: 'POST', path: `/v1/shipments/${extraShipment.id}/directions`,
          body: { lat: 21.0305, lng: 105.8151 } }])
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.screenshot({ path: path.join(output, `map-route-${width}.png`) })
        await page.getByRole('link', { name: 'Xem chi tiết' }).click()
        await page.getByRole('link', { name: 'Về bản đồ' }).click()
        await stops.waitFor()
        assert.equal(await selected.textContent(), '144 Xuân Thủy')
        await noOverflow(page)
      } catch (error) {
        await page.screenshot({ path: path.join(output, `map-failure-${width}.png`) })
        throw error
      } finally { await context.close() }
    })
  }
  await check('Driver swipes between tabs on mobile and chooses three dispatch modes', async () => {
    const { page, context, availabilityUpdates } = await reviewPage({ query: '?automatic=1',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 12 }, permissions: ['geolocation'] })
    try {
      const touch = await context.newCDPSession(page)
      async function swipe(x, y, endX, endY) {
        await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
        for (const step of [0.25, 0.5, 0.75, 1]) {
          await touch.send('Input.dispatchTouchEvent', { type: 'touchMove',
            touchPoints: [{ x: Math.round(x + (endX - x) * step), y: Math.round(y + (endY - y) * step) }] })
        }
        await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
      }
      async function swipeFromHeading(name, direction) {
        const heading = page.getByRole('heading', { name, exact: true })
        await heading.waitFor()
        const { x, y, width, height } = await heading.boundingBox()
        const startX = Math.round(x + width / 2)
        const startY = Math.round(y + height / 2)
        await swipe(startX, startY, startX + direction * 120, startY)
      }
      await page.waitForLoadState('networkidle')
      await swipeFromHeading('Đơn đang xử lý', -1)
      await page.waitForLoadState('networkidle')
      await page.clock.runFor(500)
      await swipeFromHeading('Bản đồ', -1)
      await swipeFromHeading('Cài đặt', 1)
      await swipeFromHeading('Bản đồ', 1)
      await swipeFromHeading('Đơn đang xử lý', 1)
      await page.getByRole('heading', { name: 'Đơn mới', exact: true }).waitFor()
      const newOrders = page.getByRole('region', { name: 'Đơn mới', exact: true })
      await newOrders.waitFor()
      assert.equal(await newOrders.getByRole('heading', { name: 'Đề nghị phân công' }).count(), 0)
      const pendingStats = page.getByRole('region', { name: 'Thống kê đơn chờ phản hồi' })
      assert.equal(await pendingStats.locator('.driver-stat-value').textContent(), '0')
      assert.equal(await pendingStats.locator('.driver-pending-card').getAttribute('data-state'), 'empty')
      const modes = page.getByRole('group', { name: 'Chế độ nhận đơn' })
      assert.equal(await modes.count(), 0)
      await driverTab(page, 'Cài đặt').click()
      await modes.waitFor()
      assert.equal(await modes.getByRole('button').count(), 3)
      const confirm = modes.getByRole('button', { name: 'Xác nhận' })
      assert.match(await confirm.textContent(), /30 giây/)
      await confirm.click()
      await eventually(() => assert.deepEqual(availabilityUpdates.at(-1), { mode: 'CONFIRM', sharingLocation: false }))
      await contains(page, 'Bật GPS để nhận đơn qua điều phối tự động.')
      const gps = page.getByRole('button', { name: 'Chia sẻ GPS' })
      await gps.click()
      await eventually(() => assert.deepEqual(availabilityUpdates.at(-1), { mode: 'CONFIRM', sharingLocation: true }))
      await modes.getByRole('button', { name: 'Tự động' }).click()
      await eventually(() => assert.deepEqual(availabilityUpdates.at(-1), { mode: 'AUTO', sharingLocation: true }))
      await driverTab(page, 'Đơn mới').click()
      await swipeFromHeading('Đơn mới', 1)
      await page.getByRole('heading', { name: 'Lịch sử' }).waitFor()
      assert.equal(await driverTab(page, 'Lịch sử').getAttribute('aria-current'), 'page')
      assert.equal(await modes.count(), 0)
      const beforeRenewal = availabilityUpdates.length
      await page.clock.runFor(16000)
      await eventually(() => assert.ok(availabilityUpdates.length > beforeRenewal))
      assert.deepEqual(availabilityUpdates.at(-1), { mode: 'AUTO', sharingLocation: true })
      await swipeFromHeading('Lịch sử', -1)
      await page.getByRole('heading', { name: 'Đơn mới', exact: true }).waitFor()
      await driverTab(page, 'Cài đặt').click()
      await modes.getByRole('button', { name: 'Tự động', pressed: true }).waitFor()
      await modes.getByRole('button', { name: 'Tạm dừng' }).click()
      await eventually(() => assert.deepEqual(availabilityUpdates.at(-1), { mode: 'PAUSED', sharingLocation: true }))
      assert.equal(await gps.getAttribute('aria-pressed'), 'true')
      await gps.click()
      await eventually(() => assert.deepEqual(availabilityUpdates.at(-1), { mode: 'PAUSED', sharingLocation: false }))
      await driverTab(page, 'Trang chủ').click()
      await page.getByRole('heading', { name: 'Đơn đang xử lý', exact: true }).waitFor()
      // Native scroll momentum can move the next swipe's target after its coordinates are read.
      await swipe(190, 250, 195, 120)
      assert.equal(await driverTab(page, 'Trang chủ').getAttribute('aria-current'), 'page')
      await noOverflow(page)
    } finally { await context.close() }
  })
  await check('driver avatar follows the account and falls back when the photo is unavailable', async () => {
    const { page, context } = await reviewPage({ query: '?photo=valid' })
    try {
      await driverTab(page, 'Cài đặt').click()
      const profile = page.locator('#driver-profile')
      const photo = profile.locator('.driver-profile-photo')
      await eventually(async () => assert.equal(await photo.locator('img').evaluate(img => img.naturalWidth), 1))
      assert.equal(await profile.getByText('driver@example.test').isVisible(), true)
      await page.getByRole('button', { name: 'Đổi tài khoản thử' }).click()
      assert.equal(await photo.innerText(), 'SE')
      assert.equal(await profile.getByText('second@example.test').isVisible(), true)
      await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
      await contains(page, 'Đăng nhập thử')
      await page.goto(`${origin}/.vitest/driver-dashboard-review/index.html?photo=missing`)
      await driverTab(page, 'Cài đặt').click()
      await eventually(async () => assert.equal(await photo.innerText(), 'DR'))
    } finally { await context.close() }
  })
  await check('Profile replaces the Driver avatar and displays the stored photo after reload at 320px', async () => {
    const { page, context } = await reviewPage({ width: 320, height: 640 })
    try {
      await driverTab(page, 'Cài đặt').press('Enter')
      const profile = page.locator('#driver-profile')
      const change = profile.getByRole('button', { name: 'Đổi ảnh đại diện' })
      const choose = async (file) => {
        const [picker] = await Promise.all([page.waitForEvent('filechooser'), change.click()])
        await picker.setFiles(file)
      }
      await choose({ name: 'avatar.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') })
      assert.equal(await profile.getByRole('alert').textContent(), 'Chọn ảnh JPG, PNG hoặc WebP.')
      await choose({ name: 'avatar.webp', mimeType: 'image/webp', buffer: avatarPixel })
      await profile.getByText('Đã cập nhật ảnh đại diện.').waitFor()
      const displayed = () => eventually(async () => assert.equal(await profile.locator('img').evaluate(img => img.naturalWidth), 1))
      await displayed()
      await noOverflow(page)
      await page.screenshot({ path: path.join(output, 'driver-profile-320.png') })
      await page.reload()
      await driverTab(page, 'Cài đặt').click()
      await displayed()
    } finally { await context.close() }
  })

  await check('Profile displays driver name and formatted phone number', async () => {
    const { page, context } = await reviewPage({ width: 1440, height: 900 })
    try {
      await driverTab(page, 'Cài đặt').click()
      const profile = page.locator('#driver-profile')
      await eventually(async () => assert.equal(await profile.locator('.driver-profile-name-row h2').textContent(), 'Nguyễn Văn An'))
      assert.equal(await profile.locator('.driver-profile-photo').innerText(), 'NV')
      assert.ok((await profile.locator('.driver-profile-info-list').innerText()).includes('0901 234 567'))
      assert.equal(await profile.getByText('driver@example.test').isVisible(), true)
      await noOverflow(page)
    } finally { await context.close() }
  })

  for (const width of [320, 1440]) {
    await check(`Profile security dialogs fit the viewport and restore focus at ${width}px`, async () => {
      const { page, context } = await reviewPage({ width, height: width === 320 ? 640 : 900 })
      try {
        await driverTab(page, 'Cài đặt').click()
        const security = page.getByRole('region', { name: 'Bảo mật tài khoản' })
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `driver-profile-security-${width}.png`) })
        for (const label of ['Đổi email', 'Đổi mật khẩu']) {
          const trigger = security.getByRole('button', { name: label, exact: true })
          await trigger.press('Enter')
          const dialog = page.getByRole('dialog', { name: label })
          const password = dialog.getByLabel('Mật khẩu hiện tại', { exact: true })
          assert.equal(await password.evaluate(element => element === document.activeElement), true)
          const bounds = await dialog.boundingBox()
          assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width)
          assert.ok(await dialog.evaluate(element => element.scrollWidth <= element.clientWidth))
          const suffix = label === 'Đổi email' ? 'email' : 'password'
          await page.screenshot({ path: path.join(output, `driver-profile-${suffix}-${width}.png`) })
          await page.keyboard.press('Escape')
          await dialog.waitFor({ state: 'hidden' })
          assert.equal(await trigger.evaluate(element => element === document.activeElement), true)
        }
      } finally { await context.close() }
    })
  }

  await check('keyboard skip link reaches main content', async () => {
    const { page, context } = await reviewPage()
    try {
      await page.keyboard.press('Tab')
      assert.equal(await page.locator(':focus').textContent(), 'Đến nội dung chính')
      await page.keyboard.press('Enter')
      assert.equal(await page.locator(':focus').getAttribute('id'), 'driver-main')
    } finally { await context.close() }
  })
  await check('returning to the Driver app announces a pending offer at 320px', async () => {
    const { page, context, setPendingOffer } = await reviewPage({ width: 320, query: '?automatic=1' })
    try {
      const newOffer = { offerId: 'c4de9ba8-7112-403c-aaa7-3e573d9b6740', shipmentId: shipmentFixture.id,
        trackingNumber: shipmentFixture.trackingNumber, pickupAddress: shipmentFixture.pickupAddress, dropoffAddress: shipmentFixture.dropoffAddress,
        status: 'PENDING', resolvedAt: null, serverNow: new Date().toISOString(), expiresAt: new Date(Date.now() + 30_000).toISOString() }
      const notice = page.getByRole('list', { name: 'Đơn mới được phân công' })
      const assignedTab = driverTab(page, 'Đơn mới')
      const badge = assignedTab.locator('.driver-navigation-badge')
      await page.waitForLoadState('networkidle')
      assert.equal(await notice.count(), 0)
      assert.equal(await badge.count(), 0)
      setPendingOffer(newOffer)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await contains(page, 'Bạn có 1 đơn mới được phân công.')
      assert.equal(await badge.textContent(), '1')
      assert.equal(await badge.evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(168, 34, 53)')
      const link = notice.getByRole('link', { name: newOffer.trackingNumber })
      assert.equal(await link.getAttribute('href'), '/driver?view=pending&trackingNumber=' + newOffer.trackingNumber)
      await noOverflow(page)
      await page.screenshot({ path: path.join(output, 'new-driver-assignment-320.png'), fullPage: true })
      await link.click()
      await page.getByRole('heading', { name: newOffer.trackingNumber }).waitFor()
      const pendingStats = page.getByRole('region', { name: 'Thống kê đơn chờ phản hồi' })
      assert.equal(await pendingStats.locator('.driver-stat-value').textContent(), '1')
      assert.doesNotMatch(await pendingStats.innerText(), /\b1 đơn\b/)
      assert.equal(await pendingStats.locator('.driver-pending-card').getAttribute('data-state'), 'pending')
      await contains(page, 'Cần xác nhận')
      const card = page.locator('.driver-shipment-list > li')
      assert.equal(await card.locator('.driver-home-card-head .status-badge').textContent(), 'Chờ phản hồi')
      assert.equal(await card.locator('.driver-card-address').first().textContent(), newOffer.pickupAddress)
      await card.locator('.driver-home-card-side').getByRole('button', { name: 'Chấp nhận' }).waitFor()
      await card.getByRole('region', { name: 'Cước đã xác nhận' }).waitFor()
      await noOverflow(page)
      await page.screenshot({ path: path.join(output, 'pending-stats-320.png'), fullPage: true })
      assert.equal(await assignedTab.getAttribute('aria-current'), 'page')
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await page.waitForLoadState('networkidle')
      assert.equal(await notice.count(), 0)
      assert.equal(await badge.textContent(), '1')
      setPendingOffer(null)
      await page.clock.runFor(3000)
      await badge.waitFor({ state: 'hidden' })
      assert.equal(await pendingStats.locator('.driver-stat-value').textContent(), '0')
      assert.equal(await pendingStats.locator('.driver-pending-card').getAttribute('data-state'), 'empty')
    } finally { await context.close() }
  })
  await check('eight-second cadence, acceptance, Stop and restart sequence', async () => {
    const { page, context, sent } = await reviewPage()
    try {
      await start(page)
      await page.clock.runFor(7999)
      assert.equal(sent.length, 0)
      await page.clock.runFor(1)
      await contains(page, 'Số mẫu được API chấp nhận: 1')
      assert.equal(sent[0].seq, 1)
      await contains(page, 'gps-browser-review')
      await stop(page)
      await page.clock.runFor(16000)
      assert.equal(sent.length, 1)
      await start(page)
      await page.clock.runFor(8000)
      await contains(page, 'Số mẫu được API chấp nhận: 2')
      assert.equal(sent[1].seq, 2)
      assert.notDeepEqual([sent[0].lat, sent[0].lng], [sent[1].lat, sent[1].lng])
      await stop(page)
      await noOverflow(page)
      await page.screenshot({ path: path.join(output, 'accepted-stopped.png'), fullPage: true })
    } finally { await context.close() }
  })
  await check('native browser geolocation, measured timestamp and changing coordinates', async () => {
    const { page, context, sent } = await reviewPage({ geolocation: { latitude: 10.762622, longitude: 106.660172 },
      permissions: ['geolocation'] })
    try {
      await page.evaluate(() => {
        const getPosition = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation)
        navigator.geolocation.getCurrentPosition = (success, error, options) => getPosition(position => {
          window.driverReviewMeasuredAt = position.timestamp
          success(position)
        }, error, options)
      })
      await page.getByLabel('Chọn nguồn vị trí').selectOption('browser')
      await page.clock.runFor(16000)
      assert.equal(sent.length, 0)
      await page.clock.setSystemTime(new Date())
      await start(page)
      assert.equal(await page.getByLabel('Chọn nguồn vị trí').isDisabled(), true)
      await page.clock.runFor(8000)
      await contains(page, 'Số mẫu được API chấp nhận: 1')
      assert.deepEqual([sent[0].lat, sent[0].lng], [10.762622, 106.660172])
      const measuredAt = await page.evaluate(() => window.driverReviewMeasuredAt)
      assert.equal(sent[0].clientTimestamp, new Date(measuredAt).toISOString())
      await context.setGeolocation({ latitude: 10.763, longitude: 106.661 })
      await page.clock.setSystemTime(new Date())
      await page.clock.runFor(8000)
      await contains(page, 'Số mẫu được API chấp nhận: 2')
      assert.deepEqual([sent[1].lat, sent[1].lng], [10.763, 106.661])
      await stop(page)
      await noOverflow(page)
      await page.screenshot({ path: path.join(output, 'browser-position.png'), fullPage: true })
    } finally { await context.close() }
  })
  await check('native browser denies geolocation and requires an explicit simulator choice', async () => {
    const { page, context, sent } = await reviewPage()
    try {
      await context.grantPermissions([], { origin })
      assert.equal(await page.evaluate(async () => (await navigator.permissions.query({ name: 'geolocation' })).state), 'denied')
      await page.getByLabel('Chọn nguồn vị trí').selectOption('browser')
      await start(page)
      await page.clock.runFor(8000)
      await contains(page, 'Chưa được cấp quyền')
      await contains(page, 'Đã dừng')
      assert.equal(sent.length, 0)
      assert.equal(await page.getByLabel('Chọn nguồn vị trí').inputValue(), 'browser')
      await page.screenshot({ path: path.join(output, 'browser-permission-denied.png'), fullPage: true })
      await page.getByLabel('Chọn nguồn vị trí').selectOption('simulator')
      await start(page)
      await page.clock.runFor(8000)
      await contains(page, 'Số mẫu được API chấp nhận: 1')
    } finally { await context.close() }
  })
  await check('browser acquisition deadline ignores a late callback after restart', async () => {
    const { page, context, sent } = await reviewPage()
    try {
      await page.evaluate(() => {
        navigator.geolocation.getCurrentPosition = success => { window.driverReviewPosition = success }
      })
      await page.getByLabel('Chọn nguồn vị trí').selectOption('browser')
      await start(page)
      await page.clock.runFor(8000)
      await contains(page, 'Đang lấy vị trí')
      await page.clock.runFor(7000)
      await contains(page, 'Chưa lấy được vị trí trong 7 giây')
      await start(page)
      await page.evaluate(() => window.driverReviewPosition({ coords: { latitude: 10, longitude: 106 }, timestamp: Date.now() }))
      assert.equal(sent.length, 0)
      await stop(page)
    } finally { await context.close() }
  })
  for (const action of ['Dừng', 'Rời trang thử', 'Đăng xuất', 'Đổi tài khoản thử']) {
    await check(`pending geolocation cleanup: ${action}`, async () => {
      const { page, context, sent } = await reviewPage()
      try {
        await page.evaluate(() => {
          navigator.geolocation.getCurrentPosition = success => { window.driverReviewPosition = success }
        })
        await page.getByLabel('Chọn nguồn vị trí').selectOption('browser')
        await start(page)
        await page.clock.runFor(8000)
        await contains(page, 'Đang lấy vị trí')
        await clickAction(page, action)
        await page.evaluate(() => window.driverReviewPosition({ coords: { latitude: 10, longitude: 106 }, timestamp: Date.now() }))
        await page.clock.runFor(16000)
        assert.equal(sent.length, 0)
        assert.ok(!(await text(page)).includes('Đang lấy vị trí'))
      } finally { await context.close() }
    })
  }
  for (const [mode, message] of [[401, 'đăng nhập lại'], [403, 'không có quyền'], [404, 'chưa sẵn sàng'],
    [409, 'kiểm tra dịch vụ'], [503, 'kiểm tra dịch vụ'], ['invalid', 'chưa đúng định dạng'], ['network', 'Không kết nối được']]) {
    await check(`rejection ${mode} is visible and not counted`, async () => {
      const { page, context } = await reviewPage({ mode })
      try {
        await start(page)
        await page.clock.runFor(8000)
        await contains(page, message)
        await contains(page, 'Số mẫu được API chấp nhận: 0')
        assert.ok(!(await text(page)).includes('private server details'))
        await stop(page)
      } finally { await context.close() }
    })
  }
  await check('seven-second timeout retains the sample but Stop pauses retry', async () => {
    const { page, context, sent, aborted } = await reviewPage({ mode: 'pending' })
    try {
      await start(page)
      await page.clock.runFor(8000)
      await eventually(() => assert.equal(sent.length, 1))
      await stop(page)
      await page.clock.runFor(7000)
      await contains(page, 'giữ để gửi lại')
      await eventually(() => assert.deepEqual(aborted, ['net::ERR_ABORTED']))
      await page.clock.runFor(16000)
      assert.equal(sent.length, 1)
    } finally { await context.close() }
  })
  await check('network retry preserves the exact measured sample', async () => {
    const { page, context, sent } = await reviewPage({ mode: 'network-once' })
    try {
      await start(page)
      await page.clock.runFor(8000)
      await contains(page, 'Không kết nối được')
      await contains(page, 'Số mẫu chờ gửi: 1')
      await page.clock.runFor(1000)
      await contains(page, 'Số mẫu được API chấp nhận: 1')
      assert.equal(sent.length, 2)
      assert.deepEqual(sent[0], sent[1])
      await stop(page)
    } finally { await context.close() }
  })
  for (const scenario of ['accuracy', 'stale', 'invalid']) {
    await check(`browser acquisition skips ${scenario} and recovers`, async () => {
      const { page, context, sent } = await reviewPage()
      try {
        await page.evaluate(scenario => {
          window.driverReviewBadSample = true
          navigator.geolocation.getCurrentPosition = success => success({
            coords: { latitude: scenario === 'invalid' && window.driverReviewBadSample ? 91 : 21,
              longitude: 105, accuracy: scenario === 'accuracy' && window.driverReviewBadSample ? 500 : 10 },
            timestamp: Date.now() - (scenario === 'stale' && window.driverReviewBadSample ? 30001 : 0),
          })
        }, scenario)
        await page.getByLabel('Chọn nguồn vị trí').selectOption('browser')
        await start(page)
        await page.clock.runFor(8000)
        await contains(page, 'Đã bỏ qua')
        assert.equal(sent.length, 0)
        await contains(page, 'Đang phát mẫu')
        await page.evaluate(() => { window.driverReviewBadSample = false })
        await page.clock.runFor(8000)
        await contains(page, 'Số mẫu được API chấp nhận: 1')
        assert.equal(sent[0].seq, 1)
        await stop(page)
      } finally { await context.close() }
    })
  }
  await check('offline buffer survives Stop and replays unchanged only after Start', async () => {
    const { page, context, sent } = await reviewPage()
    try {
      await context.setOffline(true)
      await start(page)
      await page.clock.runFor(16000)
      await contains(page, 'Số mẫu chờ gửi: 2')
      await contains(page, 'Đang mất mạng')
      assert.equal(sent.length, 0)
      const lastSample = JSON.parse(await page.locator('pre code').textContent())
      await stop(page)
      await context.setOffline(false)
      await page.clock.runFor(1000)
      assert.equal(sent.length, 0)
      await page.screenshot({ path: path.join(output, 'buffer-paused.png'), fullPage: true })
      await start(page)
      await contains(page, 'Số mẫu được API chấp nhận: 2')
      await contains(page, 'Số mẫu chờ gửi: 0')
      assert.deepEqual(sent[1], lastSample)
      assert.deepEqual(sent.map(event => event.seq), [1, 2])
      await stop(page)
      await noOverflow(page)
    } finally { await context.close() }
  })
  for (const action of ['Rời trang thử', 'Đăng xuất', 'Đổi tài khoản thử']) {
    await check(`offline buffer cleanup: ${action}`, async () => {
      const { page, context, sent } = await reviewPage()
      try {
        await context.setOffline(true)
        await start(page)
        await page.clock.runFor(16000)
        await contains(page, 'Số mẫu chờ gửi: 2')
        await clickAction(page, action)
        await contains(page, action === 'Đăng xuất' ? 'Đăng nhập thử' : action === 'Rời trang thử' ? 'Đã rời trang Driver' : ', Tài xế thứ hai')
        await context.setOffline(false)
        await page.clock.runFor(16000)
        assert.equal(sent.length, 0)
        if (action === 'Đổi tài khoản thử') {
          await contains(page, 'Số mẫu chờ gửi: 0')
          await start(page)
          await page.clock.runFor(8000)
          await contains(page, 'Số mẫu được API chấp nhận: 1')
          assert.equal(sent.length, 1)
          assert.equal(sent[0].seq, 1)
          await stop(page)
        }
      } finally { await context.close() }
    })
  }
  for (const action of ['Rời trang thử', 'Đăng xuất', 'Đổi tài khoản thử']) {
    await check(`pending request cleanup: ${action}`, async () => {
      const { page, context, sent, aborted } = await reviewPage({ mode: 'pending' })
      try {
        await start(page)
        await page.clock.runFor(8000)
        await eventually(() => assert.equal(sent.length, 1))
        await clickAction(page, action)
        await contains(page, action === 'Đăng xuất' ? 'Đăng nhập thử' : action === 'Rời trang thử' ? 'Đã rời trang Driver' : ', Tài xế thứ hai')
        await eventually(() => assert.deepEqual(aborted, ['net::ERR_ABORTED']))
        await page.clock.runFor(24000)
        assert.equal(sent.length, 1)
        if (action === 'Đổi tài khoản thử') await contains(page, 'Số mẫu được API chấp nhận: 0')
      } finally { await context.close() }
    })
  }
  for (const query of ['?role=CUSTOMER', '?role=ADMIN', '?signedout=1']) {
    await check(`route access ${query}`, async () => {
      const { page, context, sent } = await reviewPage({ query })
      try {
        await contains(page, query.includes('signedout') ? 'Đăng nhập thử' : 'Không có quyền truy cập')
        assert.equal(await page.getByRole('button', { name: 'Bắt đầu phát mẫu', exact: true }).count(), 0)
        await page.clock.runFor(16000)
        assert.equal(sent.length, 0)
      } finally { await context.close() }
    })
  }
  for (const width of [320, 390, 1440, 1860]) {
    await check(`shared active and history card layout and shipment detail ${width}px`, async () => {
      const completed = { ...shipmentFixture, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261018ABC235',
        driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'DELIVERED', pickupAddress: '', recipientName: '',
        dropoffAddress: 'Địa chỉ giao cần đọc đầy đủ trong chi tiết đơn. '.repeat(15).trim() }
      const overdue = { ...completed, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAY', trackingNumber: 'PF20261018ABC236',
        pickupAddress: completed.dropoffAddress, dropoffAddress: '1 Cầu Giấy', recipientName: 'Nguyễn Thị Minh Anh '.repeat(16).trim(),
        expectedDeliveryAt: '2026-12-01T09:00:00.000Z', isLate: true }
      const short = { ...completed, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAZ', trackingNumber: 'PF20261018ABC237',
        pickupAddress: '1 Cầu Giấy', dropoffAddress: '144 Xuân Thủy', recipientName: 'Anh' }
      const failed = { ...short, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FB0', trackingNumber: 'PF20261018ABC238',
        status: 'DELIVERY_FAILED', failureReason: 'Không liên hệ được', failedByRole: 'DRIVER', failedByUserId: completed.driverId }
      const legacyHistorySummary = width === 320
      const { page, context, shipmentRequests } = await reviewPage({ width, query: '?automatic=1', extraShipment: completed,
        historyShipments: [overdue, short, failed], legacyHistorySummary })
      try {
        await contains(page, shipmentFixture.trackingNumber)
        const search = page.getByRole('searchbox', { name: 'Mã vận đơn, địa chỉ lấy/giao hoặc tên người nhận' })
        const list = page.locator('.driver-shipment-list')
        const card = list.locator(':scope > li')
        assert.equal(await card.count(), 1)
        assert.equal(await page.getByRole('heading', { name: 'Việc hôm nay' }).count(), 0)
        const stats = page.getByRole('group', { name: 'Thống kê đơn đang xử lý' })
        assert.deepEqual(await stats.locator('.driver-stat-label').allTextContents(), ['Đang giao', 'Chờ lấy hàng'])
        assert.deepEqual(await stats.locator('.driver-stat-value').allTextContents(), ['0', '1'])
        await stats.getByRole('button', { name: /^Chờ lấy hàng/ }).click()
        assert.equal(await stats.getByRole('button', { name: /^Chờ lấy hàng/ }).getAttribute('aria-pressed'), 'true')
        await stats.getByRole('button', { name: /^Chờ lấy hàng/ }).click()
        assert.equal(await stats.getByRole('button', { name: /^Chờ lấy hàng/ }).getAttribute('aria-pressed'), 'false')
        const activeWidth = (await card.boundingBox()).width
        const listWidth = (await list.boundingBox()).width
        assert.equal(activeWidth, listWidth, 'home order card fills the list width')
        assert.equal(await page.locator('.driver-orders').evaluate(el => getComputedStyle(el).backgroundColor), 'rgba(0, 0, 0, 0)')
        if (width > 640) {
          const stopsBox = await card.locator('.driver-home-stops').boundingBox()
          const sideBox = await card.locator('.driver-home-card-side').boundingBox()
          assert.ok(stopsBox.x + stopsBox.width < sideBox.x, 'home card uses two-column layout on wider screens')
        }
        await search.fill('không có đơn khớp')
        await search.press('Enter')
        await contains(page, 'Không tìm thấy đơn khớp với từ khóa')
        await search.fill('Nguoi nhan')
        await page.clock.runFor(350)
        await list.getByRole('heading', { name: shipmentFixture.trackingNumber }).waitFor()
        assert.deepEqual(shipmentRequests.filter(item => item.path.startsWith('/v1/shipments/search')).at(-1), {
          method: 'POST', path: '/v1/shipments/search?limit=100&driverView=active', body: { search: 'Nguoi nhan' },
        })
        await noOverflow(page)
        await page.getByRole('button', { name: 'Xóa tìm kiếm' }).click()
        assert.equal(await search.inputValue(), '')
        await list.getByRole('heading', { name: shipmentFixture.trackingNumber }).waitFor()
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `shipments-${width}.png`), fullPage: true })
        const historyTab = driverTab(page, 'Lịch sử')
        await historyTab.click()
        assert.equal(await historyTab.getAttribute('aria-current'), 'page')
        const completedCard = card.filter({ has: page.getByRole('heading', { name: completed.trackingNumber }) })
        await completedCard.waitFor()
        assert.equal(await card.count(), 4)
        const historyStats = page.getByRole('group', { name: 'Thống kê đơn đã kết thúc' })
        const successStat = historyStats.getByRole('button', { name: 'Giao thành công: 3 đơn', exact: true })
        const failedStat = historyStats.getByRole('button', { name: 'Giao thất bại: 1 đơn', exact: true })
        await failedStat.waitFor()
        assert.equal(await page.getByText('Chưa tải được thống kê.', { exact: false }).count(), 0)
        if (legacyHistorySummary) {
          for (const status of ['DELIVERED', 'DELIVERY_FAILED']) {
            assert.ok(shipmentRequests.some(({ path }) => path === '/v1/shipments?limit=100&status=' + status))
          }
        }
        const [successBox, failedBox] = await Promise.all([successStat.boundingBox(), failedStat.boundingBox()])
        assert.equal(successBox.y, failedBox.y, 'history stats sit side by side')
        assert.ok(successBox.x + successBox.width < failedBox.x && successBox.height >= 44 && failedBox.height >= 44)
        await failedStat.click()
        await list.getByRole('heading', { name: failed.trackingNumber }).waitFor()
        await eventually(async () => assert.equal(await card.count(), 1))
        assert.equal(await failedStat.getAttribute('aria-pressed'), 'true')
        await successStat.focus()
        await successStat.press('Enter')
        await eventually(async () => assert.equal(await card.count(), 3))
        assert.equal(await successStat.getAttribute('aria-pressed'), 'true')
        assert.equal(await failedStat.getAttribute('aria-pressed'), 'false')
        await successStat.press('Enter')
        await eventually(async () => assert.equal(await card.count(), 4))
        assert.equal(await successStat.getAttribute('aria-pressed'), 'false')
        const layout = await card.evaluateAll(cards => cards.map(item => {
          const rect = (element) => element.getBoundingClientRect().toJSON()
          return {
            box: rect(item),
            stops: rect(item.querySelector('.driver-home-stops')),
            side: rect(item.querySelector('.driver-home-card-side')),
            deadline: rect(item.querySelector('.driver-history-deadline')),
            action: rect(item.querySelector('.driver-home-cta')),
          }
        }))
        let previousBottom = 0
        for (const { box, stops, side, deadline, action } of layout) {
          assert.ok(Math.abs(box.width - activeWidth) < 1)
          assert.ok(box.top >= previousBottom, 'history cards form one column')
          previousBottom = box.bottom
          assert.equal(side.left - box.left, layout[0].side.left - layout[0].box.left)
          assert.ok(width > 640 ? stops.right < side.left : stops.bottom < side.top)
          assert.ok(deadline.bottom < action.top && action.bottom < box.bottom, 'deadline and action fit inside the card')
        }
        assert.equal(await completedCard.locator('dd').first().textContent(), '...')
        assert.equal(await completedCard.locator('.driver-home-recipient-name').textContent(), '...')
        assert.equal(await card.locator('.driver-card-late').textContent(), 'Quá hạn')
        const longAddress = completedCard.locator('dd').last()
        assert.equal(await longAddress.getAttribute('title'), completed.dropoffAddress)
        assert.ok(await longAddress.evaluate(element => element.scrollHeight > element.clientHeight))
        const longName = card.getByText(overdue.recipientName, { exact: true })
        assert.equal(await longName.getAttribute('title'), overdue.recipientName)
        assert.ok(await longName.evaluate(element => element.scrollHeight > element.clientHeight))
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `shipment-history-${width}.png`), fullPage: true })
        await driverTab(page, 'Trang chủ').click()
        await page.getByRole('link', { name: 'Xem đơn lấy hàng ' + shipmentFixture.trackingNumber, exact: true }).click()
        await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).waitFor()
        await contains(page, shipmentFixture.recipientPhone)
        const pickup = page.locator('.driver-detail-stops [data-stop="pickup"]')
        const address = await pickup.locator('dd').boundingBox()
        const directions = await pickup.getByRole('button', { name: 'Chỉ đường đến điểm lấy' }).boundingBox()
        assert.equal(directions.x, address.x, 'directions align with the address')
        assert.ok(directions.y >= address.y + address.height && directions.width >= directions.height * 2)
        await page.getByRole('region', { name: 'Cước đã xác nhận' }).waitFor()
        const history = page.locator('.shipment-history-disclosure')
        assert.equal(await history.evaluate(element => element.open), false)
        await history.getByText('Lịch sử trạng thái').click()
        assert.equal(await history.evaluate(element => element.open), true)
        await history.getByText('Lịch sử trạng thái').click()
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }))
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `shipment-detail-${width}.png`), fullPage: true })
      } finally { await context.close() }
    })
  }
  for (const shipmentMode of ['empty', 'read-error']) {
    await check(`shipment list ${shipmentMode}`, async () => {
      const { page, context } = await reviewPage({ shipmentMode })
      try { await contains(page, shipmentMode === 'empty' ? 'Chưa có đơn trên trang này' : 'Chưa kết nối được máy chủ') }
      finally { await context.close() }
    })
  }
  await check('Driver pickup and delivery confirmation with real adapters and API mocks', async () => {
    const { page, context, shipmentRequests } = await reviewPage({ width: 320, query: '?detail=1' })
    try {
      await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click()
      assert.equal(shipmentRequests.filter(request => request.method === 'POST').length, 0)
      await page.getByRole('button', { name: 'Hủy xác nhận', exact: true }).click()
      await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click()
      await page.getByRole('button', { name: 'Xác nhận đã lấy hàng', exact: true }).click()
      await contains(page, 'Máy chủ đã xác nhận lấy hàng')
      const call = page.getByRole('link', { name: 'Gọi người nhận', exact: true })
      await call.waitFor()
      assert.equal(await call.getAttribute('href'), `tel:${shipmentFixture.recipientPhone}`)
      await noOverflow(page)
      await page.getByLabel('Ghi chú giao hàng (không bắt buộc)').fill('  Gửi lễ tân  ')
      await page.getByRole('button', { name: 'Giao thành công', exact: true }).click()
      await page.screenshot({ path: path.join(output, 'delivery-confirmation.png'), fullPage: true })
      await page.getByRole('button', { name: 'Xác nhận giao thành công', exact: true }).click()
      await contains(page, 'Máy chủ đã xác nhận giao thành công')
      await contains(page, 'Gửi lễ tân')
      assert.equal(await call.count(), 0)
      assert.deepEqual(shipmentRequests.filter(request => request.method === 'POST').map(request => request.body), [null, { proofOfDeliveryNotes: 'Gửi lễ tân' }])
      assert.equal(await page.getByRole('button', { name: 'Giao thành công', exact: true }).count(), 0)
    } finally { await context.close() }
  })
  await check('Driver toggles GPS from the toolbar using the keyboard at 320px', async () => {
    const { page, context, sent } = await reviewPage({ width: 320, query: '?automatic=1',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 }, permissions: ['geolocation'] })
    try {
      const gps = page.getByRole('button', { name: 'Chia sẻ GPS', exact: true })
      await gpsStatus(page, 'Chưa chia sẻ vị trí')
      await gps.press('Enter')
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      assert.equal(await gps.getAttribute('aria-pressed'), 'true')
      assert.equal(sent.length, 1)
      assert.equal(sent[0].lat, 10.762622)
      assert.equal(sent[0].lng, 106.660172)
      await gps.press('Space')
      await gpsStatus(page, 'Chưa chia sẻ vị trí')
      assert.equal(await gps.getAttribute('aria-pressed'), 'false')
      await page.clock.runFor(16000)
      assert.equal(sent.length, 1)
    } finally { await context.close() }
  })
  await check('Driver automatically shares browser GPS and locks the toolbar button during delivery', async () => {
    const { page, context, sent } = await reviewPage({ query: '?automatic=1',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 }, permissions: ['geolocation'] })
    try {
      const gps = page.getByRole('button', { name: 'Chia sẻ GPS', exact: true })
      await gpsStatus(page, 'Chưa chia sẻ vị trí')
      await noOverflow(page)
      await page.clock.runFor(16000)
      assert.equal(sent.length, 0)
      await page.getByRole('link', { name: /^Xem đơn lấy hàng/ }).click()
      await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click()
      await contains(page, 'App sẽ chia sẻ vị trí')
      assert.equal(sent.length, 0)
      await page.getByRole('button', { name: 'Xác nhận đã lấy hàng', exact: true }).click()
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      assert.equal(await gps.getAttribute('aria-pressed'), 'true')
      assert.equal(await gps.isDisabled(), true)
      assert.equal(await page.locator('main .driver-gps').count(), 0)
      await eventually(() => assert.equal(sent.length, 1))
      assert.equal(sent[0].lat, 10.762622)
      assert.equal(sent[0].lng, 106.660172)
      await page.getByRole('link', { name: 'Về trang chủ' }).click()
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      assert.equal(await gps.isDisabled(), true)
      await page.getByRole('link', { name: /^Tiếp tục giao/ }).click()
      await page.getByRole('button', { name: 'Giao thành công', exact: true }).click()
      await page.getByRole('button', { name: 'Xác nhận giao thành công', exact: true }).click()
      await gpsStatus(page, 'Chưa chia sẻ vị trí')
      assert.equal(await gps.getAttribute('aria-pressed'), 'false')
      assert.equal(await gps.isDisabled(), false)
      await page.clock.runFor(16000)
      assert.equal(sent.length, 1)
    } finally { await context.close() }
  })
  await check('Driver resumes GPS without a second action when the Permissions API is unavailable', async () => {
    const { page, context, sent } = await reviewPage({ width: 320, query: '?automatic=1', shipmentMode: 'picked',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 }, permissions: ['geolocation'],
      hidePermissionsApi: true })
    try {
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      assert.equal(await page.locator('.driver-gps-feedback').getByRole('button', { name: 'Thử lại định vị' }).count(), 0)
      assert.equal(sent.length, 1)
      assert.equal(sent[0].lat, 10.762622)
      await noOverflow(page)
    } finally { await context.close() }
  })
  await check('Driver retries GPS after granting permission at 320px', async () => {
    const { page, context, sent } = await reviewPage({ width: 320, query: '?automatic=1&detail=1', shipmentMode: 'picked',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 } })
    try {
      const feedback = page.locator('.driver-gps-feedback')
      const retry = feedback.getByRole('button', { name: 'Thử lại định vị', exact: true })
      await feedback.getByRole('alert').filter({ hasText: 'Chưa được cấp quyền vị trí' }).waitFor()
      await retry.waitFor()
      await noOverflow(page)
      assert.equal(sent.length, 0)
      await context.grantPermissions(['geolocation'])
      await retry.click()
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      assert.equal(sent.length, 1)
      assert.equal(await retry.count(), 0)
      assert.equal(await page.getByRole('button', { name: 'Chia sẻ GPS', exact: true }).isDisabled(), true)
    } finally { await context.close() }
  })
  for (const sharing of [false, true]) {
    await check(`Driver views pickup directions at 320px with GPS sharing ${sharing ? 'on' : 'off'}`, async () => {
      const extraShipment = sharing ? { ...shipmentFixture, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW',
        trackingNumber: 'PF20261204ABC235', driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'PICKED_UP' } : null
      const { page, context, sent, shipmentRequests } = await reviewPage({ width: 320, query: '?automatic=1&detail=1',
        extraShipment, geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 }, permissions: ['geolocation'] })
      try {
        const mapRequests = () => shipmentRequests.filter(request => request.path.endsWith('/directions'))
        const status = sharing ? 'Đang chia sẻ vị trí' : 'Chưa chia sẻ vị trí'
        await gpsStatus(page, status)
        assert.deepEqual(mapRequests(), [])
        await page.getByRole('button', { name: 'Chỉ đường đến điểm lấy', exact: true }).click()
        await page.waitForLoadState('networkidle')
        await page.clock.runFor(500)
        await page.locator('.driver-directions .leaflet-overlay-pane path[stroke="#ea580c"]').waitFor()
        await noOverflow(page)
        assert.equal(context.pages().length, 1)
        assert.deepEqual(mapRequests(), [{ method: 'POST', path: `/v1/shipments/${shipmentFixture.id}/directions`,
          body: { lat: 10.762622, lng: 106.660172 } }])
        await context.setGeolocation({ latitude: 10.77, longitude: 106.66, accuracy: 10 })
        await page.clock.runFor(8000)
        await gpsStatus(page, status)
        if (sharing) {
          await eventually(() => assert.equal(sent.length, 2))
          assert.equal(sent[1].lat, 10.77)
        } else {
          assert.deepEqual(sent, [])
        }
        assert.equal(mapRequests().length, 1)
        assert.equal(shipmentRequests.some(request => request.method === 'POST' && !request.path.endsWith('/directions')), false)
      } finally { await context.close() }
    })
  }
  await check('Driver views delivery directions at 320px while GPS continues sharing', async () => {
    const { page, context, sent, shipmentRequests } = await reviewPage({ width: 320, query: '?automatic=1&detail=1', shipmentMode: 'picked',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 }, permissions: ['geolocation'] })
    try {
      const mapRequests = () => shipmentRequests.filter(request => request.path.endsWith('/directions'))
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      await eventually(() => assert.equal(sent.length, 1))
      assert.deepEqual(mapRequests(), [])
      await page.getByRole('button', { name: 'Xem đường đến điểm giao', exact: true }).click()
      await page.waitForLoadState('networkidle')
      await page.clock.runFor(500)
      await page.locator('.driver-directions .leaflet-overlay-pane path[stroke="#ea580c"]').waitFor()
      await noOverflow(page)
      assert.deepEqual(mapRequests(), [{ method: 'POST', path: `/v1/shipments/${shipmentFixture.id}/directions`,
        body: { lat: 10.762622, lng: 106.660172 } }])
      await context.setGeolocation({ latitude: 10.77, longitude: 106.66, accuracy: 10 })
      await page.clock.runFor(8000)
      await eventually(() => assert.equal(sent.length, 2))
      assert.equal(sent[1].lat, 10.77)
      assert.equal(mapRequests().length, 1)
      assert.equal(context.pages().length, 1)
    } finally { await context.close() }
  })
  await check('Profile displays driver name and formatted phone number', async () => {
    const { page, context } = await reviewPage({ width: 1440, height: 900 })
    try {
      await driverTab(page, 'Cài đặt').click()
      const profile = page.locator('#driver-profile')
      await eventually(async () => assert.equal(await profile.locator('.driver-profile-name-row h2').textContent(), 'Nguyễn Văn An'))
      assert.equal(await profile.locator('.driver-profile-photo').innerText(), 'NV')
      assert.ok((await profile.locator('.driver-profile-info-list').innerText()).includes('0901 234 567'))
      assert.equal(await profile.getByText('driver@example.test').isVisible(), true)
      await noOverflow(page)
    } finally { await context.close() }
  })

  for (const width of [320, 1440]) {
    await check(`Driver resumes browser GPS when reopened with an active delivery at ${width}px`, async () => {
      const { page, context, sent } = await reviewPage({ width, query: '?automatic=1', shipmentMode: 'picked',
        geolocation: { latitude: 21.0378, longitude: 105.7829, accuracy: 10 }, permissions: ['geolocation'] })
      try {
        await gpsStatus(page, 'Đang chia sẻ vị trí')
        await eventually(() => assert.equal(sent.length, 1))
        assert.equal(sent[0].lat, 21.0378)
        assert.equal(sent[0].lng, 105.7829)
        await noOverflow(page)
      } finally { await context.close() }
    })
  }
  await check('Driver selects and confirms a preset failure reason at 320px', async () => {
    const { page, context, shipmentRequests } = await reviewPage({ width: 320, query: '?detail=1', shipmentMode: 'picked' })
    try {
      await page.getByRole('button', { name: 'Báo giao thất bại' }).click()
      const firstChoice = page.getByRole('radio', { name: 'Không liên lạc được' })
      assert.equal(await firstChoice.evaluate(element => element === document.activeElement), true)
      await firstChoice.press('ArrowDown')
      const preset = page.getByRole('radio', { name: 'Sai địa chỉ' })
      assert.equal(await preset.isChecked(), true)

      await page.getByRole('radio', { name: 'Lý do khác' }).check()
      const customReason = page.getByRole('textbox', { name: 'Nhập lý do' })
      await customReason.waitFor()
      await noOverflow(page)
      await preset.check()
      assert.equal(await customReason.count(), 0)
      await page.getByRole('button', { name: 'Xem lại báo cáo' }).click()
      await contains(page, 'Lý do: Sai địa chỉ')
      assert.equal(shipmentRequests.filter(request => request.method === 'POST').length, 0)
      await page.getByRole('button', { name: 'Xác nhận giao thất bại' }).click()
      await contains(page, 'Máy chủ đã xác nhận giao thất bại.')
      assert.deepEqual(shipmentRequests.filter(request => request.method === 'POST'), [
        { method: 'POST', path: `/v1/shipments/${shipmentFixture.id}/fail`, body: { reason: 'Sai địa chỉ' } },
      ])
      await noOverflow(page)
    } finally { await context.close() }
  })
  for (const shipmentMode of ['unsupported', 'conflict', 'invalid', 'confirmed-read-error']) {
    await check(`Driver action recovery ${shipmentMode} without automatic POST retry`, async () => {
      const { page, context, shipmentRequests } = await reviewPage({ query: '?detail=1', shipmentMode })
      try {
        await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click()
        await page.getByRole('button', { name: 'Xác nhận đã lấy hàng', exact: true }).click()
        await contains(page, shipmentMode === 'confirmed-read-error' ? 'Chưa tải được thông tin bổ sung' : 'Đã đọc lại trạng thái hiện tại')
        assert.equal(shipmentRequests.filter(request => request.method === 'POST').length, 1)
        if (shipmentMode !== 'confirmed-read-error') assert.ok(!(await text(page)).includes('Máy chủ đã xác nhận'))
        else assert.equal(await page.getByRole('button', { name: 'Giao thành công', exact: true }).count(), 0)
      } finally { await context.close() }
    })
  }
  for (const action of ['Rời trang thử', 'Đăng xuất', 'Đổi tài khoản thử']) {
    await check(`Driver pending pickup cleanup: ${action}`, async () => {
      const { page, context, shipmentRequests, shipmentAborted } = await reviewPage({ query: '?detail=1', shipmentMode: 'pending' })
      try {
        await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).click()
        await page.getByRole('button', { name: 'Xác nhận đã lấy hàng', exact: true }).click()
        await eventually(() => assert.equal(shipmentRequests.filter(request => request.method === 'POST').length, 1))
        await clickAction(page, action)
        await eventually(() => assert.deepEqual(shipmentAborted, ['net::ERR_ABORTED']))
        assert.ok(!(await text(page)).includes('Máy chủ đã xác nhận'))
      } finally { await context.close() }
    })
  }
  assert.deepEqual(errors, [], 'browser runtime errors')
  assert.ok(checks.length, 'no browser scenarios matched the filter')
  assert.deepEqual(externalRequests, [], 'unexpected external requests')
  const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
  const sourceFiles = ['apps/web/src/features/driver/DriverPlaceholderPage.tsx', 'apps/web/src/features/driver/GpsEmitter.tsx',
    'apps/web/src/features/driver/DriverGpsPreview.tsx', 'apps/web/src/features/driver/DriverGpsSession.tsx',
    'apps/web/src/features/driver/gps-sampling.ts',
    'apps/web/src/features/driver/gps-delivery.ts', 'apps/web/src/features/driver/gps-sample.ts',
    'apps/web/src/features/driver/driver.css', 'apps/web/src/layouts/DriverLayout.tsx',
    'apps/web/src/components/ui/Icon.tsx', 'apps/web/src/features/auth/SessionControls.tsx',
    'apps/web/src/api/client.ts', 'apps/web/src/api/endpoints/locations.ts', 'apps/web/src/api/endpoints/driver-avatar.ts',
    'apps/web/src/api/endpoints/driver-profile.ts',
    'apps/web/src/api/endpoints/auto-dispatch.ts', 'apps/web/src/features/driver/DriverDispatchModes.tsx',
    'apps/web/src/features/driver/useDriverDispatchModes.ts',
    'apps/web/src/features/driver/DriverProfile.tsx', 'apps/web/src/features/driver/DriverProfileSecurity.tsx',
    'apps/web/src/features/driver/driver-profile-security.ts',
    'apps/web/scripts/verify-driver-dashboard.mjs',
    'apps/web/src/features/driver/DriverShipments.tsx', 'apps/web/src/features/driver/DriverOrderCard.tsx',
    'apps/web/src/features/driver/DriverPendingStats.tsx', 'apps/web/src/features/driver/useDriverAssignmentNotices.ts',
    'apps/web/src/features/driver/DriverAssignmentList.tsx', 'apps/web/src/features/driver/DriverShipmentDetailPage.tsx',
    'apps/web/src/features/driver/DriverShipmentDirections.tsx',
    'apps/web/src/features/driver/DriverMapPage.tsx', 'apps/web/src/features/driver/driver-map.css',
    'apps/web/src/features/driver/useDriverDirections.ts', 'apps/web/src/components/map/TrackingMap.tsx',
    'apps/web/src/features/customer/pricing-fixture.ts',
    'apps/web/src/features/driver/driver-shipment-error.ts', 'apps/web/src/api/endpoints/shipments.ts', 'apps/web/src/App.tsx']
  const sourceSha256 = Object.fromEntries(await Promise.all(sourceFiles.map(async file =>
    [file, createHash('sha256').update(await readFile(path.join(repo, file))).digest('hex')])))
  const report = { status: 'PASS', generatedAt: new Date().toISOString(), sourceRevision,
    browser: `Microsoft Edge ${browser.version()}`, level: 'local-browser-with-auth-and-api-mocks', checks,
    runtimeErrors: errors, externalRequests, cloudGpsPublished: false,
    uncommittedChanges: !!execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' }).trim(),
    sourceFiles, sourceSha256 }
  await writeFile(path.join(output, 'report.json'), JSON.stringify(report, null, 2) + '\n')
  console.log(`PASS ${checks.length} browser scenarios; evidence: ${output}`)
} catch (error) {
  await mkdir(output, { recursive: true })
  await writeFile(path.join(output, 'report.json'), JSON.stringify({ status: 'FAIL', checks, message: error.message, runtimeErrors: errors, externalRequests }, null, 2) + '\n')
  throw error
} finally {
  await browser?.close()
  await server?.close()
  await rm(path.join(fixture, 'fixture.tsx'), { force: true })
  await rm(path.join(fixture, 'index.html'), { force: true })
  await rmdir(fixture)
}
