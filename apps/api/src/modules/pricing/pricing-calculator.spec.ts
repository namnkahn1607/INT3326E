import { expect, it } from 'vitest';
import { calculatePrice, DEFAULT_TARIFF, parseQuotedPayload, parseTariff } from './pricing-calculator';
const payload = () => ({ pickupAddress: '144 Xuan Thuy', pickupLocation: { lat: 21, lng: 105 },
  dropoffAddress: '1 Dai Co Viet', dropoffLocation: { lat: 21.02, lng: 105.01 }, recipientName: 'Recipient', recipientPhone: '0901234567',
  packageWeightKg: .1, packageDimensionsCm: { length: 10, width: 10, height: 10 } });
it('retains actual small weight and road distance without substituting minimum measurements', () => {
  const price = calculatePrice(parseQuotedPayload(payload()), 50, DEFAULT_TARIFF);
  expect(price.actualWeightKg).toBe(.1); expect(price.distanceMeters).toBe(50); expect(price.chargeableWeightKg).toBe(.2);
  expect(price.totalVnd).toBe(15000); expect(price.platformFeeVnd).toBe(3000); expect(price.driverEarningsVnd).toBe(12000);
});
it('adds proportional distance and weight surcharges, rounds the final total and preserves the 20/80 split', () => {
  const price = calculatePrice(parseQuotedPayload({ ...payload(), packageWeightKg: 3 }), 2500, DEFAULT_TARIFF);
  expect(price).toMatchObject({ distanceFeeVnd: 2500, weightFeeVnd: 3000, roundingAdjustmentVnd: 500,
    totalVnd: 21000, platformFeeVnd: 4200, driverEarningsVnd: 16800 });
});
it('uses volumetric weight for bulky parcels and handles a zero-distance route honestly', () => {
  const price = calculatePrice(parseQuotedPayload({ ...payload(), packageDimensionsCm: { length: 50, width: 40, height: 30 } }), 0, DEFAULT_TARIFF);
  expect(price.volumetricWeightKg).toBe(12); expect(price.chargeableWeightKg).toBe(12);
  expect(price.distanceMeters).toBe(0); expect(price.totalVnd).toBe(45000);
});
it('does not overcharge another 1000 VND from floating point noise at a combined tariff boundary', () => {
  const price = calculatePrice(parseQuotedPayload({ ...payload(), packageWeightKg: 2.1 }), 2140, DEFAULT_TARIFF);
  expect(price.weightFeeVnd).toBe(300); expect(price.distanceFeeVnd).toBe(700); expect(price.totalVnd).toBe(16000);
});
it.each([{}, { packageWeightKg: 0 }, { packageWeightKg: -1 }, { packageWeightKg: '2' },
  { packageDimensionsCm: { length: 0, width: 10, height: 10 } }, { packageDimensionsCm: { length: 2, width: 3 } },
  { totalVnd: 1 }, { distanceMeters: 1 }])('rejects missing or forged measurements/prices: %j', patch => {
  const body = Object.keys(patch).length ? { ...payload(), ...patch } : { ...payload(), packageWeightKg: undefined };
  expect(() => parseQuotedPayload(body)).toThrow();
});
it('validates versioned tariff overrides and never accepts client-controlled commission rates', () => {
  expect(parseTariff()).toEqual(DEFAULT_TARIFF);
  expect(parseTariff(JSON.stringify({ ...DEFAULT_TARIFF, version: 'v2', perKmVnd: 6000 })).perKmVnd).toBe(6000);
  expect(() => parseTariff(JSON.stringify({ ...DEFAULT_TARIFF, platformPercent: 1 }))).toThrow();
  expect(() => parseTariff(JSON.stringify({ ...DEFAULT_TARIFF, roundingVnd: 0 }))).toThrow();
});
