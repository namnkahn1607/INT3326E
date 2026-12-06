import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

let lookup: typeof import('./address-search')
const fetchMock = vi.fn()
const feature = { id: 'auto:test', reference: 'auto:test', label: 'Đường Cầu Giấy, Hà Nội',
  address: { street: 'Đường Cầu Giấy', area: 'Phường Quan Hoa, Quận Cầu Giấy, Thành phố Hà Nội',
    regions: ['Phường Quan Hoa', 'Quận Cầu Giấy', 'Thành phố Hà Nội'] } }
const match = { ...feature, point: { lat: 21.03, lng: 105.78 } }
const rawFeature = feature
const rawReverse = match
const rawPlace = match
const response = () => Response.json([rawFeature])
beforeEach(async () => {
  vi.resetModules(); fetchMock.mockReset(); vi.stubGlobal('fetch', fetchMock)
  vi.stubEnv('VITE_API_URL', 'http://localhost:3000/v1')
  lookup = await import('./address-search')
  const session = await import('../auth/session'); session.setTokenReader(async () => 'session-token')
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('Authenticated Google geocoding proxy (mock API fetch)', () => {
  it('calls the authenticated ParcelFlow proxy without exposing Google keys to the browser', async () => {
    fetchMock.mockResolvedValue(response())
    expect(await lookup.searchAddress('  Đường Cầu Giấy,   Hà Nội  ')).toEqual([feature])
    const [url, options] = fetchMock.mock.calls[0]
    const request = new URL(url)
    expect(request.origin + request.pathname).toBe('http://localhost:3000/v1/geocoding/search')
    expect(JSON.parse(options.body).query).toBe('Đường Cầu Giấy, Hà Nội')
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ query: feature.label })
    expect(String(options.body)).not.toContain('demo-service-key')
    expect(new Headers(options.headers).get('Authorization')).toBe('Bearer session-token')
    expect(new Headers(options.headers).has('Cookie')).toBe(false)
    expect(request.search).toBe('')
    expect(url).not.toContain('session-token')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('resolves only the selected suggestion, then caches its coordinates', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(response()).mockResolvedValueOnce(Response.json(rawPlace))
    const [suggestion] = await lookup.searchAddress('Đường Cầu Giấy')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    const pending = lookup.resolveAddressSuggestion(suggestion)
    await vi.advanceTimersByTimeAsync(1200)
    expect(await pending).toEqual(match)
    const request = new URL(fetchMock.mock.calls[1][0])
    expect(request.pathname).toBe('/v1/geocoding/place')
    expect(JSON.parse(fetchMock.mock.calls[1][1].body).reference).toBe(feature.reference)
    expect(await lookup.resolveAddressSuggestion(suggestion)).toEqual(match)
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('does not request details for an already resolved result', async () => {
    expect(await lookup.resolveAddressSuggestion(match)).toEqual(match)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('caches equivalent queries in memory and expires them', async () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date('2026-10-18T12:00:00Z'))
    fetchMock.mockImplementation(async () => response())
    await lookup.searchAddress('Đường Cầu Giấy')
    await lookup.searchAddress(' đường   cầu giấy ')
    expect(fetchMock).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(300_001)
    await lookup.searchAddress('Đường Cầu Giấy')
    expect(fetchMock).toHaveBeenCalledTimes(2)
  })
  it('rejects invalid queries and coordinates before sending requests', async () => {
    await expect(lookup.searchAddress('ab')).rejects.toBeInstanceOf(lookup.AddressSearchError)
    await expect(lookup.searchAddress('x'.repeat(256))).rejects.toBeInstanceOf(lookup.AddressSearchError)
    await expect(lookup.reverseAddress({ lat: 91, lng: 1 })).rejects.toBeInstanceOf(lookup.AddressSearchError)
    expect(fetchMock).not.toHaveBeenCalled()
  })
  it('limits rapid different queries across both pickers', async () => {
    fetchMock.mockResolvedValue(response())
    await lookup.searchAddress('Đường Cầu Giấy')
    await expect(lookup.searchAddress('Đường Đại Cồ Việt')).rejects.toThrow('chờ một nhịp')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('does not run parallel searches', async () => {
    let finish!: (value: Response) => void
    fetchMock.mockReturnValue(new Promise(resolve => { finish = resolve }))
    const first = lookup.searchAddress('Đường Cầu Giấy')
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    await expect(lookup.searchAddress('Đường Đại Cồ Việt')).rejects.toBeInstanceOf(lookup.AddressSearchError)
    finish(response()); await first
  })
  it('skips invalid points and rejects malformed response envelopes', async () => {
    fetchMock.mockResolvedValue(Response.json([{ ...rawFeature, point: { lat: 91, lng: 105 } }, {}, rawFeature]))
    expect(await lookup.searchAddress('Địa điểm')).toEqual([feature])
    vi.useFakeTimers(); await vi.advanceTimersByTimeAsync(1200)
    fetchMock.mockResolvedValue(Response.json({}))
    await expect(lookup.searchAddress('Địa điểm khác')).rejects.toThrow('không hợp lệ')
  })
  it.each([[401, '\u0111\u0103ng nh\u1eadp'], [403, 'quy\u1ec1n'], [404, 'd\u1ecbch v\u1ee5'], [423, 'gi\u1edbi h\u1ea1n'], [429, 'gi\u1edbi h\u1ea1n'], [503, 'd\u1ecbch v\u1ee5']])('handles proxy HTTP %s without exposing diagnostics', async (status, message) => {
    fetchMock.mockResolvedValue(Response.json({ title: 'private upstream diagnostic' }, { status: Number(status) }))
    await expect(lookup.searchAddress('Địa điểm')).rejects.toThrow(String(message))
  })
  it('aborts stale lookups without showing a provider error', async () => {
    fetchMock.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))
    const controller = new AbortController()
    const pending = lookup.searchAddress('Địa điểm', controller.signal)
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
  })
  it('times out and leaves retry under user control', async () => {
    vi.useFakeTimers()
    fetchMock.mockImplementation((_url, { signal }) => new Promise((_resolve, reject) => {
      signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')), { once: true })
    }))
    const pending = expect(lookup.searchAddress('Địa điểm')).rejects.toBeInstanceOf(lookup.AddressSearchError)
    await vi.advanceTimersByTimeAsync(12_000); await pending
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('reverse geocodes only rounded coordinates, not driver instructions or contacts', async () => {
    fetchMock.mockResolvedValue(Response.json({ result: rawReverse }))
    const result = await lookup.reverseAddress({ lat: 21.0300001, lng: 105.7800001 })
    const [url, options] = fetchMock.mock.calls[0]
    const request = new URL(url)
    expect(request.origin + request.pathname).toBe('http://localhost:3000/v1/geocoding/reverse')
    expect(request.search).toBe('')
    expect(JSON.parse(options.body)).toEqual({ lat: 21.03, lng: 105.78 })
    expect(new Headers(options.headers).get('Authorization')).toBe('Bearer session-token')
    expect(result?.address?.regions).toEqual(feature.address.regions)
    expect(await lookup.reverseAddress({ lat: 21.03, lng: 105.78 })).toEqual(match)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('waits for the rate window before a reverse lookup', async () => {
    vi.useFakeTimers()
    fetchMock.mockResolvedValueOnce(response()).mockResolvedValueOnce(Response.json({ result: rawReverse }))
    await lookup.searchAddress('Đường Cầu Giấy')
    const pending = lookup.reverseAddress({ lat: 21.03, lng: 105.78 })
    expect(fetchMock).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1200)
    expect(await pending).toEqual(match)
  })
  it('cancels a queued reverse lookup without sending it', async () => {
    vi.useFakeTimers(); fetchMock.mockResolvedValue(response())
    await lookup.searchAddress('Đường Cầu Giấy')
    const controller = new AbortController()
    const pending = expect(lookup.reverseAddress({ lat: 21.03, lng: 105.78 }, controller.signal)).rejects.toMatchObject({ name: 'AbortError' })
    controller.abort(); await pending
    await vi.advanceTimersByTimeAsync(1500)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
  it('returns null for a point with no result', async () => {
    fetchMock.mockResolvedValue(Response.json({ result: null }))
    expect(await lookup.reverseAddress({ lat: 21, lng: 105 })).toBeNull()
  })
  it('shows unavailable server configuration without requiring a browser geocoding key', async () => {
    fetchMock.mockResolvedValue(Response.json({ code: 'GEOCODING_UNAVAILABLE' }, { status: 503 }))
    await expect(lookup.searchAddress(feature.label)).rejects.toBeInstanceOf(lookup.AddressSearchError)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).not.toContain('maps.googleapis.com')
  })
  it('filters other provinces instead of guessing a legacy Hanoi district', async () => {
    fetchMock.mockResolvedValue(Response.json({ result: { ...rawReverse, address: { ...feature.address, regions: ['Ho Chi Minh'] } } }))
    expect(await lookup.reverseAddress(match.point)).toBeNull()
  })
})
