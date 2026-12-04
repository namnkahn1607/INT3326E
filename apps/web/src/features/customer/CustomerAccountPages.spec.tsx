import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CustomerProfilePage } from './CustomerProfilePage'
import { CustomerCreatePage } from './CustomerCreatePage'
import { defaultAddressKey, readDefaultAddress } from './customer-address'
import type { ShipmentAddressValue } from './ShipmentAddressModal'

const api = vi.hoisted(() => ({ id: 'customer-a', create: vi.fn(), defaultAddress: vi.fn(), value: null as ShipmentAddressValue | null,
  address: { street: '144 Xuân Thủy', area: 'Hà Nội', details: 'Cổng sau', point: { lat: 21, lng: 105 },
    divisions: { province: { code: 1, name: 'Hà Nội' }, district: { code: 5, name: 'Cầu Giấy' }, ward: { code: 160, name: 'Quan Hoa' } } } }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { id: api.id, displayName: 'Phương Em', email: 'pe@example.invalid' } }) }))
vi.mock('../../api/endpoints/shipments', () => ({ createShipment: api.create }))
vi.mock('../../api/endpoints/customer-account', () => ({
  getCustomerSettings: async () => ({ fullName: 'Phương Em', email: 'pe@example.invalid', phone: null, companyName: null,
    createdAt: '2026-01-02T00:00:00.000Z', shipmentCount: 0, avatarVersion: null }),
  getCustomerDefaultAddress: api.defaultAddress, getCustomerAvatar: vi.fn(), updateCustomerSettings: vi.fn(),
  saveCustomerDefaultAddress: vi.fn(), deleteCustomerDefaultAddress: vi.fn(), uploadCustomerAvatar: vi.fn(), deleteCustomerAvatar: vi.fn(),
}))
vi.mock('./ShipmentAddressModal', () => ({ ShipmentAddressModal: ({ value, onSave }: {
  value: ShipmentAddressValue; onSave: (value: ShipmentAddressValue) => void
}) => { api.value = value; return <button onClick={() => onSave(api.address)}>Lưu địa chỉ đã chọn</button> } }))
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); localStorage.clear(); api.id = 'customer-a'
  api.defaultAddress.mockResolvedValue(null)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); localStorage.clear(); vi.unstubAllGlobals() })
async function mount(view: ReactNode) {
  await act(async () => root.render(<MemoryRouter>{view}</MemoryRouter>))
}

it('shows the signed-in profile without exposing account IDs or role codes', async () => {
  await mount(<CustomerProfilePage />)
  expect(node.textContent).toContain('Phương Em'); expect(node.textContent).toContain('pe@example.invalid')
  expect(node.textContent).not.toMatch(/customer-a|CUSTOMER/)
})

it('prefills the server-saved pickup without changing legacy browser storage', async () => {
  api.defaultAddress.mockResolvedValue(api.address)
  localStorage.setItem(defaultAddressKey(api.id), JSON.stringify(api.address))
  expect(readDefaultAddress(api.id)?.point).toEqual({ lat: 21, lng: 105 })
  await mount(<CustomerCreatePage />)
  expect(node.querySelector('#shipment-pickupLocation')?.getAttribute('title')).toBe('Cổng sau, 144 Xuân Thủy, Hà Nội')
  await act(async () => node.querySelector<HTMLButtonElement>('#shipment-pickupLocation')!.click())
  expect(api.value?.point).toEqual({ lat: 21, lng: 105 })
  expect(api.value?.divisions).toEqual(api.address.divisions)
  expect(node.querySelector('#shipment-dropoffLocation')?.getAttribute('title')).toBeNull()
  expect(api.create).not.toHaveBeenCalled()
})

it('isolates server prefill by account without editing or deleting legacy addresses', async () => {
  localStorage.setItem(defaultAddressKey('customer-b'), JSON.stringify({ ...api.address, street: '1 Đại Cồ Việt' }))
  await mount(<CustomerCreatePage />)
  expect(readDefaultAddress('customer-a')).toBeNull()
  expect(readDefaultAddress('customer-b')?.street).toBe('1 Đại Cồ Việt')
  api.defaultAddress.mockResolvedValue(readDefaultAddress('customer-b'))
  api.id = 'customer-b'; await mount(<CustomerCreatePage />)
  expect(node.querySelector('#shipment-pickupLocation')?.getAttribute('title')).toContain('1 Đại Cồ Việt')
  expect(readDefaultAddress('customer-b')?.street).toBe('1 Đại Cồ Việt')
})

it.each(['invalid-json', '{"street":"144 Xuân Thủy","area":"Hà Nội","details":"","point":{"lat":91,"lng":105}}'])(
  'ignores invalid saved addresses (%s)', value => {
    localStorage.setItem(defaultAddressKey(api.id), value)
    expect(readDefaultAddress(api.id)).toBeNull()
  })
