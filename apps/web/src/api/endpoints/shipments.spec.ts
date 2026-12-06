import { afterEach, describe, expect, it, vi } from 'vitest'
import { assignShipment, createShipment, failShipment, getDriverHistorySummary, getShipmentById, getShipments } from './shipments'
import { shipmentFixture } from '../../features/customer/shipment-fixture'

afterEach(() => vi.unstubAllGlobals())

it('uses the Customer GET search contract without sending the Driver-only POST', async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [], pagination: { limit: 20, hasMore: false, nextCursor: null } }))
  vi.stubGlobal('fetch', fetcher)
  await getShipments({ search: 'Nguyễn Văn An', searchMode: 'query', status: 'ASSIGNED' })
  const [url, options] = fetcher.mock.calls[0]
  expect(new URL(url).searchParams.get('search')).toBe('Nguyễn Văn An')
  expect(new URL(url).pathname).toMatch(/\/shipments$/)
  expect(options.method).toBeUndefined()
})

describe('Driver history summary compatibility', () => {
  const driverId = 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX'
  const delivered = { ...shipmentFixture, driverId, status: 'DELIVERED' }
  const failed = { ...delivered, status: 'DELIVERY_FAILED', failureReason: 'Không liên hệ được',
    failedByRole: 'DRIVER', failedByUserId: driverId }

  it.each([
    { status: 404, body: { code: 'RESOURCE_NOT_FOUND' } },
    { status: 400, body: { code: 'VALIDATION_ERROR', errors: [{ field: 'shipmentId', message: 'Invalid ID' }] } },
  ])('counts all matching pages when the older API returns $status', async ({ status, body }) => {
    const fetcher = vi.fn(async (input: string) => {
      const url = new URL(input)
      if (url.pathname.endsWith('/history-summary')) return Response.json(body, { status })
      expect(url.pathname).toMatch(/\/shipments$/)
      expect(url.searchParams.get('limit')).toBe('100')
      if (url.searchParams.get('status') === 'DELIVERY_FAILED') {
        return Response.json({ data: [failed], pagination: { limit: 100, hasMore: false, nextCursor: null } })
      }
      expect(url.searchParams.get('status')).toBe('DELIVERED')
      if (!url.searchParams.has('cursor')) {
        return Response.json({ data: [delivered], pagination: { limit: 100, hasMore: true, nextCursor: 'next+/=' } })
      }
      expect(url.searchParams.get('cursor')).toBe('next+/=')
      return Response.json({ data: [delivered, { ...delivered, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAY' }],
        pagination: { limit: 100, hasMore: false, nextCursor: null } })
    })
    vi.stubGlobal('fetch', fetcher)
    await expect(getDriverHistorySummary()).resolves.toEqual({ delivered: 2, failed: 1 })
    expect(fetcher).toHaveBeenCalledTimes(4)
  })

  it('keeps scoped access and service errors visible to the caller', async () => {
    const fetcher = vi.fn()
    vi.stubGlobal('fetch', fetcher)
    for (const status of [401, 403, 503]) {
      fetcher.mockResolvedValueOnce(Response.json({}, { status }))
      await expect(getDriverHistorySummary()).rejects.toMatchObject({ status })
    }
    expect(fetcher).toHaveBeenCalledTimes(3)
  })
})

describe('Admin Fail contract', () => {
  const failed = { ...shipmentFixture, status: 'DELIVERY_FAILED', driverId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX',
    failureReason: 'Không liên hệ được', failedByRole: 'DRIVER', failedByUserId: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX' }
  it('posts only trimmed reason and preserves the original actor/reason on no-op', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(failed)))
    vi.stubGlobal('fetch', fetcher)
    await expect(failShipment(shipmentFixture.id, '  Người nhận từ chối  ')).resolves.toEqual(failed)
    expect(new URL(fetcher.mock.calls[0][0]).pathname).toBe(`/v1/shipments/${shipmentFixture.id}/fail`)
    const options = fetcher.mock.calls[0][1]
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ reason: 'Người nhận từ chối' })
    expect(new Headers(options.headers).has('Idempotency-Key')).toBe(false)
  })
  it.each(['', '    ', 'ngắn', 'a'.repeat(501)])('rejects invalid reason before fetch', async reason => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
    await expect(failShipment(shipmentFixture.id, reason)).rejects.toMatchObject({ status: 400, code: 'VALIDATION_ERROR' })
    expect(fetcher).not.toHaveBeenCalled()
  })
  it('counts Unicode code points and rejects mismatched identity or state', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(failed)))
    vi.stubGlobal('fetch', fetcher)
    await expect(failShipment(shipmentFixture.id, '🚚'.repeat(500))).resolves.toEqual(failed)
    for (const value of [{ ...failed, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAX' }, shipmentFixture]) {
      fetcher.mockResolvedValueOnce(new Response(JSON.stringify(value)))
      await expect(failShipment(shipmentFixture.id, 'Lý do hợp lệ')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    }
  })
  it('does not write invalid IDs or retry conflicts', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'INVALID_STATE_TRANSITION' }), { status: 409 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(failShipment('../admin', 'Lý do hợp lệ')).rejects.toMatchObject({ status: 400 })
    expect(fetcher).not.toHaveBeenCalled()
    await expect(failShipment(shipmentFixture.id, 'Lý do hợp lệ')).rejects.toMatchObject({ status: 409 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('does not accept a successful Fail body with the wrong HTTP status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(failed), { status: 201 })))
    await expect(failShipment(shipmentFixture.id, 'Lý do hợp lệ')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})

describe('Admin Assign contract', () => {
  const driverId = 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX'
  const assigned = { ...shipmentFixture, status: 'ASSIGNED', driverId }
  it('posts only driverId, no actor/idempotency field, and waits for 200', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(assigned)))
    vi.stubGlobal('fetch', fetcher)
    expect(await assignShipment(shipmentFixture.id, driverId)).toEqual(assigned)
    expect(new URL(fetcher.mock.calls[0][0]).pathname).toBe(`/v1/shipments/${shipmentFixture.id}/assign`)
    const options = fetcher.mock.calls[0][1]
    expect(options.method).toBe('POST')
    expect(JSON.parse(options.body)).toEqual({ driverId })
    expect(new Headers(options.headers).has('Idempotency-Key')).toBe(false)
  })
  it.each([
    { ...assigned, id: 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAX' },
    { ...assigned, driverId: shipmentFixture.customerId },
    { ...assigned, status: 'PICKED_UP' }, shipmentFixture,
  ])('does not confirm mismatched success %j', async response => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(response))))
    await expect(assignShipment(shipmentFixture.id, driverId)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('rejects malformed IDs without writing and does not retry 409', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ code: 'CONFLICT' }), { status: 409 }))
    vi.stubGlobal('fetch', fetcher)
    await expect(assignShipment('../admin', driverId)).rejects.toMatchObject({ status: 400 })
    await expect(assignShipment(shipmentFixture.id, 'D01')).rejects.toMatchObject({ status: 400 })
    expect(fetcher).not.toHaveBeenCalled()
    await expect(assignShipment(shipmentFixture.id, driverId)).rejects.toMatchObject({ status: 409 })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
})

describe('Customer shipment contract', () => {
  it('sends only canonical payload and the caller intent key', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(shipmentFixture), { status: 201 }))
    vi.stubGlobal('fetch', fetcher)
    const payload = { pickupAddress: '144 Xuan Thuy', pickupLocation: { lat: 0, lng: 0 },
      dropoffAddress: '1 Dai Co Viet', dropoffLocation: { lat: 21, lng: 105 },
      recipientName: 'Nguoi nhan', recipientPhone: '0901234567' }
    await expect(createShipment(payload, '9cda2e85-391d-444b-bf03-83f9aa2f9321')).resolves.toEqual(shipmentFixture)
    const options = fetcher.mock.calls[0][1]
    expect(new Headers(options.headers).get('Idempotency-Key')).toBe('9cda2e85-391d-444b-bf03-83f9aa2f9321')
    expect(JSON.parse(options.body)).toEqual(payload)
  })
  it('reads a scoped envelope and encodes opaque cursors', async () => {
    const page = { data: [shipmentFixture], pagination: { limit: 20, hasMore: false, nextCursor: null } }
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify(page)))
    vi.stubGlobal('fetch', fetcher)
    expect(await getShipments({ status: 'CREATED', cursor: 'opaque+/=' })).toEqual(page)
    const url = new URL(fetcher.mock.calls[0][0])
    expect(url.searchParams.get('cursor')).toBe('opaque+/=')
    expect(url.searchParams.get('status')).toBe('CREATED')
    expect(url.searchParams.get('limit')).toBe('20')
  })
  it('passes an exact tracking-number filter from the home search', async () => {
    const fetcher = vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [], pagination: { limit: 20, hasMore: false, nextCursor: null } })))
    vi.stubGlobal('fetch', fetcher)
    await getShipments({ trackingNumber: 'PF20261018ABC234' })
    expect(new URL(fetcher.mock.calls[0][0]).searchParams.get('trackingNumber')).toBe('PF20261018ABC234')
  })
  it.each([
    { ...shipmentFixture, trackingNumber: undefined },
    { ...shipmentFixture, pickupLocation: { lat: 91, lng: 0 } },
    { ...shipmentFixture, status: 'DISPATCHER' },
    { ...shipmentFixture, isLate: undefined },
  ])('rejects a malformed Create response instead of confirming success', async response => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(response), { status: 201 })))
    await expect(createShipment({} as never, 'key')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('requires the Detail history and rejects a legacy bare array list', async () => {
    const fetcher = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(shipmentFixture)))
      .mockResolvedValueOnce(new Response(JSON.stringify([shipmentFixture])))
    vi.stubGlobal('fetch', fetcher)
    await expect(getShipmentById(shipmentFixture.id)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
    await expect(getShipments()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('does not accept a successful body with the wrong HTTP Create status', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(shipmentFixture), { status: 200 })))
    await expect(createShipment({} as never, 'key')).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('parses canonical Detail events without changing their actor or timestamps', async () => {
    const detail = { ...shipmentFixture, statusHistory: [{ id: '4cd63f70-00d0-4d6c-b622-c90a8af6b70e',
      shipmentId: shipmentFixture.id, action: 'CREATED', fromStatus: null, toStatus: 'CREATED',
      actorUserId: shipmentFixture.customerId, actorRole: 'CUSTOMER', previousDriverId: null,
      newDriverId: null, reason: null, occurredAt: shipmentFixture.createdAt }] }
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify(detail))))
    expect(await getShipmentById(shipmentFixture.id)).toEqual(detail)
  })
  it.each([
    { limit: 20, hasMore: true, nextCursor: null },
    { limit: 0, hasMore: false, nextCursor: null },
    { limit: 20, hasMore: false, nextCursor: 'unexpected' },
  ])('rejects inconsistent pagination', async pagination => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(JSON.stringify({ data: [shipmentFixture], pagination }))))
    await expect(getShipments()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('rejects a malformed detail ID without issuing a request', async () => {
    const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
    await expect(getShipmentById('../admin')).rejects.toMatchObject({ code: 'INVALID_SHIPMENT_ID' })
    expect(fetcher).not.toHaveBeenCalled()
  })
})
