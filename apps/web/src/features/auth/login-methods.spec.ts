import { beforeEach, describe, expect, it, vi } from 'vitest'
import { loginError, loginWithProvider, requestPasswordReset, setLoginPersistence } from './login-methods'
const sdk = vi.hoisted(() => ({ auth: {}, persistence: vi.fn(), popup: vi.fn(), reset: vi.fn(), resolver: { name: 'browser-popup' } }))
vi.mock('./firebase', () => ({ getClientAuth: () => sdk.auth }))
vi.mock('firebase/auth', () => ({
  browserLocalPersistence: 'LOCAL', browserSessionPersistence: 'SESSION', browserPopupRedirectResolver: sdk.resolver,
  setPersistence: sdk.persistence, signInWithPopup: sdk.popup, sendPasswordResetEmail: sdk.reset,
  GoogleAuthProvider: class { providerId = 'google.com'; addScope() {} }, FacebookAuthProvider: class { providerId = 'facebook.com'; addScope() {} },
}))
beforeEach(() => { vi.resetAllMocks(); sdk.persistence.mockResolvedValue(undefined); sdk.popup.mockResolvedValue({}); sdk.reset.mockResolvedValue(undefined) })
describe('Login Firebase adapters', () => {
  it('selects persistent sign-in only when explicitly requested, otherwise uses session scope', async () => {
    await setLoginPersistence(true); expect(sdk.persistence).toHaveBeenLastCalledWith(sdk.auth, 'LOCAL')
    await setLoginPersistence(false); expect(sdk.persistence).toHaveBeenLastCalledWith(sdk.auth, 'SESSION')
  })
  it.each([['google', 'google.com'], ['facebook', 'facebook.com']] as const)('opens the %s provider with a browser resolver after persistence is ready', async (provider, providerId) => {
    let finish!: () => void; sdk.persistence.mockImplementation(() => new Promise<void>(resolve => { finish = resolve }))
    const pending = loginWithProvider(provider, false); expect(sdk.popup).not.toHaveBeenCalled()
    finish(); await pending
    expect(sdk.popup).toHaveBeenCalledWith(sdk.auth, expect.objectContaining({ providerId }), sdk.resolver)
  })
  it('does not open a sign-in window if the browser rejects session persistence', async () => {
    sdk.persistence.mockRejectedValue(new Error('blocked'))
    await expect(loginWithProvider('google', true)).rejects.toThrow('blocked'); expect(sdk.popup).not.toHaveBeenCalled()
  })
  it('sends reset email without exposing whether an account exists and preserves genuine failures', async () => {
    await requestPasswordReset(' customer@example.test '); expect(sdk.reset).toHaveBeenCalledWith(sdk.auth, 'customer@example.test')
    sdk.reset.mockRejectedValueOnce({ code: 'auth/user-not-found' }); await expect(requestPasswordReset('unknown@example.test')).resolves.toBeUndefined()
    sdk.reset.mockRejectedValueOnce({ code: 'auth/network-request-failed' }); await expect(requestPasswordReset('a@example.test')).rejects.toMatchObject({ code: 'auth/network-request-failed' })
  })
  it.each(['auth/operation-not-allowed', 'auth/unauthorized-domain'])('explains unavailable provider %s without leaking SDK details', code => {
    expect(loginError({ code, message: 'private details' })).toContain('dùng email'); expect(loginError({ code })).not.toContain('auth/')
  })
})
