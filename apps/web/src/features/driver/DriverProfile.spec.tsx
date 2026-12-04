import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { getDriverAvatar } from '../../api/endpoints/driver-avatar'
import { getAvatarReview, getDriverTrustConfig, getTrustAvatarImage } from '../../api/endpoints/driver-trust'
import { AuthContext, type UserProfile } from '../auth/context'
import { DriverProfile } from './DriverProfile'

vi.mock('../../api/endpoints/driver-avatar', () => ({
  getDriverAvatar: vi.fn(),
  replaceDriverAvatar: vi.fn(),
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

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(getDriverAvatar).mockRejectedValue(new ApiError(404, 'RESOURCE_NOT_FOUND'))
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
    expect(profile.querySelector('a[href="/driver?view=history"]')?.textContent).toContain('Lịch sử đơn hàng')
    expect(profile.querySelector('.auth-session button')?.textContent).toBe('Đăng xuất')
  })

  it('keeps the direct-upload fallback when driver trust is disabled', async () => {
    vi.mocked(getDriverTrustConfig).mockResolvedValue({ enabled: false })

    await renderProfile()

    const profile = node.querySelector('#driver-profile')!
    expect(profile.querySelector('.trust-avatar-panel')).toBeNull()
    expect(profile.querySelector('.driver-profile-upload button')?.textContent).toContain('Đổi ảnh đại diện')
    expect(profile.querySelector('a[href="/driver?view=history"]')?.textContent).toContain('Lịch sử đơn hàng')
  })
})
