import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CustomerOverviewPage } from './CustomerOverviewPage'
import { CustomerHomeHeader } from './CustomerHomeHeader'
import { CustomerLayout } from '../../layouts/CustomerLayout'
import { shipmentFixture } from './shipment-fixture'

const api = vi.hoisted(() => ({ list: vi.fn(), copy: vi.fn(), userId: 'customer-a', fullName: 'Minh Anh' as string | undefined }))
vi.mock('../../api/endpoints/shipments', async original => ({ ...await original<object>(), getShipments: api.list }))
vi.mock('../../api/endpoints/customer-overview', () => ({ getCustomerOverview: api.list }))
vi.mock('../../api/endpoints/notifications', () => ({ getNotifications: async () => ({ data: [], pagination: { limit: 20, hasMore: false, nextCursor: null } }) }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { id: api.userId, displayName: 'parcelflow.customer', fullName: api.fullName }, logout: vi.fn() }) }))
let node: HTMLDivElement
let root: Root
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  api.list.mockReset(); api.copy.mockReset(); api.copy.mockResolvedValue(undefined); api.userId = 'customer-a'; api.fullName = 'Minh Anh'
  vi.stubGlobal('navigator', { clipboard: { writeText: api.copy } })
  localStorage.removeItem('parcelflow:customer-theme')
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks(); vi.useRealTimers(); localStorage.removeItem('parcelflow:customer-theme') })
function Target() { return <p data-testid="target">{useLocation().search}</p> }
async function mount() {
  await act(async () => root.render(<MemoryRouter initialEntries={['/customer']}><Routes>
    <Route path="/customer" element={<><CustomerHomeHeader /><CustomerOverviewPage /></>} />
    <Route path="/customer/shipments" element={<Target />} />
  </Routes></MemoryRouter>))
}
const page = (data: unknown[]) => ({ activeShipments: { data, limit: 1, hasMore: false } })

describe('Premium Customer home', () => {
  it('polls the active snapshot, pauses hidden pages and updates when visible again', async () => {
    vi.useFakeTimers()
    api.list.mockResolvedValue(page([{ ...shipmentFixture, status: 'PICKED_UP', driverId: shipmentFixture.customerId }]))
    await mount(); expect(api.list).toHaveBeenCalledTimes(1)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    await act(async () => vi.advanceTimersByTimeAsync(30000)); expect(api.list).toHaveBeenCalledTimes(1)
    api.list.mockResolvedValue(page([]))
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    await act(async () => document.dispatchEvent(new Event('visibilitychange')))
    expect(api.list).toHaveBeenCalledTimes(2); expect(node.querySelector('.pf-shipment-id')).toBeNull()
  })
  it.each([undefined, '', '   '])('greets the customer naturally when fullName is missing (%s)', async fullName => {
    api.fullName = fullName; api.list.mockResolvedValue(page([])); await mount()
    expect(node.querySelector('h1')?.textContent).toBe('Xin chào, bạn')
  })

  it('uses the Vietnamese hero and search copy without changing the order read or create destination', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    expect(node.querySelector('.pf-promo-copy.is-active .pf-eyebrow')?.textContent).toBe('NHANH CHÓNG · AN TOÀN · TIN CẬY')
    expect(node.querySelector('.pf-promo-copy.is-active h2')?.textContent).toBe('Giao trọn niềm tin tới tận tay người nhận.')
    expect(node.querySelector('.pf-promo-copy.is-active')?.textContent).toContain('Từ nội thành đến liên tỉnh, theo dõi hành trình minh bạch từng chặng.')
    expect(node.querySelector('.pf-promo-copy.is-active a')?.getAttribute('href')).toBe('/customer/create')
    expect(node.querySelector('input[name=trackingNumber]')?.getAttribute('placeholder')).toBe('Nhập mã vận đơn, tên hoặc SĐT người nhận...')
    expect(api.list).toHaveBeenCalledWith({ activeLimit: 1 }, expect.any(AbortSignal))
  })

  it('copies the exact displayed tracking number and confirms only after clipboard success', async () => {
    vi.useFakeTimers(); api.list.mockResolvedValue(page([shipmentFixture])); await mount()
    const button = node.querySelector<HTMLButtonElement>('.pf-copy-button')!
    await act(async () => button.click())
    expect(api.copy).toHaveBeenCalledWith(shipmentFixture.trackingNumber)
    expect(node.querySelector('.pf-copy-feedback[role=status]')?.textContent).toBe('Đã sao chép mã vận đơn')
    expect(node.querySelector('.pf-shipment-card-footer .pf-scope-note')?.textContent).toBe('Hiển thị đơn gần nhất · Vị trí tài xế cập nhật khi bắt đầu giao')
    expect(node.querySelector('.pf-shipment-detail')?.textContent).toBe('Xem chi tiết đơn hàng')
    expect(node.querySelector('.pf-shipment-detail')?.getAttribute('href')).toBe('/customer/shipments/' + shipmentFixture.id)
    await act(async () => vi.advanceTimersByTimeAsync(3500))
    expect(node.querySelector('.pf-copy-feedback')).toBeNull()
    expect(api.list).toHaveBeenCalledTimes(1)
  })

  it('keeps the code available and reports clipboard permission failure without a success claim', async () => {
    api.copy.mockRejectedValue(new Error('denied')); api.list.mockResolvedValue(page([shipmentFixture])); await mount()
    await act(async () => node.querySelector<HTMLButtonElement>('.pf-copy-button')!.click())
    expect(node.querySelector('.pf-copy-feedback[role=alert]')?.textContent).toContain('Chưa sao chép được')
    expect(node.querySelector('.pf-shipment-id')?.textContent).toContain(shipmentFixture.trackingNumber)
    expect(node.textContent).not.toContain('Đã sao chép mã vận đơn')
  })

  it('blocks repeated copy while waiting and ignores clipboard completion after the account changes', async () => {
    let finish!: () => void
    api.copy.mockImplementation(() => new Promise<void>(resolve => { finish = resolve }))
    api.list.mockResolvedValue(page([shipmentFixture])); await mount()
    const button = node.querySelector<HTMLButtonElement>('.pf-copy-button')!
    await act(async () => { button.click(); button.click() })
    expect(api.copy).toHaveBeenCalledTimes(1)
    expect(button.disabled).toBe(true)
    api.userId = 'customer-b'; await mount()
    await act(async () => finish())
    expect(node.querySelector('.pf-copy-feedback')).toBeNull()
  })

  it('greets the signed-in user and shows only canonical shipment progress', async () => {
    api.list.mockResolvedValue(page([{ ...shipmentFixture, status: 'PICKED_UP', driverId: shipmentFixture.customerId, packageDescription: 'Electronics' }]))
    await mount()
    expect(node.querySelector('h1')!.textContent).toBe('Xin chào, Minh Anh')
    expect(node.querySelector('h1')!.textContent).not.toContain('parcelflow.customer')
    expect(node.textContent).not.toContain('Không gian giao nhận')
    expect(node.textContent).not.toContain('Không gian làm việc')
    expect(node.textContent).toContain('Giao trọn niềm tin tới tận tay người nhận.')
    expect(node.textContent).toContain(shipmentFixture.trackingNumber)
    expect(node.querySelector('[aria-current="step"]')!.textContent).toContain('Đang vận chuyển')
    expect(node.querySelector('.pf-home-nav a[aria-current="page"]')?.textContent).toBe('Tổng quan')
    expect(node.textContent).not.toContain('Out for delivery')
  })
  it('does not invent a shipment on empty or failed reads', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    expect(node.textContent).toContain('Chưa có đơn đang giao')
    expect(node.textContent).not.toContain('TRK782910')
    expect(node.querySelector('.pf-recent-orders')).toBeNull()
  })
  it('offers recovery when the shipment API is unavailable', async () => {
    api.list.mockRejectedValue(new Error('unavailable')); await mount()
    expect(node.querySelector('[role="alert"]')?.textContent).toContain('Chưa tải được đơn hàng')
    expect(node.querySelector('.pf-shipment-detail')?.getAttribute('href')).toBe('/customer/shipments')
    expect(node.querySelector('.pf-recent-orders')).toBeNull()
  })
  it('shows only the active shipment without a second orders list', async () => {
    const orders = Array.from({ length: 5 }, (_, index) => ({ ...shipmentFixture,
      id: shipmentFixture.id.slice(0, -1) + index, trackingNumber: 'PF20261018ABC23' + index, recipientName: 'Người nhận ' + index }))
    api.list.mockResolvedValue(page(orders)); await mount()
    expect(api.list).toHaveBeenCalledTimes(1)
    expect(node.querySelector('.pf-active-shipment')?.textContent).toContain(orders[0].trackingNumber)
    expect(node.querySelector('.pf-shipment-detail')?.getAttribute('href')).toBe('/customer/shipments/' + orders[0].id)
    expect(node.textContent).not.toContain(orders[1].trackingNumber)
    expect(node.textContent).not.toContain('Đơn hàng của bạn')
    expect(node.querySelector('.pf-recent-orders')).toBeNull()
  })
  it('clears overview orders on account change and ignores the previous account response', async () => {
    let finish!: (result: ReturnType<typeof page>) => void
    api.list.mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
      .mockResolvedValue(page([{ ...shipmentFixture, trackingNumber: 'PF20261018NEW234' }]))
    await mount()
    const signal = api.list.mock.calls[0][1] as AbortSignal
    api.userId = 'customer-b'; await mount()
    expect(signal.aborted).toBe(true)
    await act(async () => finish(page([{ ...shipmentFixture, trackingNumber: 'PF20261018OLD234' }])))
    expect(node.querySelector('.pf-active-shipment')?.textContent).toContain('PF20261018NEW234')
    expect(node.textContent).not.toContain('PF20261018OLD234')
  })
  it('carries the entered tracking number into the existing order list', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    await act(async () => {
      const input = node.querySelector<HTMLInputElement>('[name="trackingNumber"]')!
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, ' PF20261018ABC234 ')
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
    await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
    expect(node.querySelector('[data-testid="target"]')!.textContent).toBe('?trackingNumber=PF20261018ABC234')
  })
  it('keeps one search entry and removes the redundant quick-actions row', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    expect(node.querySelectorAll('form[aria-label="Tra cứu đơn hàng"]')).toHaveLength(1)
    expect(node.querySelectorAll('input[name="trackingNumber"]')).toHaveLength(1)
    expect(node.querySelector('.pf-quick-actions')).toBeNull()
    expect(node.querySelector('.pf-more-actions')).toBeNull()
    expect(node.querySelector('.pf-promo')).not.toBeNull()
    expect(node.querySelector('.pf-active-shipment')).not.toBeNull()
    expect(node.querySelector('.pf-home-nav a[href="/customer/shipments"]')).not.toBeNull()
  })
  it('opens all orders when the home search is submitted without a tracking number', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    await act(async () => node.querySelector<HTMLButtonElement>('.pf-track-form button')!.click())
    expect(node.querySelector('[data-testid="target"]')).not.toBeNull()
    expect(node.querySelector('[data-testid="target"]')?.textContent).toBe('')
  })
  it('aborts the active shipment request on unmount', async () => {
    api.list.mockReturnValue(new Promise(() => {})); await mount()
    const signal = api.list.mock.calls[0][1] as AbortSignal
    await act(async () => root.render(<p>Other route</p>))
    expect(signal.aborted).toBe(true)
  })

  it('cycles the banner in both directions and keeps inactive slides inert', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    const current = () => node.querySelector('.pf-promo-copy[aria-hidden="false"]')!
    expect(current().textContent).toContain('Giao trọn niềm tin tới tận tay người nhận.')
    expect(node.querySelectorAll('.pf-promo-copy[inert]')).toHaveLength(2)
    const next = node.querySelector<HTMLButtonElement>('button[aria-label="Nội dung tiếp theo"]')!
    const previous = node.querySelector<HTMLButtonElement>('button[aria-label="Nội dung trước"]')!
    await act(async () => next.click())
    expect(current().querySelector('a')?.getAttribute('href')).toBe('/customer/shipments')
    expect(node.querySelector('.pf-promo [role="status"]')?.textContent).toContain('2 / 3')
    await act(async () => previous.click())
    await act(async () => previous.click())
    expect(current().querySelector('a')?.getAttribute('href')).toBe('/customer/notifications')
    await act(async () => next.click())
    expect(current().querySelector('a')?.getAttribute('href')).toBe('/customer/create')
    expect(node.querySelectorAll('.pf-promo-copy[inert]')).toHaveLength(2)
  })

  it('selects a banner directly using dots with no transition for keyboard activation', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    const dots = node.querySelectorAll<HTMLButtonElement>('.pf-promo-dots button')
    await act(async () => dots[2].dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 })))
    expect(dots[2].getAttribute('aria-pressed')).toBe('true')
    expect(node.querySelector('.pf-promo--animated')).not.toBeNull()
    await act(async () => dots[1].click())
    expect(dots[1].getAttribute('aria-pressed')).toBe('true')
    expect(node.querySelectorAll('.pf-promo-dots [aria-pressed="true"]')).toHaveLength(1)
    expect(node.querySelector('.pf-promo--animated')).toBeNull()
  })

  it('uses an independent image slot for each banner slide', async () => {
    api.list.mockResolvedValue(page([])); await mount()
    const dots = node.querySelectorAll<HTMLButtonElement>('.pf-promo-dots button')
    expect(node.querySelector('.pf-promo-visual img')).not.toBeNull()
    await act(async () => dots[1].click())
    expect(node.querySelector('.pf-promo-visual img')).toBeNull()
    expect(node.querySelector('.pf-promo-visual [role="img"]')?.getAttribute('aria-label')).toBe('Quản lý bưu kiện')
    await act(async () => dots[2].click())
    expect(node.querySelector('.pf-promo-visual [role="img"]')?.getAttribute('aria-label')).toBe('Cập nhật giao hàng')
    await act(async () => dots[0].click())
    expect(node.querySelector('.pf-promo-visual img')).not.toBeNull()
  })
})

describe('Shared Customer navigation', () => {
  it.each([
    ['/customer', 'Tổng quan'],
    ['/customer/create', '+Tạo đơn mới'],
    ['/customer/shipments', 'Đơn hàng'],
    ['/customer/shipments/' + shipmentFixture.id, 'Đơn hàng'],
    ['/customer/profile', null],
    ['/customer/addresses', null],
    ['/customer/notifications', 'Thông báo'],
  ])('keeps the shared shell and selects only the current tab on %s', async (path, label) => {
    await act(async () => root.render(<MemoryRouter initialEntries={[path]}><Routes>
      <Route path="/customer/*" element={<CustomerLayout />} />
    </Routes></MemoryRouter>))
    expect(node.querySelector('.customer-layout--premium')).not.toBeNull()
    expect(node.querySelectorAll('header')).toHaveLength(1)
    expect(node.querySelectorAll('.pf-home-nav a')).toHaveLength(3)
    expect(node.querySelector('.pf-home-nav a[href="/customer/history"]')).toBeNull()
    expect(node.querySelectorAll('header a[href="/customer/create"]')).toHaveLength(1)
    expect(node.querySelector('.pf-home-nav a[href="/customer/create"]')).toBeNull()
    expect(node.querySelector('.pf-header-send')?.textContent).toBe('+Tạo đơn mới')
    expect(node.querySelector('.pf-home-header-actions')?.firstElementChild).toBe(node.querySelector('.pf-header-send'))
    const selected = node.querySelectorAll('.pf-home-nav [aria-current="page"], .pf-header-send[aria-current="page"]')
    expect(selected).toHaveLength(label ? 1 : 0)
    if (label) expect(selected[0].textContent).toBe(label)
    expect(node.querySelector('.dashboard-topbar-title')).toBeNull()
    expect(node.querySelector('.dashboard-sidebar')).toBeNull()
    expect(node.querySelector('header.customer-top-nav .pf-home-nav')).not.toBeNull()
    expect(node.querySelector('.customer-announcement')).toBeNull()
    expect(node.querySelector('.pf-home-footer')).not.toBeNull()
    expect(node.querySelectorAll('.pf-home-footer-services')).toHaveLength(['/customer', '/customer/profile'].includes(path) ? 1 : 0)
  })

  it('updates the active tab when following a navigation link', async () => {
    await act(async () => root.render(<MemoryRouter initialEntries={['/customer']}><CustomerHomeHeader /></MemoryRouter>))
    const link = node.querySelector<HTMLAnchorElement>('.pf-home-nav a[href="/customer/shipments"]')!
    await act(async () => link.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
    expect(node.querySelector('.pf-home-nav [aria-current="page"]')?.textContent).toBe('Đơn hàng')
    expect(node.querySelector('.dashboard-topbar-title')).toBeNull()
  })

  it('keeps account controls accessible and closes the menu on Escape or navigation', async () => {
    await act(async () => root.render(<MemoryRouter initialEntries={['/customer']}><CustomerHomeHeader /></MemoryRouter>))
    const menu = node.querySelector<HTMLDetailsElement>('.customer-account-menu')!
    const summary = menu.querySelector('summary')!
    expect(summary.getAttribute('aria-label')).toBe('Tài khoản')
    expect(menu.querySelector('button')?.textContent).toBe('Đăng xuất')
    expect([...menu.querySelectorAll('a')].map(link => link.textContent)).toEqual(['Hồ sơ cá nhân'])
    expect(menu.querySelector('.customer-account-chevron')?.textContent).toBe('▾')
    menu.open = true
    await act(async () => summary.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(menu.open).toBe(false)
    expect(document.activeElement).toBe(summary)
    menu.open = true
    await act(async () => node.querySelector<HTMLAnchorElement>('.pf-header-send')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
    expect(menu.open).toBe(false)
    expect(node.querySelector('.pf-header-send')?.getAttribute('aria-current')).toBe('page')
  })

  it('closes the account dropdown on outside press or focus leaving the menu', async () => {
    await act(async () => root.render(<MemoryRouter initialEntries={['/customer']}><CustomerHomeHeader /></MemoryRouter>))
    const menu = node.querySelector<HTMLDetailsElement>('.customer-account-menu')!
    menu.open = true
    await act(async () => node.querySelector('nav')!.dispatchEvent(new Event('pointerdown', { bubbles: true })))
    expect(menu.open).toBe(false)
    menu.open = true
    await act(async () => node.querySelector<HTMLAnchorElement>('.pf-header-send')!.focus())
    expect(menu.open).toBe(false)
  })

  it('opens create using the single header action without a duplicate tab', async () => {
    await act(async () => root.render(<MemoryRouter initialEntries={['/customer']}><CustomerHomeHeader /></MemoryRouter>))
    await act(async () => node.querySelector<HTMLAnchorElement>('.pf-header-send')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
    expect(node.querySelector('.pf-header-send')?.getAttribute('aria-current')).toBe('page')
    expect(node.querySelector('.pf-home-nav [aria-current="page"]')).toBeNull()
  })
})

describe('Customer ambient background', () => {
  async function mountShell() {
    api.list.mockResolvedValue(page([]))
    await act(async () => root.render(<MemoryRouter initialEntries={['/customer']}><Routes>
      <Route path="/customer" element={<CustomerLayout />}>
        <Route index element={<CustomerOverviewPage />} />
        <Route path="shipments" element={<p>Đơn hàng của tôi</p>} />
      </Route>
    </Routes></MemoryRouter>))
  }

  it('uses the same light design across routes and remounts even with an older dark preference', async () => {
    localStorage.setItem('parcelflow:customer-theme', 'dark')
    await mountShell()
    expect(node.querySelector('.customer-layout')?.getAttribute('data-theme')).toBe('light')
    expect(node.querySelector('.customer-theme-toggle')).toBeNull()
    await act(async () => node.querySelector<HTMLAnchorElement>('.pf-home-nav a[href="/customer/shipments"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
    expect(node.querySelector('.customer-layout')?.getAttribute('data-theme')).toBe('light')
    expect(node.querySelector('.customer-layout > .pf-customer-backdrop')).toBeNull()
    await act(async () => root.render(<p>Reload</p>))
    await mountShell()
    expect(node.querySelector('.customer-layout')?.getAttribute('data-theme')).toBe('light')
    expect(localStorage.getItem('parcelflow:customer-theme')).toBe('dark')
  })

  it('keeps the light shell usable when browser storage is unavailable', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
    await mountShell()
    expect(node.querySelector('.customer-layout')?.getAttribute('data-theme')).toBe('light')
    expect(node.querySelectorAll('.pf-home-nav a')).toHaveLength(3)
  })

  it('keeps decoration hidden from screen readers and lets the user pause and resume', async () => {
    await mountShell()
    expect(node.querySelector('.pf-customer-backdrop')?.getAttribute('aria-hidden')).toBe('true')
    expect(node.querySelector('.pf-backdrop-wash')).toBeNull()
    expect(node.querySelectorAll('.pf-backdrop-parcel')).toHaveLength(2)
    expect(node.querySelector('.pf-promo .pf-customer-backdrop')).toBeNull()
    expect(node.querySelectorAll('.pf-backdrop--edges .pf-backdrop-route--side')).toHaveLength(2)
    const button = node.querySelector<HTMLButtonElement>('.pf-background-toggle')!
    expect(button.getAttribute('aria-pressed')).toBe('false')
    await act(async () => button.click())
    expect(button.getAttribute('aria-pressed')).toBe('true')
    expect(node.querySelector('.customer-layout')?.getAttribute('data-background-paused')).toBe('true')
    await act(async () => button.click())
    expect(node.querySelector('.customer-layout')?.getAttribute('data-background-paused')).toBe('false')
  })

  it('preserves the pause choice while navigating within Customer', async () => {
    await mountShell()
    await act(async () => node.querySelector<HTMLButtonElement>('.pf-background-toggle')!.click())
    await act(async () => node.querySelector<HTMLAnchorElement>('.pf-home-nav a[href="/customer/shipments"]')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
    expect(node.querySelector('.pf-home-nav [aria-current="page"]')?.textContent).toBe('Đơn hàng')
    expect(node.querySelector('.pf-background-toggle')).toBeNull()
    await act(async () => node.querySelector<HTMLAnchorElement>('.dashboard-brand')!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0 })))
    expect(node.querySelector('.pf-background-toggle')?.getAttribute('aria-pressed')).toBe('true')
  })

  it('uses a static background when the system requests reduced motion', async () => {
    vi.stubGlobal('matchMedia', vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })))
    await mountShell()
    const button = node.querySelector<HTMLButtonElement>('.pf-background-toggle')!
    expect(button.disabled).toBe(true)
    expect(button.textContent).toContain('Nền tĩnh')
    expect(node.querySelector('.customer-layout')?.getAttribute('data-background-paused')).toBe('true')
  })
})
