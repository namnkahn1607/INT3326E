import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { getDriverAvatar } from '../../api/endpoints/driver-avatar'
import { getDriverProfile } from '../../api/endpoints/driver-profile'
import { getAvatarReview, getDriverTrustConfig, getTrustAvatarImage } from '../../api/endpoints/driver-trust'
import { AuthContext, type UserProfile } from '../auth/context'
import { DriverProfile } from './DriverProfile'

const sdk = vi.hoisted(() => ({ credential: vi.fn(), reauthenticate: vi.fn(), verifyEmail: vi.fn(), updatePassword: vi.fn(),
  auth: { currentUser: null as { uid: string; email: string; providerData: { providerId: string }[] } | null },
}))
vi.mock('firebase/auth', () => ({
  EmailAuthProvider: { PROVIDER_ID: 'password', credential: sdk.credential },
  reauthenticateWithCredential: sdk.reauthenticate,
  verifyBeforeUpdateEmail: sdk.verifyEmail,
  updatePassword: sdk.updatePassword,
}))
vi.mock('../auth/firebase', () => ({ getClientAuth: () => sdk.auth }))

vi.mock('../../api/endpoints/driver-avatar', () => ({
  getDriverAvatar: vi.fn(),
  replaceDriverAvatar: vi.fn(),
}))

vi.mock('../../api/endpoints/driver-profile', () => ({
  getDriverProfile: vi.fn(),
}))

vi.mock('../../api/endpoints/driver-trust', async original => ({
  ...await original<object>(),
  getDriverTrustConfig: vi.fn(),
  getAvatarReview: vi.fn(),
  getTrustAvatarImage: vi.fn(),
}))

const driver: UserProfile = {
  id: 'driver-uid',
  displayName: '',
  email: 'parcelflow.driver@example.com',
  role: 'DRIVER',
}

let root: Root
let node: HTMLDivElement
const originalDialogMethods = ['showModal', 'close'].map(name => [name, Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, name)] as const)

beforeAll(() => {
  for (const [name] of originalDialogMethods) {
    Object.defineProperty(HTMLDialogElement.prototype, name, {
      configurable: true, value(this: HTMLDialogElement) { this.open = name === 'showModal' },
    })
  }
})

afterAll(() => {
  for (const [name, descriptor] of originalDialogMethods) {
    if (descriptor) Object.defineProperty(HTMLDialogElement.prototype, name, descriptor)
    else Reflect.deleteProperty(HTMLDialogElement.prototype, name)
  }
})

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(getDriverAvatar).mockRejectedValue(new ApiError(404, 'RESOURCE_NOT_FOUND'))
  vi.mocked(getDriverProfile).mockRejectedValue(new ApiError(404, 'RESOURCE_NOT_FOUND'))
  vi.mocked(getDriverTrustConfig).mockResolvedValue({ enabled: false })
  sdk.auth.currentUser = { uid: driver.id, email: driver.email, providerData: [{ providerId: 'password' }] }
  node = document.createElement('div')
  document.body.append(node)
  root = createRoot(node)
})

afterEach(async () => {
  await act(async () => root.unmount())
  node.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

async function renderProfile(user: UserProfile = driver) {
  await act(async () => {
    root.render(
      <StrictMode>
        <AuthContext.Provider value={{ user, token: 'token', loading: false, error: null, login: vi.fn(), logout: vi.fn(), refresh: vi.fn() }}>
          <MemoryRouter initialEntries={['/driver?view=profile']}>
            <Routes>
              <Route path="/driver" element={<DriverProfile user={user} />} />
            </Routes>
          </MemoryRouter>
        </AuthContext.Provider>
      </StrictMode>,
    )
  })
}

async function openSecurityDialog(label: string) {
  const trigger = [...node.querySelectorAll<HTMLButtonElement>('button[aria-haspopup="dialog"]')]
    .find(button => button.querySelector('strong')?.textContent === label)!
  await act(async () => trigger.click())
  return { trigger, dialog: node.querySelector<HTMLDialogElement>('dialog[open]')! }
}

function fill(dialog: HTMLDialogElement, values: Record<string, string>) {
  for (const [name, value] of Object.entries(values)) dialog.querySelector<HTMLInputElement>(`input[name="${name}"]`)!.value = value
}

async function submit(dialog: HTMLDialogElement) {
  await act(async () => dialog.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
}

describe('DriverProfile', () => {
  it('renders the avatar-review workflow without direct-upload button when driver trust is enabled', async () => {
    vi.mocked(getDriverTrustConfig).mockResolvedValue({ enabled: true })
    vi.mocked(getAvatarReview).mockResolvedValue({ approved: null, pending: null, latest: null })
    vi.mocked(getTrustAvatarImage).mockResolvedValue(new Blob(['avatar'], { type: 'image/webp' }))

    await renderProfile()

    const profile = node.querySelector('#driver-profile')!
    expect(profile.querySelector('.driver-role-badge')?.textContent).toBe('Tài xế')
    expect(profile.querySelector('.trust-avatar-panel')?.textContent).toContain('Duyệt ảnh đại diện')
    expect(profile.querySelector('.trust-status')?.textContent).toBe('Chờ gửi ảnh')
    expect(profile.textContent).not.toContain('Đổi ảnh đại diện')
    expect(profile.querySelector('a[href="/driver?view=history"]')).toBeNull()
    expect(profile.querySelector('.auth-session button')?.textContent).toBe('Đăng xuất')
  })

  it('keeps the direct-upload fallback when driver trust is disabled', async () => {
    vi.mocked(getDriverTrustConfig).mockResolvedValue({ enabled: false })

    await renderProfile()

    const profile = node.querySelector('#driver-profile')!
    expect(profile.querySelector('.trust-avatar-panel')).toBeNull()
    expect(profile.querySelector('.driver-profile-upload button')?.textContent).toContain('Đổi ảnh đại diện')
    expect(profile.querySelector('a[href="/driver?view=history"]')).toBeNull()
  })

  it('reauthenticates before emailing the new address and keeps the current address until verification', async () => {
    await renderProfile()
    const { dialog, trigger } = await openSecurityDialog('Đổi email')
    expect(document.activeElement).toBe(dialog.querySelector('[name="currentPassword"]'))
    sdk.credential.mockReturnValue('password-credential')
    let finish: () => void = () => {}
    sdk.verifyEmail.mockReturnValue(new Promise<void>(resolve => { finish = resolve }))

    fill(dialog, { currentPassword: 'current-secret', email: ' next@example.test ' })
    await submit(dialog)
    await submit(dialog)
    expect(sdk.credential).toHaveBeenCalledWith(driver.email, 'current-secret')
    expect(sdk.reauthenticate).toHaveBeenCalledWith(sdk.auth.currentUser, 'password-credential')
    expect(sdk.reauthenticate).toHaveBeenCalledBefore(sdk.verifyEmail)
    expect(sdk.verifyEmail).toHaveBeenCalledTimes(1)
    expect(sdk.verifyEmail).toHaveBeenCalledWith(sdk.auth.currentUser, 'next@example.test')
    expect(dialog.querySelector<HTMLButtonElement>('[type="submit"]')?.disabled).toBe(true)

    await act(async () => finish())
    expect(node.querySelector('dialog')).toBeNull()
    expect(document.activeElement).toBe(trigger)
    expect(node.querySelector('.driver-profile-name-row')?.textContent).toContain(driver.email)
    expect(node.querySelector('.driver-security-notice')?.textContent).toContain('Đã gửi liên kết đến next@example.test')
  })

  it('validates the password confirmation and lets the driver retry a wrong current password', async () => {
    await renderProfile()
    const { dialog } = await openSecurityDialog('Đổi mật khẩu')
    fill(dialog, { currentPassword: 'wrong-secret', newPassword: 'next-secret', confirmation: 'typo-secret' })
    await submit(dialog)
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('Mật khẩu xác nhận chưa khớp.')
    expect(sdk.reauthenticate).not.toHaveBeenCalled()

    sdk.reauthenticate.mockRejectedValueOnce({ code: 'auth/invalid-credential', message: 'Private SDK detail' })
    fill(dialog, { confirmation: 'next-secret' })
    await submit(dialog)
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('Mật khẩu hiện tại chưa đúng.')
    expect(sdk.updatePassword).not.toHaveBeenCalled()

    fill(dialog, { currentPassword: 'right-secret' })
    await submit(dialog)
    expect(sdk.reauthenticate).toHaveBeenCalledBefore(sdk.updatePassword)
    expect(sdk.updatePassword).toHaveBeenCalledWith(sdk.auth.currentUser, 'next-secret')
    expect(node.querySelector('.driver-security-notice')?.textContent).toContain('Đã đổi mật khẩu.')
    expect(node.querySelector('dialog')).toBeNull()
  })

  it('blocks duplicate email and stops the change if the Firebase account switches mid-request', async () => {
    await renderProfile()
    const { dialog } = await openSecurityDialog('Đổi email')
    fill(dialog, { currentPassword: 'current-secret', email: driver.email.toUpperCase() })
    await submit(dialog)
    expect(dialog.querySelector('[role="alert"]')?.textContent).toBe('Email mới cần khác email hiện tại.')
    expect(sdk.reauthenticate).not.toHaveBeenCalled()

    sdk.reauthenticate.mockImplementation(async () => { sdk.auth.currentUser = null })
    fill(dialog, { email: 'next@example.test' })
    await submit(dialog)
    expect(dialog.querySelector('[role="alert"]')?.textContent).toContain('Phiên đăng nhập đã thay đổi.')
    expect(sdk.verifyEmail).not.toHaveBeenCalled()
    expect(sdk.updatePassword).not.toHaveBeenCalled()
  })

  it('displays the driver full name, formatted phone number, email, and joined date from the profile API', async () => {
    vi.mocked(getDriverProfile).mockResolvedValue({
      id: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      fullName: 'Nguyễn Văn An',
      email: driver.email,
      phone: '0901234567',
      createdAt: '2026-12-01T08:00:00.000Z',
    })

    await renderProfile()

    const profile = node.querySelector('#driver-profile')!
    expect(profile.querySelector('.driver-profile-name-row h2')?.textContent).toBe('Nguyễn Văn An')
    expect(profile.querySelector('.driver-profile-photo')?.textContent).toBe('NV')
    expect(profile.querySelector('.driver-profile-caption')?.textContent).toMatch(/Tham gia (12\/2026|tháng 12, 2026)/)
    const info = profile.querySelector('.driver-profile-info-list')!
    expect(info.textContent).toContain('Họ và tên')
    expect(info.textContent).toContain('Nguyễn Văn An')
    expect(info.textContent).toContain('Số điện thoại')
    expect(info.textContent).toContain('0901 234 567')
    expect(info.textContent).toContain(driver.email)
  })

  it('shows a muted fallback when the driver has no saved phone number', async () => {
    vi.mocked(getDriverProfile).mockResolvedValue({
      id: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      fullName: 'Trần Bình',
      email: driver.email,
      phone: null,
      createdAt: '2026-12-01T08:00:00.000Z',
    })

    await renderProfile()

    const info = node.querySelector('.driver-profile-info-list')!
    expect(info.textContent).toContain('Trần Bình')
    expect(info.textContent).toContain('Chưa cập nhật')
  })
})
