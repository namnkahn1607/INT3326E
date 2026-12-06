import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { AuthProvider } from './AuthContext'
import { useAuth } from './useAuth'
import { driverSessionHeader, setDriverSessionOwner } from './driver-session-state'

type SessionUser = { uid: string; getIdToken: () => Promise<string>; photoURL?: string; displayName?: string }
type Change = (user: SessionUser | null) => Promise<void>
const sdk = vi.hoisted(() => ({
  auth: { currentUser: null as SessionUser | null },
  change: null as Change | null,
  fail: null as (() => void) | null,
  backend: vi.fn(), login: vi.fn(), logout: vi.fn(), unsubscribe: vi.fn(), init: vi.fn(),
  claimDriver: vi.fn(), renewDriver: vi.fn(), releaseDriver: vi.fn(), disposeDriver: vi.fn(),
}))
vi.mock('./driver-session', () => ({ claimDriverSession: sdk.claimDriver, driverSessionError: (cause: unknown) => cause instanceof Error && cause.message === 'session-active' ? 'Driver session active' : null }))
vi.mock('./firebase', () => ({ getClientAuth: sdk.init }))
vi.mock('../../api/client', async importOriginal => ({
  ...await importOriginal<typeof import('../../api/client')>(),
  apiClient: sdk.backend,
}))
vi.mock('firebase/auth', () => ({
  onIdTokenChanged: (...args: unknown[]) => {
    sdk.change = args[1] as Change
    sdk.fail = args[2] as () => void
    return sdk.unsubscribe
  },
  signInWithEmailAndPassword: sdk.login,
  signOut: sdk.logout,
}))

let root: Root
let node: HTMLDivElement
function Probe() {
  const { user, loading, error, login, logout } = useAuth()
  return <div><p data-photo-url={user?.photoURL} data-display-name={user?.displayName}>{loading ? 'loading' : user?.role ?? 'signed-out'}{error ? ' error' : ''}</p>
    {error && <span role="alert">{error}</span>}
    <button onClick={() => void login('user@auth.test', 'password')}>login</button>
    <button onClick={() => void logout()}>logout</button>
  </div>
}
beforeEach(() => {
  setDriverSessionOwner(null)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  sdk.init.mockReset().mockReturnValue(sdk.auth)
  sdk.backend.mockReset()
  sdk.login.mockReset().mockResolvedValue(undefined)
  sdk.logout.mockReset().mockImplementation(async () => { sdk.auth.currentUser = null })
  sdk.auth.currentUser = null
  sdk.claimDriver.mockReset().mockImplementation(async (uid: string) => ({ uid, renew: sdk.renewDriver, release: sdk.releaseDriver, dispose: sdk.disposeDriver }))
  sdk.renewDriver.mockReset().mockResolvedValue(undefined)
  sdk.releaseDriver.mockReset().mockResolvedValue(undefined)
  sdk.disposeDriver.mockReset()
  sdk.change = null
  sdk.fail = null
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); setDriverSessionOwner(null) })
async function mount() { await act(async () => root.render(<AuthProvider><Probe /></AuthProvider>)) }
function user(uid = 'uid') { return { uid, getIdToken: vi.fn().mockResolvedValue('id-token') } }

describe('Firebase session integration', () => {
  it('shares an in-flight claim across overlapping token callbacks for the same Driver', async () => {
    sdk.backend.mockResolvedValue({ uid: 'uid', role: 'DRIVER' })
    let finish!: (value: unknown) => void
    sdk.claimDriver.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    await mount()
    let first!: Promise<void>, second!: Promise<void>
    await act(async () => { first = sdk.change!(user()) })
    await act(async () => { second = sdk.change!({ uid: 'uid', getIdToken: async () => 'new-token' }) })
    expect(sdk.claimDriver).toHaveBeenCalledTimes(1)
    await act(async () => {
      setDriverSessionOwner({ uid: 'uid', jwt: 'id-token', secret: 'a'.repeat(64) })
      finish({ uid: 'uid', renew: sdk.renewDriver, release: sdk.releaseDriver, dispose: sdk.disposeDriver })
      await Promise.all([first, second])
    })
    expect(node.querySelector('p')?.textContent).toBe('DRIVER')
    expect(sdk.disposeDriver).not.toHaveBeenCalled()
    expect(driverSessionHeader('new-token')).toBe('a'.repeat(64))
  })
  it('renews while idle, tolerates transient failures and hides Driver UI after ownership expires', async () => {
    vi.useFakeTimers()
    try {
      sdk.backend.mockResolvedValue({ uid: 'uid', role: 'DRIVER' })
      sdk.auth.currentUser = user()
      await mount(); await act(async () => sdk.change!(sdk.auth.currentUser))
      sdk.renewDriver.mockRejectedValueOnce(new Error('network'))
      await act(async () => vi.advanceTimersByTimeAsync(30_000))
      expect(node.querySelector('p')?.textContent).toBe('DRIVER')
      sdk.renewDriver.mockRejectedValueOnce(new Error('session-active'))
      await act(async () => vi.advanceTimersByTimeAsync(30_000))
      expect(node.querySelector('p')?.textContent).toBe('signed-out error')
      expect(sdk.disposeDriver).toHaveBeenCalled()
    } finally { vi.useRealTimers() }
  })
  it('refuses protected Driver UI when another session owns the account', async () => {
    sdk.backend.mockResolvedValue({ uid: 'uid', role: 'DRIVER' })
    sdk.claimDriver.mockRejectedValueOnce(new Error('session-active'))
    await mount(); await act(async () => sdk.change!(user()))
    expect(node.querySelector('p')?.textContent).toBe('signed-out error')
    expect(sdk.claimDriver).toHaveBeenCalledWith('uid', 'id-token')
  })

  it('opens Driver UI after legacy login and attempts a claim again on token refresh', async () => {
    sdk.backend.mockResolvedValue({ uid: 'uid', role: 'DRIVER' })
    sdk.claimDriver.mockResolvedValueOnce(null)
    await mount()
    await act(async () => sdk.change!(user()))
    expect(node.querySelector('p')?.textContent).toBe('DRIVER')
    expect(driverSessionHeader('id-token')).toBeUndefined()

    await act(async () => sdk.change!({ uid: 'uid', getIdToken: async () => 'new-token' }))
    expect(sdk.claimDriver).toHaveBeenLastCalledWith('uid', 'new-token')
    expect(sdk.claimDriver).toHaveBeenCalledTimes(2)
    expect(node.querySelector('p')?.textContent).toBe('DRIVER')
  })
  it('reports a temporary outage and waits to open Driver UI until a retry claims the session', async () => {
    sdk.backend.mockResolvedValue({ uid: 'uid', role: 'DRIVER' })
    sdk.claimDriver.mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await mount(); await act(async () => sdk.change!(user()))
    expect(node.querySelector('p')?.textContent).toBe('signed-out error')
    expect(node.querySelector('[role="alert"]')?.textContent).toContain('Dịch vụ đăng nhập đang tạm gián đoạn.')

    await act(async () => sdk.change!(user()))
    expect(node.querySelector('p')?.textContent).toBe('DRIVER')
    expect(node.querySelector('[role="alert"]')).toBeNull()
  })
  it('releases Driver ownership on explicit logout', async () => {
    sdk.backend.mockResolvedValue({ uid: 'uid', role: 'DRIVER' })
    await mount(); await act(async () => sdk.change!(user()))
    await act(async () => node.querySelectorAll('button')[1].click())
    expect(sdk.releaseDriver).toHaveBeenCalledTimes(1)
    expect(sdk.logout).toHaveBeenCalledTimes(1)
  })
  it('starts without a fake demo identity and restores the signed-out state', async () => {
    await mount(); expect(node.textContent).toContain('loading')
    await act(async () => sdk.change!(null))
    expect(node.textContent).toContain('signed-out')
  })
  it.each(['CUSTOMER', 'DRIVER', 'ADMIN'])('uses the backend-verified %s profile', async role => {
    sdk.backend.mockResolvedValue({ uid: 'uid', email: 'u@auth.test', role })
    await mount()
    await act(async () => sdk.change!(user()))
    expect(node.querySelector('p')?.textContent).toBe(role)
    expect(sdk.backend).toHaveBeenCalledWith('/auth/me', { token: 'id-token' })
  })
  it('rejects a missing/invalid role or mismatched identity without showing protected content', async () => {
    await mount()
    for (const result of [{ uid: 'uid', role: 'DISPATCHER' }, { uid: 'uid' }, { uid: 'another', role: 'ADMIN' }]) {
      sdk.backend.mockResolvedValueOnce(result)
      await act(async () => sdk.change!(user()))
      expect(node.querySelector('p')?.textContent).toBe('signed-out error')
    }
  })
  it('associates the Firebase name and photo with the verified driver session', async () => {
    const photoURL = 'https://example.test/driver.png'
    sdk.backend.mockResolvedValueOnce({ uid: 'uid', role: 'DRIVER' })
    sdk.backend.mockResolvedValueOnce({ uid: 'second-driver', role: 'DRIVER' })
    await mount()
    await act(async () => sdk.change!({ ...user(), photoURL, displayName: ' Nguyễn An ' }))
    expect(node.querySelector('p')?.dataset.photoUrl).toBe(photoURL)
    expect(node.querySelector('p')?.dataset.displayName).toBe('Nguyễn An')
    await act(async () => sdk.change!(user('second-driver')))
    expect(node.querySelector('p')?.dataset.photoUrl).toBeUndefined()
    expect(node.querySelector('p')?.dataset.displayName).toBe('second-driver')
  })
  it('does not revive a session when an old profile request finishes after logout', async () => {
    let finish!: (value: unknown) => void
    sdk.backend.mockReturnValue(new Promise(resolve => { finish = resolve }))
    await mount()
    let pending!: Promise<void>
    await act(async () => { pending = sdk.change!(user()) })
    await act(async () => { node.querySelectorAll('button')[1].click() })
    await act(async () => { finish({ uid: 'uid', role: 'ADMIN' }); await pending })
    expect(node.querySelector('p')?.textContent).toBe('signed-out')
  })
  it('does not replace a newer session with an older in-flight response', async () => {
    let finish!: (value: unknown) => void
    sdk.backend.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    sdk.backend.mockResolvedValueOnce({ uid: 'new-user', role: 'DRIVER' })
    await mount()
    let old!: Promise<void>
    await act(async () => { old = sdk.change!(user('old-user')) })
    await act(async () => sdk.change!(user('new-user')))
    await act(async () => { finish({ uid: 'old-user', role: 'ADMIN' }); await old })
    expect(node.querySelector('p')?.textContent).toBe('DRIVER')
  })
  it('clears authenticated state on observer failure', async () => {
    sdk.backend.mockResolvedValue({ uid: 'uid', role: 'ADMIN' })
    await mount(); await act(async () => sdk.change!(user()))
    await act(async () => sdk.fail!())
    expect(node.querySelector('p')?.textContent).toBe('signed-out error')
  })
  it('keeps the current screen mounted during a same-account token refresh', async () => {
    sdk.backend.mockResolvedValueOnce({ uid: 'uid', role: 'ADMIN' })
    await mount(); await act(async () => sdk.change!(user()))
    let finish!: (value: unknown) => void
    sdk.backend.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
    let pending!: Promise<void>
    await act(async () => { pending = sdk.change!(user()) })
    expect(node.querySelector('p')?.textContent).toBe('ADMIN')
    await act(async () => { finish({ uid: 'uid', role: 'ADMIN' }); await pending })
  })
  it('uses Firebase email/password login without accepting a user-selected role', async () => {
    await mount(); await act(async () => sdk.change!(null))
    await act(async () => node.querySelector('button')!.click())
    expect(sdk.login).toHaveBeenCalledWith(sdk.auth, 'user@auth.test', 'password')
  })
  it('fails closed when Firebase configuration is missing', async () => {
    sdk.init.mockImplementationOnce(() => { throw new Error('Missing configuration') })
    await mount()
    expect(node.querySelector('p')?.textContent).toBe('signed-out error')
    expect(sdk.backend).not.toHaveBeenCalled()
  })
})
