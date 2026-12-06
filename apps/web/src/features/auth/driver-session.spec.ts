import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { apiClient } from '../../api/client'
import { claimDriverSession, type DriverSession } from './driver-session'
import { driverSessionHeader, setDriverSessionOwner, updateDriverSessionToken } from './driver-session-state'

const leases: DriverSession[] = []
let fetcher: ReturnType<typeof vi.fn>, held: Set<string>
beforeEach(() => {
  sessionStorage.clear(); setDriverSessionOwner(null); held = new Set()
  vi.stubGlobal('navigator', { locks: { request: async (name: string, _: unknown, callback: (lock: object | null) => Promise<void>) => {
    if (held.has(name)) return callback(null)
    held.add(name)
    try { await callback({ name }) } finally { held.delete(name) }
  } } })
  fetcher = vi.fn().mockImplementation(async () => Response.json({ enforced: true, expiresAt: '2026-12-04T12:00:00.000Z' }))
  vi.stubGlobal('fetch', fetcher)
})
afterEach(() => { leases.splice(0).forEach(lease => lease.dispose()); setDriverSessionOwner(null); sessionStorage.clear(); vi.unstubAllGlobals() })
async function claim(uid = 'driver-a', jwt = 'jwt-a') {
  const lease = await claimDriverSession(uid, jwt)
  if (!lease) throw new Error('Expected a session lease')
  leases.push(lease)
  return lease
}

it('attaches the credential only to requests owned by the authenticated Driver', async () => {
  await claim()
  const credential = new Headers(fetcher.mock.calls[0][1].headers).get('X-Driver-Session')!
  expect(credential).toMatch(/^[a-f0-9]{64}$/)
  expect(driverSessionHeader('jwt-a')).toBe(credential)
  expect(driverSessionHeader('jwt-other')).toBeUndefined()
  fetcher.mockImplementation(async () => Response.json({ ok: true }))
  await apiClient('/locations', { token: 'jwt-a' })
  expect(new Headers(fetcher.mock.calls.at(-1)![1].headers).get('X-Driver-Session')).toBe(credential)
  await apiClient('/shipments', { token: 'jwt-other' })
  expect(new Headers(fetcher.mock.calls.at(-1)![1].headers).has('X-Driver-Session')).toBe(false)
  updateDriverSessionToken('another', 'bad')
  expect(driverSessionHeader('bad')).toBeUndefined()
})
it('rejects duplicated tabs even if sessionStorage was cloned', async () => {
  await claim()
  await expect(claim()).rejects.toMatchObject({ code: 'DRIVER_SESSION_ACTIVE' })
  expect(fetcher).toHaveBeenCalledTimes(1)
})
it('restores the owning browser on reload and preserves its credential across token refresh', async () => {
  const first = await claim()
  const credential = driverSessionHeader('jwt-a')
  first.dispose(); await Promise.resolve()
  const resumed = await claim('driver-a', 'jwt-refreshed')
  expect(driverSessionHeader('jwt-refreshed')).toBe(credential)
  await resumed.renew('jwt-new')
  expect(driverSessionHeader('jwt-new')).toBe(credential)
  expect(driverSessionHeader('jwt-refreshed')).toBeUndefined()
})
it('releases only the captured owner and does not erase a newer account session', async () => {
  const old = await claim()
  await claim('driver-b', 'jwt-b')
  const newer = driverSessionHeader('jwt-b')
  fetcher.mockResolvedValue(new Response(null, { status: 204 }))
  await old.release()
  expect(driverSessionHeader('jwt-b')).toBe(newer)
  const request = fetcher.mock.calls.at(-1)![1]
  expect(new Headers(request.headers).get('Authorization')).toBe('Bearer jwt-a')
  expect(request.method).toBe('DELETE')
})
it('fails closed on conflict or malformed responses and frees the browser lock', async () => {
  fetcher.mockResolvedValue(Response.json({ code: 'DRIVER_SESSION_ACTIVE' }, { status: 409 }))
  await expect(claim()).rejects.toMatchObject({ code: 'DRIVER_SESSION_ACTIVE' })
  expect(driverSessionHeader('jwt-a')).toBeUndefined()
  fetcher.mockResolvedValue(Response.json({ enforced: true }))
  await expect(claim()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  expect(held.size).toBe(0)
})
it('supports explicit migration rollout without injecting a credential when disabled', async () => {
  fetcher.mockResolvedValue(Response.json({ enforced: false }))
  await claim()
  expect(driverSessionHeader('jwt-a')).toBeUndefined()
  await Promise.resolve()
  expect(held.size).toBe(0)
})

it('allows legacy Driver login when the API confirms that the session route is missing', async () => {
  fetcher.mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValueOnce(Response.json({ code: 'RESOURCE_NOT_FOUND' }, { status: 404 }))

  await expect(claimDriverSession('driver-a', 'jwt-a')).resolves.toBeNull()
  const [, probe] = fetcher.mock.calls[1]
  expect(probe.method).toBe('POST')
  expect(new Headers(probe.headers).get('Authorization')).toBe('Bearer jwt-a')
  expect(new Headers(probe.headers).has('X-Driver-Session')).toBe(false)
  expect(driverSessionHeader('jwt-a')).toBeUndefined()
  expect(sessionStorage.length).toBe(0)
  expect(held.size).toBe(0)
})

it('recognizes the API route-missing response when CORS allows the original request', async () => {
  fetcher.mockResolvedValueOnce(Response.json({ code: 'RESOURCE_NOT_FOUND' }, { status: 404 }))
  await expect(claimDriverSession('driver-a', 'jwt-a')).resolves.toBeNull()
  expect(fetcher).toHaveBeenCalledTimes(1)
})

it.each([[401, 'DRIVER_SESSION_REQUIRED'], [404, 'HTTP_ERROR'], [503, 'SERVICE_UNAVAILABLE']])(
  'keeps Driver login blocked when the probe returns %s %s', async (status, code) => {
    fetcher.mockRejectedValueOnce(new TypeError('Failed to fetch'))
      .mockResolvedValueOnce(Response.json({ code }, { status }))
    await expect(claimDriverSession('driver-a', 'jwt-a')).rejects.toMatchObject({ code: 'NETWORK_ERROR' })
    expect(driverSessionHeader('jwt-a')).toBeUndefined()
    expect(held.size).toBe(0)
  },
)
