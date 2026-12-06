import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { CustomerProfilePage } from './CustomerProfilePage'
import { CustomerIdentityProvider } from './CustomerIdentityProvider'
import type { CustomerSettings } from '../../api/endpoints/customer-account'
import type { ShipmentAddressValue } from './ShipmentAddressModal'
import { ApiError } from '../../api/client'

const api = vi.hoisted(() => ({ settings: vi.fn(), address: vi.fn(), save: vi.fn(), saveAddress: vi.fn(), deleteAddress: vi.fn(),
  avatar: vi.fn(), upload: vi.fn(), removeAvatar: vi.fn(), password: vi.fn(), id: 'customer-a', verifiedPhone: null as string | null,
  onSave: undefined as undefined | ((value: ShipmentAddressValue) => void) }))
vi.mock('../auth/useAuth', () => ({ useAuth: () => ({ user: { id: api.id, displayName: 'parcelflow.customer' } }) }))
vi.mock('../../api/endpoints/customer-account', () => ({ getCustomerSettings: api.settings, getCustomerDefaultAddress: api.address,
  updateCustomerSettings: api.save, saveCustomerDefaultAddress: api.saveAddress, deleteCustomerDefaultAddress: api.deleteAddress,
  getCustomerAvatar: api.avatar, uploadCustomerAvatar: api.upload, deleteCustomerAvatar: api.removeAvatar }))
vi.mock('./customer-security', () => ({ customerSecurityInfo: () => ({ canChangePassword: true, emailVerified: true, verifiedPhone: api.verifiedPhone }), changeCustomerPassword: api.password }))
vi.mock('./ShipmentAddressModal', () => ({ ShipmentAddressModal: ({ onSave, saveError }: { onSave: (value: ShipmentAddressValue) => void; saveError: string | null }) => {
  api.onSave = onSave; return <div data-address-dialog>{saveError && <p role="alert">{saveError}</p>}</div>
} }))
const profile: CustomerSettings = { fullName: 'Nguyễn Minh Anh', email: 'minhanh@example.test', phone: '0987654321', companyName: 'PE Studio Hà Nội',
  createdAt: '2026-01-02T00:00:00.000Z', shipmentCount: 7, avatarVersion: null }
const address: ShipmentAddressValue = { street: '144 Xuân Thủy', area: 'Cầu Giấy, Hà Nội', details: '', point: { lat: 21.03, lng: 105.78 }, divisions: null }
let root: Root, node: HTMLDivElement
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); api.id = 'customer-a'; api.verifiedPhone = null
  api.settings.mockResolvedValue(profile); api.address.mockResolvedValue(address); api.save.mockImplementation(async patch => ({ ...profile, ...patch }))
  api.saveAddress.mockResolvedValue(address); api.upload.mockResolvedValue('00000000-0000-4000-8000-000000000001'); api.avatar.mockResolvedValue(new Blob(['webp'], { type: 'image/webp' }))
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })
async function mount() { await act(async () => root.render(<MemoryRouter><CustomerIdentityProvider key={api.id}><CustomerProfilePage /></CustomerIdentityProvider></MemoryRouter>)) }
async function fill(name: string, value: string) {
  await act(async () => {
    const input = node.querySelector<HTMLInputElement>('#' + name)!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value); input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
const button = (text: string) => [...node.querySelectorAll<HTMLButtonElement>('button')].find(item => item.textContent === text)!
async function click(text: string) { await act(async () => button(text).click()) }
async function submit() { await act(async () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))) }
it('loads real profile/statistics in two cards with only two settings tabs and a read-only email', async () => {
  await mount()
  expect(node.querySelector('h1')?.className).toBe('sr-only')
  expect(node.querySelectorAll('[role=tab]')).toHaveLength(2)
  expect([...node.querySelectorAll('[role=tab]')].map(tab => tab.textContent)).toEqual(['Thông tin cá nhân', 'Đổi mật khẩu & Bảo mật'])
  expect(node.querySelector<HTMLInputElement>('#profile-email')!.readOnly).toBe(true)
  expect(node.querySelector('.profile-account-stats')?.textContent).toContain('7 Đơn đã gửi')
  expect(node.querySelector('.profile-account-stats')?.textContent).toContain('2026')
  expect(node.querySelector('.profile-verified')).toBeNull()
  expect(button('Lưu thay đổi').disabled).toBe(true)
  expect(node.textContent).not.toContain('Quay lại tổng quan')
})
it('shows phone verification only when the Firebase-verified phone matches the saved contact', async () => {
  api.verifiedPhone = '+84987654321'; await mount()
  expect(node.querySelector('.profile-verified')?.textContent).toContain('Đã xác thực')
})
it('persists edited values and confirms after the response; failed saves retain the draft', async () => {
  await mount(); await fill('profile-fullName', 'Phương Em'); await fill('profile-companyName', 'PE Studio')
  expect(button('Lưu thay đổi').disabled).toBe(false); await submit()
  expect(api.save).toHaveBeenCalledWith({ fullName: 'Phương Em', phone: '0987654321', companyName: 'PE Studio' }, expect.any(AbortSignal))
  expect(node.querySelector('[role=status]')?.textContent).toContain('Đã lưu thay đổi')
  expect(node.querySelector('.profile-summary-person h2')?.textContent).toBe('Phương Em')
  expect(button('Lưu thay đổi').disabled).toBe(true)
  api.save.mockRejectedValue(new Error('offline')); await fill('profile-fullName', 'Tên chưa lưu'); await submit()
  expect(node.querySelector<HTMLInputElement>('#profile-fullName')!.value).toBe('Tên chưa lưu')
  expect(node.querySelector('[role=alert]')?.textContent).toContain('Chưa lưu được')
  expect(node.querySelector('.profile-summary-person h2')?.textContent).toBe('Phương Em')
})
it('validates before sending, blocks duplicate save and discards an old account response', async () => {
  await mount(); await fill('profile-phone', 'abc'); await submit(); expect(api.save).not.toHaveBeenCalled()
  await fill('profile-phone', '0987654321'); await fill('profile-fullName', 'Phương Em')
  let finish!: (value: CustomerSettings) => void
  api.save.mockImplementation(() => new Promise(resolve => { finish = resolve }))
  await act(async () => { node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })); node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  expect(api.save).toHaveBeenCalledTimes(1); const signal = api.save.mock.calls[0][1] as AbortSignal
  api.id = 'customer-b'; api.settings.mockResolvedValue({ ...profile, fullName: 'Khách khác' }); await mount()
  expect(signal.aborted).toBe(true); await act(async () => finish({ ...profile, fullName: 'Tên cũ' }))
  expect(node.querySelector('.profile-summary-person h2')?.textContent).toBe('Khách khác')
})
it('edits address inline, persists map coordinates and keeps the dialog open on server failure', async () => {
  await mount(); await click('Quản lý địa chỉ')
  expect(node.querySelector('[data-address-dialog]')).not.toBeNull()
  const changed = { ...address, street: '1 Đại Cồ Việt', point: { lat: 21.01, lng: 105.84 } }
  api.saveAddress.mockRejectedValue(new Error('offline')); await act(async () => api.onSave!(changed))
  expect(node.querySelector('[data-address-dialog] [role=alert]')).not.toBeNull()
  expect(node.querySelector('.profile-address-preview')?.textContent).toContain('144 Xuân Thủy')
  api.saveAddress.mockResolvedValue(changed); await act(async () => api.onSave!(changed))
  expect(api.saveAddress).toHaveBeenLastCalledWith(changed, expect.any(AbortSignal))
  expect(node.querySelector('[data-address-dialog]')).toBeNull()
  expect(node.querySelector('.profile-address-preview')?.textContent).toContain('1 Đại Cồ Việt')
})
it('uploads an image through the API and rejects unsupported files before uploading', async () => {
  await mount()
  const input = node.querySelector<HTMLInputElement>('input[type=file]')!
  async function choose(file: File) {
    Object.defineProperty(input, 'files', { configurable: true, value: [file] })
    await act(async () => input.dispatchEvent(new Event('change', { bubbles: true })))
  }
  await choose(new File(['invalid'], 'avatar.svg', { type: 'image/svg+xml' })); expect(api.upload).not.toHaveBeenCalled()
  await choose(new File(['pixels'], 'avatar.png', { type: 'image/png' })); expect(api.upload).toHaveBeenCalledTimes(1)
  expect(api.avatar).toHaveBeenCalled(); expect(node.querySelector('[role=status]')?.textContent).toContain('Đã cập nhật ảnh')
})
it('supports keyboard tab navigation and password change with confirmation, without animating keyboard activation', async () => {
  await mount()
  await act(async () => node.querySelector('[role=tab]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })))
  expect(node.querySelector('[role=tab][aria-selected=true]')?.textContent).toBe('Đổi mật khẩu & Bảo mật')
  expect(node.querySelector('.profile-content-card--animate')).toBeNull()
  await fill('security-current', 'old-password'); await fill('security-next', 'new-password'); await fill('security-confirmation', 'different'); await submit()
  expect(api.password).not.toHaveBeenCalled()
  await fill('security-confirmation', 'new-password'); await submit()
  expect(api.password).toHaveBeenCalledWith('old-password', 'new-password')
  expect(node.querySelector('[role=status]')?.textContent).toContain('Đã đổi mật khẩu')
  expect(node.querySelector<HTMLInputElement>('#security-current')!.value).toBe('')
})
it('shows an honest loading/error state and recovers without fake profile values', async () => {
  api.settings.mockRejectedValue(new Error('offline')); await mount()
  expect(node.textContent).not.toContain('19 Đơn đã gửi'); expect(node.querySelector('[role=alert]')?.textContent).toContain('Chưa tải được hồ sơ')
  api.settings.mockResolvedValue(profile); await click('Thử lại')
  expect(node.querySelector('.profile-summary-person h2')?.textContent).toBe(profile.fullName)
})
it('keeps personal information editable when the independent address request fails, then retries only the address', async () => {
  api.address.mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE')); await mount()
  expect(node.querySelector<HTMLInputElement>('#profile-fullName')!.value).toBe(profile.fullName)
  expect(node.querySelector('.profile-load-error')).toBeNull()
  expect(node.querySelector('.profile-address-section [role=alert]')?.textContent).toContain('Chưa tải được địa chỉ')
  expect(node.textContent).not.toContain('Chưa có địa chỉ lấy hàng mặc định.')
  expect(button('Quản lý địa chỉ').disabled).toBe(true)
  await fill('profile-companyName', 'Tên mới'); expect(button('Lưu thay đổi').disabled).toBe(false)
  const count = api.settings.mock.calls.length
  await click('Tải lại địa chỉ')
  expect(api.settings).toHaveBeenCalledTimes(count)
  expect(node.querySelector('.profile-address-preview')?.textContent).toContain(address.street)
  expect(button('Quản lý địa chỉ').disabled).toBe(false)
})
it('shows the profile before a slow address response and aborts that response on account switch', async () => {
  api.address.mockImplementationOnce(() => new Promise(() => {})); await mount()
  expect(node.querySelector<HTMLInputElement>('#profile-email')!.value).toBe(profile.email)
  expect(node.querySelector('.profile-address-section [role=status]')?.textContent).toBe('Đang tải địa chỉ…')
  const signal = api.address.mock.calls[0][0] as AbortSignal
  api.id = 'customer-b'; await mount(); expect(signal.aborted).toBe(true)
})
it.each([[404, 'Tính năng hồ sơ chưa sẵn sàng'], [401, 'Phiên đăng nhập đã hết hạn']] as const)(
  'explains status %s without disguising missing API/session errors as a network problem', async (status, message) => {
    api.settings.mockRejectedValue(new ApiError(status, 'RESOURCE_NOT_FOUND')); await mount()
    expect(node.querySelector('.profile-load-error')?.textContent).toContain(message)
    expect(node.querySelector('.profile-load-error')?.textContent).not.toContain('Kiểm tra kết nối')
    expect(node.querySelector('.profile-summary-person h2')?.textContent).toBe('Tài khoản của bạn')
  })
