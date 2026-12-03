import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, useLocation, useNavigate } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import App from './App'
import { shipmentFixture } from './features/customer/shipment-fixture'

const auth = vi.hoisted(() => ({ role: 'CUSTOMER', signedIn: true }))
vi.mock('./features/auth/useAuth', () => ({ useAuth: () => ({ loading: false, error: null,
  user: auth.signedIn ? { id: 'customer-a', role: auth.role, displayName: 'Phương Em', email: 'pe@example.invalid' } : null,
  login: vi.fn(), logout: vi.fn() }) }))
vi.mock('./features/auth/StartupExperience', () => ({ StartupExperience: ({ children }: { children: ReactNode }) => children }))
vi.mock('./api/endpoints/shipments', () => ({ getShipments: async () => ({ data: [], pagination: { limit: 20, hasMore: false, nextCursor: null } }),
  getShipmentById: () => new Promise(() => {}) }))
vi.mock('./api/endpoints/notifications', () => ({ getNotifications: async () => ({ data: [], pagination: { limit: 20, hasMore: false, nextCursor: null } }) }))
vi.mock('./api/endpoints/customer-account', () => ({
  getCustomerSettings: async () => ({ fullName: 'Phương Em', email: 'pe@example.invalid', phone: null, companyName: null,
    createdAt: '2026-01-02T00:00:00.000Z', shipmentCount: 0, avatarVersion: null }),
  getCustomerDefaultAddress: async () => null, getCustomerAvatar: vi.fn(), updateCustomerSettings: vi.fn(),
  saveCustomerDefaultAddress: vi.fn(), deleteCustomerDefaultAddress: vi.fn(), uploadCustomerAvatar: vi.fn(), deleteCustomerAvatar: vi.fn(),
}))
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); auth.signedIn = true; auth.role = 'CUSTOMER'
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })
function Probe() {
  const location = useLocation(), navigate = useNavigate()
  return <><p data-location>{location.pathname + location.search}</p><button onClick={() => navigate(-1)}>Quay lại</button></>
}
async function mount(path: string, previous?: string) {
  await act(async () => root.render(<MemoryRouter initialEntries={previous ? [previous, path] : [path]}><App /><Probe /></MemoryRouter>))
}

it.each(['/customer', '/customer/create', '/customer/shipments', '/customer/shipments/' + shipmentFixture.id,
  '/customer/notifications', '/customer/profile', '/customer/addresses'])(
  'keeps one Customer layout and exactly three navigation tabs on %s', async path => {
    await mount(path)
    expect(node.querySelectorAll('.customer-layout')).toHaveLength(1)
    expect(node.querySelectorAll('header')).toHaveLength(1)
    expect(node.querySelectorAll('.customer-main-content')).toHaveLength(1)
    expect([...node.querySelectorAll('.pf-home-nav a')].map(link => link.getAttribute('href')))
      .toEqual(['/customer', '/customer/shipments', '/customer/notifications'])
    expect(node.querySelector('.customer-layout')?.getAttribute('data-theme')).toBe('light')
    expect(node.querySelector('.customer-account-avatar')?.textContent).toBe('PE')
    expect(node.querySelector('.customer-account-panel a[href="/customer/addresses"]')).toBeNull()
  })

it('replaces the removed standalone address page with personal profile', async () => {
  await mount('/customer/addresses', '/customer/shipments')
  expect(node.querySelector('[data-location]')?.textContent).toBe('/customer/profile')
  expect(node.querySelector('.customer-profile-workspace')).not.toBeNull()
  expect(node.querySelector('.page-title')?.textContent).not.toBe('Sổ địa chỉ mặc định')
  await act(async () => node.querySelector<HTMLButtonElement>('[data-location] + button')!.click())
  expect(node.querySelector('[data-location]')?.textContent).toBe('/customer/shipments')
})

it('redirects history with its filters and replaces the obsolete browser-history entry', async () => {
  await mount('/customer/history?status=DELIVERED&trackingNumber=PF20261018ABC234', '/customer/profile')
  expect(node.querySelector('[data-location]')?.textContent).toBe('/customer/shipments?status=DELIVERED&trackingNumber=PF20261018ABC234')
  expect(node.querySelector('.pf-home-nav [aria-current=page]')?.textContent).toBe('Đơn hàng')
  await act(async () => node.querySelector<HTMLButtonElement>('[data-location] + button')!.click())
  expect(node.querySelector('[data-location]')?.textContent).toBe('/customer/profile')
})

it('keeps the Customer portal protected for signed-out and wrong-role visitors', async () => {
  auth.signedIn = false; await mount('/customer/addresses')
  expect(node.querySelector('[data-location]')?.textContent).toBe('/login')
  expect(node.querySelector('.customer-layout')).toBeNull()
  auth.signedIn = true; auth.role = 'DRIVER'
  await act(async () => root.render(<p>Đổi tài khoản</p>))
  await mount('/customer/profile')
  expect(node.textContent).toContain('Không có quyền truy cập')
  expect(node.querySelector('.customer-layout')).toBeNull()
})
