import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../client'
import { getDispatchOffers, getDispatchPolicy, getDriverAvailability, runDispatch, setDispatchPolicy, setDriverAvailability } from './auto-dispatch'

vi.mock('../client', async original => ({ ...await original<object>(), apiClient: vi.fn() }))
const policy = { enabled: true, runtimeEnabled: true, updatedByUserId: 'usr_00000000000000000000000002', updatedAt: '2026-12-04T00:00:00Z',
  rules: { radiusMeters: 5000, maxActiveShipments: 3, gpsMaxAgeSeconds: 30, availabilityTtlSeconds: 45, offerTtlSeconds: 30 } }
beforeEach(() => vi.resetAllMocks())
it('reads the Driver mode and sends a mode change with independent GPS sharing', async () => {
  const { signal } = new AbortController()
  const selected = { mode: 'CONFIRM', sharingLocation: false }
  vi.mocked(apiClient).mockResolvedValue({ ...selected, available: false, expiresAt: null })
  expect(await getDriverAvailability(signal)).toEqual(selected)
  expect(await setDriverAvailability('CONFIRM', false, signal)).toEqual(selected)
  expect(apiClient).toHaveBeenLastCalledWith('/driver/dispatch-availability', {
    method: 'PATCH', body: JSON.stringify(selected), signal, expectedStatus: 200,
  })
  await expect(setDriverAvailability('AUTO', false, signal)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})
describe('Automatic dispatch API response validation', () => {
  it('sends policy changes with the exact boolean body and expects HTTP 200', async () => {
    vi.mocked(apiClient).mockResolvedValue(policy)
    expect(await getDispatchPolicy()).toEqual(policy); expect(await setDispatchPolicy(false)).toEqual(policy)
    expect(apiClient).toHaveBeenLastCalledWith('/admin/auto-dispatch', expect.objectContaining({ method: 'PATCH', body: '{"enabled":false}', expectedStatus: 200 }))
  })
  it.each([null, {}, { ...policy, enabled: 'true' }, { ...policy, rules: { ...policy.rules, maxActiveShipments: -1 } }])('rejects invalid policy %j', async value => {
    vi.mocked(apiClient).mockResolvedValue(value)
    await expect(getDispatchPolicy()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('rejects duplicate and invalid offer records', async () => {
    vi.mocked(apiClient).mockResolvedValue({ data: [{ offerId: 'invalid' }] })
    await expect(getDispatchOffers()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    vi.mocked(apiClient).mockResolvedValue({ data: [] }); expect(await getDispatchOffers()).toEqual([])
  })
  it.each([{status:'COMPLETED',assigned:[],offered:[],waiting:0}, {status:'BUSY',assigned:[],offered:[],waiting:0}])('parses a completed or busy run %j', async value => {
    vi.mocked(apiClient).mockResolvedValue(value); expect(await runDispatch()).toEqual(value)
  })
  it.each([{status:'COMPLETED',assigned:[],offered:[],waiting:-1},{status:'COMPLETED',assigned:[{}],offered:[],waiting:0}])('refuses malformed run results %j', async value => {
    vi.mocked(apiClient).mockResolvedValue(value); await expect(runDispatch()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})
