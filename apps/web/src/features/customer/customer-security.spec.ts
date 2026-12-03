import { beforeEach, expect, it, vi } from 'vitest'
import { changeCustomerPassword, customerSecurityInfo } from './customer-security'
const sdk = vi.hoisted(() => ({ credential: vi.fn(), reauth: vi.fn(), update: vi.fn(),
  auth: { currentUser: null as null | { uid: string; email: string; emailVerified: boolean; phoneNumber: string | null; providerData: { providerId: string }[] } } }))
vi.mock('firebase/auth', () => ({ EmailAuthProvider: { credential: sdk.credential }, reauthenticateWithCredential: sdk.reauth, updatePassword: sdk.update }))
vi.mock('../auth/firebase', () => ({ getClientAuth: () => sdk.auth }))
beforeEach(() => {
  vi.resetAllMocks(); sdk.auth.currentUser = { uid: 'customer-a', email: 'minh@example.test', emailVerified: true, phoneNumber: null, providerData: [{ providerId: 'password' }] }
  sdk.credential.mockReturnValue({ providerId: 'password' }); sdk.reauth.mockResolvedValue({}); sdk.update.mockResolvedValue(undefined)
})
it('uses Firebase provider verification state rather than a stored contact phone', () => {
  expect(customerSecurityInfo()).toEqual({ canChangePassword: true, emailVerified: true, verifiedPhone: null })
  sdk.auth.currentUser!.phoneNumber = '+84987654321'
  expect(customerSecurityInfo().verifiedPhone).toBe('+84987654321')
})
it('reauthenticates the current identity before changing its password', async () => {
  await changeCustomerPassword('current-secret', 'new-secret-value')
  expect(sdk.credential).toHaveBeenCalledWith('minh@example.test', 'current-secret')
  expect(sdk.reauth).toHaveBeenCalledBefore(sdk.update)
  expect(sdk.update).toHaveBeenCalledWith(sdk.auth.currentUser, 'new-secret-value')
})
it('does not change the password after failed reauthentication or an identity change', async () => {
  sdk.reauth.mockRejectedValueOnce({ code: 'auth/invalid-credential', message: 'private SDK detail' })
  await expect(changeCustomerPassword('bad', 'new-secret-value')).rejects.toThrow('Mật khẩu hiện tại chưa đúng')
  expect(sdk.update).not.toHaveBeenCalled()
  sdk.reauth.mockImplementation(async () => { sdk.auth.currentUser = null })
  await expect(changeCustomerPassword('current', 'new-secret-value')).rejects.toThrow('Chưa đổi được mật khẩu')
  expect(sdk.update).not.toHaveBeenCalled()
})
it('supports non-password identities without pretending a phone or password is verified', () => {
  sdk.auth.currentUser!.providerData = [{ providerId: 'google.com' }]
  expect(customerSecurityInfo().canChangePassword).toBe(false)
  sdk.auth.currentUser = null
  expect(customerSecurityInfo()).toEqual({ canChangePassword: false, emailVerified: false, verifiedPhone: null })
})
