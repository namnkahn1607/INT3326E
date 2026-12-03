import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CustomerAddressesPage } from './CustomerAddressesPage'
import { CustomerProfilePage } from './CustomerProfilePage'
import { CustomerCreatePage } from './CustomerCreatePage'
import { defaultAddressKey, readDefaultAddress } from './customer-address'
import type { ShipmentAddressValue } from './ShipmentAddressModal'

const api = vi.hoisted(() => ({ id: 'customer-a', create: vi.fn(), value: null as ShipmentAddressValue | null,
  address: { street: '144 Xuân Thủy', area: 'Hà Nội', details: 'Cổng sau', point: { lat: 21, lng: 105 },
    divisions: { province: { code: 1, name: 'Hà Nội' }, district: { code: 5, name: 'Cầu Giấy' }, ward: { code: 160, name: 'Quan Hoa' } } } }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { id: api.id, displayName: 'Phương Em', email: 'pe@example.invalid' } }) }))
vi.mock('../../api/endpoints/shipments', () => ({ createShipment: api.create }))
vi.mock('../../api/endpoints/customer-account', () => ({
  getCustomerSettings: async () => ({ fullName: 'Phương Em', email: 'pe@example.invalid', phone: null, companyName: null,
    createdAt: '2026-01-02T00:00:00.000Z', shipmentCount: 0, avatarVersion: null }),
  getCustomerDefaultAddress: async () => null, getCustomerAvatar: vi.fn(), updateCustomerSettings: vi.fn(),
  saveCustomerDefaultAddress: vi.fn(), deleteCustomerDefaultAddress: vi.fn(), uploadCustomerAvatar: vi.fn(), deleteCustomerAvatar: vi.fn(),
}))
vi.mock('./ShipmentAddressModal', () => ({ ShipmentAddressModal: ({ value, onSave }: {
  value: ShipmentAddressValue; onSave: (value: ShipmentAddressValue) => void
}) => { api.value = value; return <button onClick={() => onSave(api.address)}>Lưu địa chỉ đã chọn</button> } }))
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); localStorage.clear(); api.id = 'customer-a'
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); localStorage.clear(); vi.unstubAllGlobals() })
async function mount(view = <CustomerAddressesPage />) {
  await act(async () => root.render(<MemoryRouter>{view}</MemoryRouter>))
}
async function click(text: string) {
  await act(async () => [...node.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === text)!.click())
}

it('shows the signed-in profile without exposing account IDs or role codes', async () => {
  await mount(<CustomerProfilePage />)
  expect(node.textContent).toContain('Phương Em'); expect(node.textContent).toContain('pe@example.invalid')
  expect(node.textContent).not.toMatch(/customer-a|CUSTOMER/)
})

it('saves a default pickup address, pre-fills Create and keeps it editable without submitting an order', async () => {
  await mount(); await click('Thêm địa chỉ'); await click('Lưu địa chỉ đã chọn')
  expect(node.textContent).toContain('Cổng sau, 144 Xuân Thủy, Hà Nội')
  expect(readDefaultAddress(api.id)?.point).toEqual({ lat: 21, lng: 105 })
  await mount(<CustomerCreatePage />)
  expect(node.querySelector('#shipment-pickupLocation')?.getAttribute('title')).toBe('Cổng sau, 144 Xuân Thủy, Hà Nội')
  await act(async () => node.querySelector<HTMLButtonElement>('#shipment-pickupLocation')!.click())
  expect(api.value?.point).toEqual({ lat: 21, lng: 105 })
  expect(api.value?.divisions).toEqual(api.address.divisions)
  expect(node.querySelector('#shipment-dropoffLocation')?.getAttribute('title')).toBeNull()
  expect(api.create).not.toHaveBeenCalled()
})

it('isolates saved addresses by account and deletes only the current account address', async () => {
  localStorage.setItem(defaultAddressKey('customer-b'), JSON.stringify({ ...api.address, street: '1 Đại Cồ Việt' }))
  await mount(); await click('Thêm địa chỉ'); await click('Lưu địa chỉ đã chọn')
  await click('Xóa địa chỉ')
  expect(readDefaultAddress('customer-a')).toBeNull()
  expect(readDefaultAddress('customer-b')?.street).toBe('1 Đại Cồ Việt')
  api.id = 'customer-b'; await mount()
  expect(node.textContent).toContain('1 Đại Cồ Việt')
  expect(node.textContent).not.toContain('144 Xuân Thủy')
})

it('does not claim success when browser storage refuses a write', async () => {
  await mount(); await click('Thêm địa chỉ')
  vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('Blocked', 'SecurityError') })
  await click('Lưu địa chỉ đã chọn')
  expect(node.querySelector('[role=alert]')?.textContent).toContain('Chưa lưu được thay đổi')
  expect(node.textContent).toContain('Chưa có địa chỉ mặc định')
})

it.each(['invalid-json', '{"street":"144 Xuân Thủy","area":"Hà Nội","details":"","point":{"lat":91,"lng":105}}'])(
  'ignores invalid saved addresses (%s)', value => {
    localStorage.setItem(defaultAddressKey(api.id), value)
    expect(readDefaultAddress(api.id)).toBeNull()
  })
