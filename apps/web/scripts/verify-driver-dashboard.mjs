import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdir, readFile, rm, rmdir, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import path from 'node:path'
import { assertGpsLocationRequest } from '../../../packages/types/src/gps.ts'
import { shipmentFixture } from '../src/features/customer/shipment-fixture.ts'

const require = createRequire(import.meta.url)
const { chromium } = require(process.env.DRIVER_REVIEW_PLAYWRIGHT || 'playwright')
const { createServer } = await import('vite')
const repo = fileURLToPath(new URL('../../../', import.meta.url))
const web = path.join(repo, 'apps/web')
const fixture = path.join(web, '.vitest/driver-dashboard-review')
const output = path.resolve(process.env.DRIVER_REVIEW_OUTPUT || path.join(repo, '.vitest/driver-dashboard-review'))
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
async function check(name, run) { await run(); checks.push(name); console.log(`PASS ${name}`) }

function accountTrigger(page) { return page.getByRole('button', { name: 'Tài khoản tài xế' }) }

async function clickAction(page, action) {
  if (action === 'Đăng xuất') await accountTrigger(page).click()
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
import { DriverHistoryPage } from '../../src/features/driver/DriverShipments'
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
      <p style={{ padding: 8, overflowWrap: 'anywhere' }}>Local review: Auth và API được giả lập.</p>
      <div className="app-experience"><Routes>
        <Route path="/login" element={<h1>Đăng nhập thử</h1>} />
        <Route path="/other" element={<h1>Đã rời trang Driver</h1>} />
        <Route path="/driver" element={<ProtectedRoute role="DRIVER">
          {params.has('automatic') ? <DriverGpsSession /> : <DriverLayout />}
        </ProtectedRoute>}>
          {params.has('automatic') ? <Route element={<DriverLayout />}>
            <Route index element={<DriverPlaceholderPage />} />
            <Route path="history" element={<DriverHistoryPage />} />
            <Route path="shipments/:id" element={<DriverShipmentDetailPage />} />
          </Route> : <>
            <Route index element={<><DriverPlaceholderPage />
              {user && <DriverGpsPreview key={user.id} accountId={user.id} token="local-review-token" />}
            </>} />
            <Route path="history" element={<DriverHistoryPage />} />
            <Route path="shipments/:id" element={<DriverShipmentDetailPage />} />
          </>}
        </Route>
      </Routes></div>
      <aside style={{ padding: 8, display: 'flex', flexWrap: 'wrap', gap: 12 }}>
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
  permissions = [], hidePermissionsApi = false, clockStart = new Date(), timezoneId, reducedMotion = 'reduce' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, reducedMotion, serviceWorkers: 'block',
    geolocation, permissions, timezoneId })
  if (hidePermissionsApi) {
    await context.addInitScript(() => Object.defineProperty(navigator, 'permissions', { value: undefined }))
  }
  const page = await context.newPage()
  const sent = []
  const aborted = []
  const shipmentRequests = []
  const shipmentAborted = []
  let currentShipment = { ...shipmentFixture, driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX',
    status: shipmentMode === 'picked' || shipmentMode === 'deliver-pending' ? 'PICKED_UP' : 'ASSIGNED' }
  let extraAssignment = null
  let failReads = false
  let avatar = null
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
    if (url.origin !== origin) { externalRequests.push(url.origin); await route.abort(); return }
    if (url.pathname === '/v1/driver/dispatch-availability/offers') {
      return route.fulfill({ json: { data: [], nextCursor: null } })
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
      let status = 200
      let body
      if (request.method() === 'POST' && url.pathname === '/v1/shipments/search') {
        const { search } = request.postDataJSON()
        const fields = [currentShipment.trackingNumber, currentShipment.pickupAddress, currentShipment.dropoffAddress, currentShipment.recipientName]
        body = { data: fields.some(value => value.toLowerCase().includes(search.toLowerCase())) ? [currentShipment] : [],
          pagination: { limit: 20, hasMore: false, nextCursor: null } }
      } else if (request.method() === 'GET') {
        if (failReads || shipmentMode === 'read-error') { status = 503; body = { code: 'SERVICE_UNAVAILABLE' } }
        else if (url.pathname === '/v1/shipments') {
          const statusFilter = url.searchParams.get('status')
          const shipments = extraAssignment ? [extraAssignment, currentShipment] : [currentShipment]
          const history = url.searchParams.get('driverView') === 'history'
          const matches = item => (!history || ['DELIVERED', 'DELIVERY_FAILED'].includes(item.status)) &&
            (!statusFilter || item.status === statusFilter)
          body = { data: shipmentMode === 'empty' ? [] : shipments.filter(matches),
            pagination: { limit: Number(url.searchParams.get('limit') || 20), hasMore: false, nextCursor: null } }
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
  return { page, sent, context, aborted, shipmentRequests, shipmentAborted,
    setExtraAssignment: value => { extraAssignment = value } }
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
      'import.meta.env.VITE_GOOGLE_MAPS_EMBED_API_KEY': JSON.stringify('maps-review-key'),
    },
    server: { host: '127.0.0.1', port: 5179, strictPort: true } })
  await server.listen()
  browser = await chromium.launch({ channel: process.env.DRIVER_REVIEW_CHANNEL || 'msedge', headless: true })

  for (const width of [320, 390, 1440]) {
    await check(`Driver history opens from the avatar at ${width}px`, async () => {
      const { page, context, setExtraAssignment } = await reviewPage({ width, query: '?automatic=1' })
      try {
        const tabs = page.getByRole('navigation', { name: 'Nhóm đơn hàng' })
        assert.deepEqual(await tabs.getByRole('button').allTextContents(), ['Đơn đang xử lý', 'Đơn chờ xử lý'])
        const trigger = accountTrigger(page)
        const account = page.locator('#driver-account-menu')
        const history = account.getByRole('link', { name: 'Lịch sử đơn hàng' })
        const heading = page.getByRole('heading', { level: 1, name: 'Lịch sử đơn hàng' })
        const archived = { ...shipmentFixture, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261018ABC235',
          driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'DELIVERED' }
        setExtraAssignment(archived)
        await trigger.press('Enter')
        await page.keyboard.press('Tab')
        await page.keyboard.press('Tab')
        assert.equal(await history.evaluate(element => document.activeElement === element), true)
        await page.keyboard.press('Enter')
        await heading.waitFor()
        await account.waitFor({ state: 'hidden' })
        assert.equal(await tabs.count(), 0)
        await noOverflow(page)
        await page.getByRole('link', { name: 'Xem đơn ' + archived.trackingNumber }).click()
        await page.getByRole('link', { name: 'Về lịch sử đơn hàng' }).click()
        await heading.waitFor()
        await page.getByRole('link', { name: 'Về tổng quan' }).click()
        await tabs.waitFor()
      } finally { await context.close() }
    })
  }

  for (const { scene, clock, shipmentMode, message, width, reducedMotion } of [
    { scene: 'night', clock: '2026-12-04T21:00:00+07:00', shipmentMode: 'accepted', width: 320,
      message: 'Chào buổi tối! Bạn còn 1 đơn chờ lấy.', reducedMotion: 'reduce' },
    { scene: 'delivery', clock: '2026-12-04T08:00:00+07:00', shipmentMode: 'picked', width: 390,
      message: 'Chào buổi sáng! Bạn đang giao 1 đơn.', reducedMotion: 'no-preference' },
    { scene: 'greeting', clock: '2026-12-04T14:00:00+07:00', shipmentMode: 'empty', width: 1440,
      message: 'Chào buổi chiều! Hiện chưa có đơn cần xử lý.', reducedMotion: 'reduce' },
  ]) {
    await check(`Driver companion ${scene} at ${width}px`, async () => {
      const { page, context } = await reviewPage({ width, shipmentMode, clockStart: new Date(clock),
        timezoneId: 'Asia/Ho_Chi_Minh', reducedMotion })
      try {
        const welcome = page.locator(`.driver-welcome[data-scene="${scene}"]`)
        await welcome.getByText(message, { exact: true }).waitFor()
        const art = welcome.locator('img')
        await eventually(async () => assert.ok(await art.evaluate(image => image.complete && image.naturalWidth > 0)))
        assert.equal(await art.evaluate(image => getComputedStyle(image).animationName),
          reducedMotion === 'reduce' ? 'none' : 'driver-companion-settle')
        if (scene === 'delivery') await welcome.getByText('Đi đường an toàn nhé bạn!').waitFor()
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `companion-${scene}-${width}.png`) })
      } finally { await context.close() }
    })
  }

  for (const width of [320, 375, 390, 1440]) {
    await check(`layout ${width}px and long account name`, async () => {
      const { page, context, sent } = await reviewPage({ width, query: '?long=1&automatic=1' })
      try {
        await page.getByRole('region', { name: 'Việc hôm nay' }).getByRole('link', { name: /^Xem đơn lấy hàng/ }).waitFor()
        await noOverflow(page)
        const header = page.locator('.driver-topbar')
        assert.equal(await header.getByRole('link', { name: 'Đơn hàng', exact: true }).count(), 0)
        assert.equal(await page.getByRole('heading', { name: 'Đơn hàng' }).isVisible(), true)
        const gps = header.getByRole('button', { name: 'Chia sẻ GPS', exact: true })
        assert.equal(await page.locator('main .driver-gps').count(), 0)
        const brandLink = header.getByRole('link', { name: /ParcelFlow/ })
        const brand = await brandLink.boundingBox()
        const logo = await brandLink.getByRole('img', { name: 'ParcelFlow' }).boundingBox()
        const caption = await brandLink.getByText('CỔNG TÀI XẾ', { exact: true }).boundingBox()
        assert.ok(logo.y + logo.height <= caption.y && logo.height > caption.height)
        assert.ok(Math.abs(logo.x - caption.x) < 1)
        assert.equal(await header.getByRole('button', { name: 'Đăng xuất', exact: true }).isVisible(), false)
        for (const control of [gps, accountTrigger(page)]) {
          assert.equal(await control.locator('svg, span').isVisible(), true)
          const box = await control.boundingBox()
          assert.ok(box.width >= 44 && box.height >= 44)
          if (width >= 640) {
            assert.ok(brand.x + brand.width <= box.x, 'toolbar stays to the right of the wordmark')
            assert.ok(Math.abs(box.y + box.height / 2 - (brand.y + brand.height / 2)) < 1)
          } else {
            assert.ok(brand.y + brand.height <= box.y, 'toolbar wraps below the wordmark on narrow screens')
          }
        }
        await page.clock.runFor(16000)
        assert.equal(sent.length, 0)
        assert.equal(await gps.getAttribute('aria-pressed'), 'false')
        assert.equal(await gps.isDisabled(), false)
        await page.screenshot({ path: path.join(output, `layout-${width}.png`), fullPage: true })
      } finally { await context.close() }
    })
  }
  for (const width of [320, 390, 1440]) {
    await check(`Express and Midnight at ${width}px, including shipment detail`, async () => {
      const { page, context, shipmentRequests } = await reviewPage({ width })
      try {
        const trigger = accountTrigger(page)
        const account = page.locator('#driver-account-menu')
        const options = account.getByRole('group', { name: 'Chế độ giao diện' })
        const shell = page.locator('.driver-shell')
        const background = () => shell.evaluate(element => getComputedStyle(element).backgroundColor)
        const wordmark = page.getByRole('img', { name: 'ParcelFlow', exact: true })
        const assertWordmark = theme => eventually(async () => {
          const accent = await wordmark.evaluate(async element => {
            await element.decode()
            const svg = await (await fetch(element.currentSrc)).text()
            const artwork = new DOMParser().parseFromString(svg, 'image/svg+xml')
            return artwork.querySelector('g[fill] + g[fill]')?.getAttribute('fill')
          })
          assert.equal(accent, theme === 'dark' ? '#61DFCD' : '#B63412')
        })
        const system = options.getByRole('button', { name: 'Hệ thống' })
        const history = account.getByRole('link', { name: 'Lịch sử đơn hàng' })
        assert.equal(await shell.getAttribute('data-theme'), 'system')
        assert.equal(await options.isVisible(), false)
        await trigger.focus()
        await page.keyboard.press('Enter')
        await options.waitFor()
        assert.equal(await system.getAttribute('aria-pressed'), 'true')
        for (const option of await options.getByRole('button').all()) {
          assert.equal(await option.locator('svg').first().isVisible(), true)
        }
        const menu = await account.boundingBox()
        const anchor = await trigger.boundingBox()
        assert.ok(menu.x >= 0 && menu.x + menu.width <= width)
        assert.ok(menu.y >= anchor.y + anchor.height)
        await page.screenshot({ path: path.join(output, `driver-theme-options-${width}.png`) })
        await page.keyboard.press('Tab')
        assert.equal(await account.getByRole('button', { name: 'Profile' }).evaluate(element => element === document.activeElement), true)
        await page.keyboard.press('Tab')
        assert.equal(await history.evaluate(element => element === document.activeElement), true)
        await page.keyboard.press('Tab')
        assert.equal(await system.evaluate(element => element === document.activeElement), true)
        await page.keyboard.press('Escape')
        await options.waitFor({ state: 'hidden' })
        assert.equal(await trigger.evaluate(element => element === document.activeElement), true)
        await trigger.click()
        await page.getByRole('heading', { level: 1 }).click()
        await options.waitFor({ state: 'hidden' })
        await page.emulateMedia({ colorScheme: 'dark', reducedMotion: 'reduce' })
        const midnight = await background()
        await assertWordmark('dark')
        await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' })
        const express = await background()
        await assertWordmark('light')
        assert.notEqual(midnight, express)
        const journey = page.getByRole('region', { name: 'Việc hôm nay' })
          .getByRole('link', { name: /^Xem đơn lấy hàng/ })
        await journey.waitFor()
        const beforeSwitch = shipmentRequests.length
        for (const [theme, name, expected] of [['light', 'Express · Sáng', express], ['dark', 'Midnight · Tối', midnight]]) {
          await trigger.click()
          await options.getByRole('button', { name }).click()
          await options.waitFor({ state: 'hidden' })
          assert.equal(await shell.getAttribute('data-theme'), theme)
          assert.equal(await background(), expected)
          await assertWordmark(theme)
          await noOverflow(page)
          await page.screenshot({ path: path.join(output, `driver-${theme}-${width}.png`), fullPage: true })
        }
        assert.equal(shipmentRequests.length, beforeSwitch)
        await page.reload()
        assert.equal(await shell.getAttribute('data-theme'), 'dark')
        await assertWordmark('dark')
        await journey.click()
        await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).waitFor()
        assert.equal(await background(), midnight)
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `driver-detail-dark-${width}.png`), fullPage: true })
        await trigger.click()
        assert.equal(await options.getByRole('button', { name: 'Midnight · Tối' }).getAttribute('aria-pressed'), 'true')
        await system.click()
        assert.equal(await background(), express)
        await page.reload()
        assert.equal(await shell.getAttribute('data-theme'), 'system')
      } finally { await context.close() }
    })
  }
  await check('driver avatar follows the account and falls back when the photo is unavailable', async () => {
    const { page, context } = await reviewPage({ query: '?photo=valid' })
    try {
      const trigger = accountTrigger(page)
      await eventually(async () => assert.equal(await trigger.locator('img').evaluate(img => img.naturalWidth), 1))
      await trigger.click()
      const menu = page.getByRole('group', { name: 'Tài khoản tài xế' })
      assert.equal(await menu.getByText('driver@example.test').isVisible(), true)
      await page.keyboard.press('Escape')
      await page.getByRole('button', { name: 'Đổi tài khoản thử' }).click()
      assert.equal(await trigger.innerText(), 'SE')
      await trigger.click()
      assert.equal(await menu.getByText('second@example.test').isVisible(), true)
      await page.getByRole('button', { name: 'Đăng xuất', exact: true }).click()
      await contains(page, 'Đăng nhập thử')
      await page.goto(`${origin}/.vitest/driver-dashboard-review/index.html?photo=missing`)
      await eventually(async () => assert.equal(await trigger.innerText(), 'DR'))
    } finally { await context.close() }
  })
  await check('Profile replaces the Driver avatar and displays the stored photo after reload at 320px', async () => {
    const { page, context } = await reviewPage({ width: 320, height: 640 })
    try {
      const trigger = accountTrigger(page)
      await trigger.click()
      const profile = page.getByRole('button', { name: 'Profile', exact: true })
      await profile.press('Enter')
      assert.equal(await profile.getAttribute('aria-expanded'), 'true')
      const change = page.getByRole('button', { name: 'Đổi ảnh đại diện' })
      const choose = async (file) => {
        const [picker] = await Promise.all([page.waitForEvent('filechooser'), change.click()])
        await picker.setFiles(file)
      }
      await choose({ name: 'avatar.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg/>') })
      assert.equal(await page.locator('#driver-profile [role=alert]').textContent(), 'Chọn ảnh JPG, PNG hoặc WebP.')
      await choose({ name: 'avatar.webp', mimeType: 'image/webp', buffer: avatarPixel })
      await page.locator('#driver-profile').getByText('Đã cập nhật ảnh đại diện.').waitFor()
      const displayed = () => eventually(async () => assert.equal(await trigger.locator('img').evaluate(img => img.naturalWidth), 1))
      await displayed()
      await noOverflow(page)
      await page.screenshot({ path: path.join(output, 'driver-profile-320.png') })
      await page.reload()
      await displayed()
    } finally { await context.close() }
  })
  await check('keyboard skip link reaches main content', async () => {
    const { page, context } = await reviewPage()
    try {
      await page.keyboard.press('Tab')
      assert.equal(await page.locator(':focus').textContent(), 'Đến nội dung chính')
      await page.keyboard.press('Enter')
      assert.equal(await page.locator(':focus').getAttribute('id'), 'driver-main')
    } finally { await context.close() }
  })
  await check('returning to the Driver app refreshes the list and announces a new assignment at 320px', async () => {
    const { page, context, setExtraAssignment } = await reviewPage({ width: 320 })
    try {
      const newOrder = { ...shipmentFixture, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAW', trackingNumber: 'PF20261203NEW001',
        driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX', status: 'ASSIGNED' }
      const notice = page.getByRole('list', { name: 'Đơn mới được phân công' })
      await page.waitForLoadState('networkidle')
      assert.equal(await notice.count(), 0)
      setExtraAssignment(newOrder)
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
      await contains(page, 'Bạn có 1 đơn mới được phân công.')
      assert.equal(await notice.getByRole('link', { name: newOrder.trackingNumber }).getAttribute('href'), '/driver/shipments/' + newOrder.id)
      await eventually(async () => assert.ok((await page.locator('.driver-shipment-list').innerText()).includes(newOrder.trackingNumber)))
      await noOverflow(page)
      await page.screenshot({ path: path.join(output, 'new-driver-assignment-320.png'), fullPage: true })
      await page.getByRole('button', { name: 'Đã xem thông báo' }).click()
      await page.evaluate(() => window.dispatchEvent(new Event('focus')))
      await page.waitForLoadState('networkidle')
      assert.equal(await notice.count(), 0)
      await page.locator('.driver-shipment-list li').filter({ hasText: newOrder.trackingNumber }).getByRole('link').click()
      await page.getByRole('heading', { name: newOrder.trackingNumber }).waitFor()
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
        await contains(page, action === 'Đăng xuất' ? 'Đăng nhập thử' : action === 'Rời trang thử' ? 'Đã rời trang Driver' : 'Xin chào, Tài xế thứ hai')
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
        await contains(page, action === 'Đăng xuất' ? 'Đăng nhập thử' : action === 'Rời trang thử' ? 'Đã rời trang Driver' : 'Xin chào, Tài xế thứ hai')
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
  for (const width of [320, 390, 1440]) {
    await check(`assigned shipment list and detail layout ${width}px`, async () => {
      const { page, context, shipmentRequests } = await reviewPage({ width })
      try {
        await contains(page, shipmentFixture.trackingNumber)
        const search = page.getByRole('searchbox', { name: 'Mã vận đơn, địa chỉ lấy/giao hoặc tên người nhận' })
        const list = page.locator('.driver-shipment-list')
        await search.fill('không có đơn khớp')
        await search.press('Enter')
        await contains(page, 'Không tìm thấy đơn khớp với từ khóa')
        await search.fill('Nguoi nhan')
        await page.getByRole('button', { name: 'Tìm đơn', exact: true }).click()
        await list.getByRole('heading', { name: shipmentFixture.trackingNumber }).waitFor()
        assert.deepEqual(shipmentRequests.filter(item => item.path.startsWith('/v1/shipments/search')).at(-1), {
          method: 'POST', path: '/v1/shipments/search?limit=20', body: { search: 'Nguoi nhan' },
        })
        await noOverflow(page)
        await page.getByRole('button', { name: 'Xóa tìm kiếm' }).click()
        assert.equal(await search.inputValue(), '')
        await list.getByRole('heading', { name: shipmentFixture.trackingNumber }).waitFor()
        await noOverflow(page)
        await page.screenshot({ path: path.join(output, `shipments-${width}.png`), fullPage: true })
        await page.getByRole('link', { name: 'Xem đơn ' + shipmentFixture.trackingNumber, exact: true }).click()
        await page.getByRole('button', { name: 'Đã lấy hàng', exact: true }).waitFor()
        await contains(page, shipmentFixture.recipientPhone)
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
      await page.getByRole('link', { name: 'Về đơn được phân công' }).click()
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
      assert.equal(await page.locator('.driver-topbar').getByRole('button', { name: 'Thử lại định vị' }).count(), 0)
      assert.equal(sent.length, 1)
      assert.equal(sent[0].lat, 10.762622)
      await noOverflow(page)
    } finally { await context.close() }
  })
  await check('Driver retries GPS from the header after granting permission at 320px', async () => {
    const { page, context, sent } = await reviewPage({ width: 320, query: '?automatic=1&detail=1', shipmentMode: 'picked',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 } })
    try {
      const header = page.locator('.driver-topbar')
      const retry = header.getByRole('button', { name: 'Thử lại định vị', exact: true })
      await header.getByRole('alert').filter({ hasText: 'Chưa được cấp quyền vị trí' }).waitFor()
      await retry.waitFor()
      await noOverflow(page)
      assert.equal(sent.length, 0)
      await context.grantPermissions(['geolocation'])
      await retry.click()
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      assert.equal(sent.length, 1)
      assert.equal(await retry.count(), 0)
      assert.equal(await header.getByRole('button', { name: 'Chia sẻ GPS', exact: true }).isDisabled(), true)
    } finally { await context.close() }
  })
  await check('Driver opens pickup directions at 320px without starting GPS sharing', async () => {
    const { page, context, sent, shipmentRequests } = await reviewPage({ width: 320, query: '?automatic=1&detail=1' })
    try {
      const mapRequests = []
      await context.route('https://www.google.com/maps/dir/?*', async route => {
        mapRequests.push(new URL(route.request().url()))
        await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Điểm lấy thử nghiệm</h1>' })
      })
      await gpsStatus(page, 'Chưa chia sẻ vị trí')
      await noOverflow(page)
      assert.deepEqual(mapRequests, [])
      const [map] = await Promise.all([
        page.waitForEvent('popup'),
        page.getByRole('link', { name: 'Chỉ đường đến điểm lấy', exact: true }).click(),
      ])
      await map.getByText('Điểm lấy thử nghiệm').waitFor()
      assert.equal(mapRequests.length, 1)
      assert.equal(mapRequests[0].searchParams.get('destination'), `${shipmentFixture.pickupLocation.lat},${shipmentFixture.pickupLocation.lng}`)
      assert.equal(shipmentRequests.some(request => request.method === 'POST'), false)
      assert.deepEqual(sent, [])
    } finally { await context.close() }
  })
  await check('Driver views embedded directions at 320px while GPS continues sharing', async () => {
    const { page, context, sent } = await reviewPage({ width: 320, query: '?automatic=1&detail=1', shipmentMode: 'picked',
      geolocation: { latitude: 10.762622, longitude: 106.660172, accuracy: 10 }, permissions: ['geolocation'] })
    try {
      const mapRequests = []
      await context.route('https://www.google.com/maps/embed/v1/directions?*', async route => {
        mapRequests.push(new URL(route.request().url()))
        await route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<h1>Tuyến thử nghiệm</h1>' })
      })
      await gpsStatus(page, 'Đang chia sẻ vị trí')
      await eventually(() => assert.equal(sent.length, 1))
      assert.deepEqual(mapRequests, [])
      await page.getByRole('button', { name: 'Xem đường đến điểm giao', exact: true }).click()
      await page.frameLocator('iframe[title="Google Maps chỉ đường đến điểm giao"]').getByText('Tuyến thử nghiệm').waitFor()
      await noOverflow(page)
      assert.equal(mapRequests.length, 1)
      assert.equal(mapRequests[0].searchParams.get('origin'), '10.762622,106.660172')
      assert.equal(mapRequests[0].searchParams.get('destination'), `${shipmentFixture.dropoffLocation.lat},${shipmentFixture.dropoffLocation.lng}`)
      await context.setGeolocation({ latitude: 10.77, longitude: 106.66, accuracy: 10 })
      await page.clock.runFor(8000)
      await eventually(() => assert.equal(sent.length, 2))
      assert.equal(sent[1].lat, 10.77)
      assert.equal(mapRequests.length, 1)
      assert.equal(context.pages().length, 1)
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
  assert.deepEqual(externalRequests, [], 'unexpected external requests')
  const sourceRevision = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: repo, encoding: 'utf8' }).trim()
  const sourceFiles = ['apps/web/src/features/driver/DriverPlaceholderPage.tsx', 'apps/web/src/features/driver/GpsEmitter.tsx',
    'apps/web/src/features/driver/DriverGpsPreview.tsx', 'apps/web/src/features/driver/DriverGpsSession.tsx',
    'apps/web/src/features/driver/gps-sampling.ts',
    'apps/web/src/features/driver/gps-delivery.ts', 'apps/web/src/features/driver/gps-sample.ts',
    'apps/web/src/features/driver/driver.css', 'apps/web/src/layouts/DriverLayout.tsx',
    'apps/web/src/components/ui/Icon.tsx', 'apps/web/src/features/auth/SessionControls.tsx',
    'apps/web/src/api/client.ts', 'apps/web/src/api/endpoints/locations.ts', 'apps/web/src/api/endpoints/driver-avatar.ts',
    'apps/web/scripts/verify-driver-dashboard.mjs',
    'apps/web/src/features/driver/DriverShipments.tsx', 'apps/web/src/features/driver/DriverShipmentDetailPage.tsx',
    'apps/web/src/features/driver/DriverToday.tsx', 'apps/web/src/features/driver/DriverDeliveryDirections.tsx',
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
