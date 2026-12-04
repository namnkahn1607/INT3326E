import { beforeEach, expect, it, vi } from 'vitest'
import { getShipmentDirections } from './directions'
import { shipmentFixture } from '../../features/customer/shipment-fixture'
const api = vi.hoisted(() => vi.fn())
vi.mock('../client', async original => ({ ...await original<object>(), apiClient: api }))
const origin = { lat: 21, lng: 105 }
const valid = () => ({ distanceMeters: 4321, durationSeconds: 120, points: [origin, { lat: 21.01, lng: 105.01 }] })
beforeEach(() => api.mockReset())
it('posts only the origin and preserves cancellation; the server chooses the shipment stop', async () => {
  api.mockResolvedValue(valid()); const signal = new AbortController().signal
  expect(await getShipmentDirections(shipmentFixture.id, origin, signal)).toEqual(valid())
  expect(api).toHaveBeenCalledWith(`/shipments/${shipmentFixture.id}/directions`, {
    method: 'POST', body: JSON.stringify(origin), signal, expectedStatus: 200,
  })
})
it('rejects invalid ids and origins before making a request', async () => {
  await expect(getShipmentDirections('bad', origin)).rejects.toMatchObject({ code: 'INVALID_ROUTE_REQUEST' })
  await expect(getShipmentDirections(shipmentFixture.id, { lat: NaN, lng: 105 })).rejects.toMatchObject({ code: 'INVALID_ROUTE_REQUEST' })
  expect(api).not.toHaveBeenCalled()
})
it.each([
  { distanceMeters: -1 }, { distanceMeters: Infinity }, { durationSeconds: -1 }, { durationSeconds: 1.5 },
  { points: [] }, { points: [{ lat: 91, lng: 105 }, origin] }, { points: [origin, { lat: 21, lng: 181 }] },
  { points: [{ ...origin, private: 'unexpected' }, origin] }, { key: 'unexpected' },
])('rejects malformed route fields without drawing them', async patch => {
  api.mockResolvedValue({ ...valid(), ...patch })
  await expect(getShipmentDirections(shipmentFixture.id, origin)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})
