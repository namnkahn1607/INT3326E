import { invalidField, normalizeCreateShipment, type CreateShipmentDto } from '../shipments/dto/create-shipment.dto';

export interface Dimensions { length: number; width: number; height: number }
export interface QuotedPayload extends CreateShipmentDto { packageDimensionsCm: Dimensions }
export interface Tariff {
  version: string; baseFareVnd: number; includedDistanceMeters: number; includedWeightKg: number;
  perKmVnd: number; perKgVnd: number; volumetricDivisor: number; roundingVnd: number;
}
export const DEFAULT_TARIFF: Tariff = { version: 'PF-2026-12-04-v1', baseFareVnd: 15000,
  includedDistanceMeters: 2000, includedWeightKg: 2, perKmVnd: 5000, perKgVnd: 3000,
  volumetricDivisor: 5000, roundingVnd: 1000 };
export interface PriceSnapshot {
  currency: 'VND'; tariff: Tariff; distanceSource: 'VIETMAP_MOTORCYCLE' | 'GOOGLE_ROUTES_DRIVE' | 'GOOGLE_ROUTES_TWO_WHEELER'; distanceMeters: number;
  dimensionsCm: Dimensions; actualWeightKg: number; volumetricWeightKg: number; chargeableWeightKg: number;
  baseFareVnd: number; distanceFeeVnd: number; weightFeeVnd: number; roundingAdjustmentVnd: number;
  totalVnd: number; platformPercent: 20; driverPercent: 80; platformFeeVnd: number; driverEarningsVnd: number;
}
export function parseQuotedPayload(value: unknown): QuotedPayload {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidField('body', 'Must be an object');
  const { packageDimensionsCm: raw, ...rest } = value as Record<string, unknown>;
  const payload = normalizeCreateShipment(rest);
  if (payload.packageWeightKg === null || payload.packageWeightKg > 1000) invalidField('packageWeightKg', 'Enter the actual positive weight in kg, up to 1000');
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) invalidField('packageDimensionsCm', 'Enter length, width and height in cm');
  const dimensions = raw as Record<string, unknown>;
  if (Object.keys(dimensions).length !== 3 || !['length', 'width', 'height'].every(key =>
    typeof dimensions[key] === 'number' && Number.isFinite(dimensions[key]) && dimensions[key] > 0 && dimensions[key] <= 1000)) {
    invalidField('packageDimensionsCm', 'Dimensions must be positive numbers up to 1000 cm');
  }
  return { ...payload, packageDimensionsCm: { length: Number(dimensions.length), width: Number(dimensions.width), height: Number(dimensions.height) } };
}
export function parseTariff(raw?: string): Tariff {
  if (raw === undefined) return { ...DEFAULT_TARIFF };
  let value: unknown;
  try { value = JSON.parse(raw); } catch { throw new Error('SHIPMENT_PRICE_TARIFF_JSON must be valid JSON'); }
  const tariff = value as Tariff;
  if (!tariff || typeof tariff !== 'object' || Object.keys(tariff).length !== Object.keys(DEFAULT_TARIFF).length ||
      typeof tariff.version !== 'string' || !/^[A-Za-z0-9_.-]{1,80}$/.test(tariff.version) ||
      !Object.keys(DEFAULT_TARIFF).filter(key => key !== 'version').every(key => {
        const n = tariff[key as keyof Tariff]; return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 && n <= 1_000_000_000;
      }) || tariff.roundingVnd < 1 || tariff.volumetricDivisor < 1) throw new Error('Invalid SHIPMENT_PRICE_TARIFF_JSON');
  return { ...tariff };
}
export function calculatePrice(payload: QuotedPayload, distanceMeters: number, tariff: Tariff, distanceSource: PriceSnapshot['distanceSource'] = 'VIETMAP_MOTORCYCLE'): PriceSnapshot {
  if (!Number.isFinite(distanceMeters) || distanceMeters < 0 || distanceMeters > 50_000_000) throw new Error('Invalid route distance');
  const d = payload.packageDimensionsCm, actualWeightKg = payload.packageWeightKg!;
  const volumetricWeightKg = d.length * d.width * d.height / tariff.volumetricDivisor;
  const chargeableWeightKg = Math.max(actualWeightKg, volumetricWeightKg);
  // Decimal measurements can put an exact dong boundary a few binary ULPs above its value.
  const ceilVnd = (value: number) => Math.max(0, Math.ceil(value - Number.EPSILON * Math.max(1, Math.abs(value)) * 8));
  const distanceFeeVnd = ceilVnd(Math.max(0, distanceMeters - tariff.includedDistanceMeters) * tariff.perKmVnd / 1000);
  const weightFeeVnd = ceilVnd(Math.max(0, chargeableWeightKg - tariff.includedWeightKg) * tariff.perKgVnd);
  const subtotal = tariff.baseFareVnd + distanceFeeVnd + weightFeeVnd;
  const totalVnd = Math.ceil(subtotal / tariff.roundingVnd) * tariff.roundingVnd;
  if (!Number.isSafeInteger(totalVnd) || totalVnd > 2_000_000_000) invalidField('packageDimensionsCm', 'Package exceeds supported price range');
  const platformFeeVnd = Math.round(totalVnd * 20 / 100);
  return { currency: 'VND', tariff: { ...tariff }, distanceSource, distanceMeters,
    dimensionsCm: { ...d }, actualWeightKg, volumetricWeightKg, chargeableWeightKg,
    baseFareVnd: tariff.baseFareVnd, distanceFeeVnd, weightFeeVnd, roundingAdjustmentVnd: totalVnd - subtotal,
    totalVnd, platformPercent: 20, driverPercent: 80, platformFeeVnd, driverEarningsVnd: totalVnd - platformFeeVnd };
}
