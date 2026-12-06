import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ApiError } from '../client'
import { deleteCustomerAvatar, deleteCustomerDefaultAddress, getCustomerAvatar, getCustomerDefaultAddress, getCustomerSettings,
  saveCustomerDefaultAddress, updateCustomerSettings, uploadCustomerAvatar } from './customer-account'

const network = vi.hoisted(() => ({ fetch: vi.fn() }))
vi.mock('../../features/auth/session', () => ({ readSessionToken: async () => 'fixture-token' }))
const profile = { fullName: 'Minh Anh', email: 'minh@example.test', phone: null, companyName: null,
  createdAt: '2026-01-02T00:00:00.000Z', shipmentCount: 0, avatarVersion: null }
const address = { street: '144 Xuân Thủy', area: 'Hà Nội', details: '', point: { lat: 0, lng: 0 }, divisions: null }
beforeEach(() => { vi.resetAllMocks(); vi.stubGlobal('fetch', network.fetch); vi.stubEnv('VITE_API_URL', 'http://localhost:3000/v1') })
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs() })
it('reads and writes server settings with the verified token and the expected payload', async () => {
  network.fetch.mockImplementation(async () => Response.json(profile))
  expect(await getCustomerSettings()).toEqual(profile)
  await updateCustomerSettings({ fullName: 'Phương Em' })
  const [url, options] = network.fetch.mock.calls[1]
  expect(url).toBe('http://localhost:3000/v1/customers/me/settings'); expect(options.method).toBe('PATCH')
  expect(options.headers.get('Authorization')).toBe('Bearer fixture-token')
  expect(JSON.parse(options.body)).toEqual({ fullName: 'Phương Em' })
})
it('round-trips the selected coordinates and handles missing/deleted addresses without parsing a 204 body', async () => {
  network.fetch.mockResolvedValueOnce(Response.json({ address: null })).mockResolvedValueOnce(Response.json({ address })).mockResolvedValueOnce(new Response(null, { status: 204 }))
  expect(await getCustomerDefaultAddress()).toBeNull(); expect(await saveCustomerDefaultAddress(address)).toEqual(address)
  expect(JSON.parse(network.fetch.mock.calls[1][1].body).point).toEqual({ lat: 0, lng: 0 })
  await expect(deleteCustomerDefaultAddress()).resolves.toBeUndefined()
})
it('uploads multipart without overriding its boundary and reads private binary avatars', async () => {
  network.fetch.mockResolvedValueOnce(Response.json({ avatarVersion: '00000000-0000-4000-8000-000000000001' }))
    .mockResolvedValueOnce(new Response('webp-bytes', { headers: { 'Content-Type': 'image/webp' } }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }))
  const file = new File(['pixels'], 'avatar.png', { type: 'image/png' })
  await uploadCustomerAvatar(file)
  const options = network.fetch.mock.calls[0][1]
  expect(options.body).toBeInstanceOf(FormData); expect(options.headers.has('Content-Type')).toBe(false)
  expect((await getCustomerAvatar()).type).toBe('image/webp')
  await expect(deleteCustomerAvatar()).resolves.toBeUndefined()
})
it.each([{ ...profile, shipmentCount: -1 }, { ...profile, avatarVersion: 'invalid' }, { ...profile, fullName: null }])(
  'rejects malformed settings response %#', async body => {
    network.fetch.mockResolvedValue(Response.json(body)); await expect(getCustomerSettings()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
it('does not convert server failures to a success or a saved empty address', async () => {
  network.fetch.mockResolvedValue(Response.json({ code: 'SERVICE_UNAVAILABLE' }, { status: 503 }))
  await expect(saveCustomerDefaultAddress(address)).rejects.toBeInstanceOf(ApiError)
})
