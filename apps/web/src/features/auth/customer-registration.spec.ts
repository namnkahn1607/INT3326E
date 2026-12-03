import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { registerCustomer, registrationErrors, registrationError, type RegistrationFields } from './customer-registration'

const sdk = vi.hoisted(() => ({ auth: { currentUser: null as null | { uid: string; email: string; getIdToken: ReturnType<typeof vi.fn>; providerData?: { providerId: string }[] } },
  create: vi.fn(), signIn: vi.fn(), backend: vi.fn(), link: vi.fn(), credential: vi.fn() }))
vi.mock('./firebase', () => ({ getClientAuth: () => sdk.auth }))
vi.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: sdk.create, signInWithEmailAndPassword: sdk.signIn,
  EmailAuthProvider: { credential: sdk.credential }, linkWithCredential: sdk.link }))
vi.mock('../../api/client', async importOriginal => ({ ...await importOriginal<typeof import('../../api/client')>(), apiClient: sdk.backend }))
const fields: RegistrationFields = { name: ' Khách hàng ', phone: '0900000000', email: 'New@customer.test ', password: 'Valid-password', confirmation: 'Valid-password' }
const account = () => ({ uid: 'new-user', email: 'new@customer.test', getIdToken: vi.fn().mockResolvedValue('private-id-token') })
beforeEach(() => {
  sdk.link.mockReset().mockResolvedValue(undefined); sdk.credential.mockReset().mockReturnValue('password-credential')
  sdk.auth.currentUser = null; sdk.create.mockReset().mockResolvedValue({ user: account() }); sdk.signIn.mockReset().mockResolvedValue({ user: account() })
  sdk.backend.mockReset().mockResolvedValue({ uid: 'new-user', email: 'new@customer.test', role: 'CUSTOMER' })
})
describe('Customer registration orchestration', () => {
  it('sets the entered password on the same social identity before completing its business profile', async () => {
    sdk.auth.currentUser = { ...account(), providerData: [{ providerId: 'google.com' }] }
    await registerCustomer(fields)
    expect(sdk.credential).toHaveBeenCalledWith('new@customer.test', fields.password)
    expect(sdk.link).toHaveBeenCalledWith(sdk.auth.currentUser, 'password-credential')
    expect(sdk.backend).toHaveBeenCalledOnce(); expect(sdk.create).not.toHaveBeenCalled()
  })
  it('does not provision when social credential linking fails or the active account changes', async () => {
    sdk.auth.currentUser = { ...account(), providerData: [{ providerId: 'facebook.com' }] }
    sdk.link.mockRejectedValueOnce({ code: 'auth/network-request-failed' })
    await expect(registerCustomer(fields)).rejects.toMatchObject({ code: 'auth/network-request-failed' })
    expect(sdk.backend).not.toHaveBeenCalled()
    sdk.link.mockImplementationOnce(async () => { sdk.auth.currentUser = { ...account(), uid: 'another' } })
    await expect(registerCustomer(fields)).rejects.toMatchObject({ code: 'auth/account-mismatch' })
    expect(sdk.backend).not.toHaveBeenCalled()
  })
  it('sends credentials only to Firebase and sends only the profile to the authenticated registration endpoint', async () => {
    const user = account(); sdk.create.mockResolvedValue({ user })
    await registerCustomer(fields)
    expect(sdk.create).toHaveBeenCalledWith(sdk.auth, 'new@customer.test', fields.password)
    expect(sdk.backend).toHaveBeenCalledExactlyOnceWith('/auth/register-customer', { method: 'POST', token: 'private-id-token', expectedStatus: 200,
      body: JSON.stringify({ name: 'Khách hàng', phone: fields.phone }) })
    expect(user.getIdToken).toHaveBeenLastCalledWith(true)
  })
  it('resumes the same signed-in identity after API failure without another Firebase creation', async () => {
    sdk.auth.currentUser = account(); sdk.backend.mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await expect(registerCustomer(fields)).rejects.toMatchObject({ status: 503 })
    await registerCustomer(fields)
    expect(sdk.create).not.toHaveBeenCalled(); expect(sdk.signIn).not.toHaveBeenCalled(); expect(sdk.backend).toHaveBeenCalledTimes(2)
  })
  it('requires sign-in before resuming an existing email when the prior session is gone', async () => {
    sdk.create.mockRejectedValue({ code: 'auth/email-already-in-use' })
    await registerCustomer(fields)
    expect(sdk.signIn).toHaveBeenCalledWith(sdk.auth, 'new@customer.test', fields.password)
    sdk.signIn.mockRejectedValueOnce({ code: 'auth/invalid-credential' })
    await expect(registerCustomer(fields)).rejects.toMatchObject({ code: 'auth/invalid-credential' })
    expect(sdk.backend).toHaveBeenCalledTimes(1)
  })
  it('does not use a different signed-in account', async () => {
    sdk.auth.currentUser = { ...account(), email: 'another@customer.test' }
    await expect(registerCustomer(fields)).rejects.toMatchObject({ code: 'auth/account-mismatch' })
    expect(sdk.backend).not.toHaveBeenCalled()
  })
  it.each([{ uid: 'other', role: 'CUSTOMER' }, { uid: 'new-user', role: 'ADMIN' }, { uid: 'new-user', role: 'DRIVER' }])('does not report a wrong-scope profile as registered: %j', async profile => {
    sdk.backend.mockResolvedValue(profile)
    await expect(registerCustomer(fields)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('does not expose upstream errors or credentials in error text', () => {
    for (const error of [new Error('private password token SQL'), new ApiError(503, 'SERVICE_UNAVAILABLE'), { code: 'auth/invalid-credential', message: 'private' }]) {
      expect(registrationError(error)).not.toMatch(/private|SQL|token/)
    }
  })
  it('validates name, phone, email, password length and confirmation while preserving password whitespace', () => {
    expect(registrationErrors(fields)).toEqual({})
    expect(Object.keys(registrationErrors({ name: ' ', phone: 'abc', email: 'bad', password: 'short', confirmation: '' }))).toHaveLength(5)
    expect(registrationErrors({ ...fields, password: ' 123456 ', confirmation: ' 123456 ' })).toEqual({})
  })
})
