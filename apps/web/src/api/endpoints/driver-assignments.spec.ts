import { afterEach, describe, expect, it, vi } from 'vitest'
import { getDriverAssignments } from './driver-assignments'
import { setTokenReader } from '../../features/auth/session'

const offer = {
  offerId: 'c4de9ba8-7112-403c-aaa7-3e573d9b6740',
  shipmentId: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAX',
  trackingNumber: 'PF20261203ABC734',
  status: 'PENDING',
  expiresAt: '2026-12-04T10:00:30.000Z',
  serverNow: '2026-12-04T10:00:00.000Z',
  resolvedAt: null,
  pickupAddress: '144 Xuân Thủy',
  dropoffAddress: '1 Đại Cồ Việt',
}

afterEach(() => {
  vi.unstubAllGlobals()
  setTokenReader(async () => null)
})

describe('Driver assignment offer search contract', () => {
  it('uses GET for unfiltered reads and POST body search for keyword filtering', async () => {
    setTokenReader(async () => 'driver-token')
    const fetcher = vi.fn().mockImplementation(async () => Response.json({ data: [offer], nextCursor: null }))
    vi.stubGlobal('fetch', fetcher)

    await getDriverAssignments('pending')
    const [getUrl, getOptions] = fetcher.mock.calls[0]
    expect(new URL(getUrl).pathname).toBe('/v1/driver/dispatch-availability/offers')
    expect(new URL(getUrl).search).toBe('?view=pending')
    expect(getOptions.method).toBeUndefined()

    const cursor = 'f76dbe18-700d-437e-8dca-9a34622b0e2f'
    await getDriverAssignments('pending', cursor, undefined, undefined, 'Nguyễn Văn An')
    const [postUrl, postOptions] = fetcher.mock.calls[1]
    expect(new URL(postUrl).pathname).toBe('/v1/driver/dispatch-availability/offers/search')
    expect([...new URL(postUrl).searchParams]).toEqual([['view', 'pending'], ['cursor', cursor]])
    expect(postOptions.method).toBe('POST')
    expect(JSON.parse(postOptions.body)).toEqual({ search: 'Nguyễn Văn An' })
  })
})
