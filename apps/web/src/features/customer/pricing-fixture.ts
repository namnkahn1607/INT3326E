import type { ShipmentPrice, ShipmentQuote } from '../../api/endpoints/pricing'
export const priceFixture: ShipmentPrice = {
  currency: 'VND', distanceSource: 'GOOGLE_ROUTES_DRIVE', distanceMeters: 2500,
  dimensionsCm: { length: 10, width: 10, height: 10 }, actualWeightKg: 3, volumetricWeightKg: .2, chargeableWeightKg: 3,
  baseFareVnd: 15000, distanceFeeVnd: 2500, weightFeeVnd: 3000, roundingAdjustmentVnd: 500,
  totalVnd: 21000, platformFeeVnd: 4200, driverEarningsVnd: 16800, platformPercent: 20, driverPercent: 80,
  tariff: { version: 'PF-2026-12-04-v1', baseFareVnd: 15000, includedDistanceMeters: 2000, includedWeightKg: 2,
    perKmVnd: 5000, perKgVnd: 3000, volumetricDivisor: 5000, roundingVnd: 1000 },
}
export const quoteFixture = (): ShipmentQuote => ({ id: '10000000-0000-4000-8000-000000000001', price: priceFixture,
  createdAt: new Date(Date.now()).toISOString(), expiresAt: new Date(Date.now() + 600000).toISOString() })
