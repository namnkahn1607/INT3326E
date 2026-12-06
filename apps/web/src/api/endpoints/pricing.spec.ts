import { beforeEach, expect, it, vi } from 'vitest'
import { getShipmentPrice, parseShipmentPrice, requestShipmentQuote } from './pricing'
import { quoteFixture, priceFixture as samplePrice } from '../../features/customer/pricing-fixture'
import { shipmentFixture } from '../../features/customer/shipment-fixture'

const api = vi.hoisted(() => vi.fn())
vi.mock('../client', async importOriginal => ({ ...await importOriginal<typeof import('../client')>(), apiClient: api }))
beforeEach(() => api.mockReset())
it('rejects forged splits, totals, units and invalid tariff settings', () => {
  expect(parseShipmentPrice(samplePrice)).toEqual(samplePrice)
  for (const bad of [
    { ...samplePrice, driverEarningsVnd: 1 }, { ...samplePrice, totalVnd: -1 },
    { ...samplePrice, currency: 'USD' }, { ...samplePrice, distanceSource: 'STRAIGHT_LINE' },
    { ...samplePrice, tariff: { ...samplePrice.tariff, perKmVnd: NaN } },
    { ...samplePrice, tariff: { ...samplePrice.tariff, volumetricDivisor: 0 } },
  ]) expect(() => parseShipmentPrice(bad)).toThrow()
})
it('accepts only a finite-lived quote from the server', async () => {
  api.mockResolvedValue(quoteFixture())
  const payload = { pickupAddress: 'A', dropoffAddress: 'B', pickupLocation: { lat: 21, lng: 105 },
    dropoffLocation: { lat: 21.01, lng: 105.01 }, recipientName: 'Customer', recipientPhone: '0901234567' }
  expect((await requestShipmentQuote(payload)).price).toEqual(samplePrice)
  expect(api.mock.calls[0][0]).toBe('/shipments/quotes')
  api.mockResolvedValue({ ...quoteFixture(), expiresAt: 'invalid' })
  await expect(requestShipmentQuote(payload)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
})
it('keeps legacy prices unknown and refuses malformed or invalid order identifiers', async () => {
  api.mockResolvedValue({ price: null, confirmedAt: null })
  expect(await getShipmentPrice(shipmentFixture.id)).toBeNull()
  api.mockResolvedValue({ price: samplePrice, confirmedAt: quoteFixture().createdAt })
  expect(await getShipmentPrice(shipmentFixture.id)).toEqual(samplePrice)
  api.mockResolvedValue({ price: null, confirmedAt: quoteFixture().createdAt })
  await expect(getShipmentPrice(shipmentFixture.id)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  const calls = api.mock.calls.length
  await expect(getShipmentPrice('invalid')).rejects.toMatchObject({ code: 'INVALID_SHIPMENT_ID' })
  expect(api).toHaveBeenCalledTimes(calls)
})

it.each(['VIETMAP_MOTORCYCLE', 'GOOGLE_ROUTES_DRIVE', 'GOOGLE_ROUTES_TWO_WHEELER'])('reads new and historical price sources: %s', distanceSource => {
  const price = { ...samplePrice, distanceSource }
  expect(parseShipmentPrice(price)).toEqual(price)
})
