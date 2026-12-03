import { invalidField } from '../shipments/dto/create-shipment.dto';
import type { ShipmentResponseDto, ShipmentStatus } from '../shipments/dto/shipment-response.dto';

export interface CustomerProfile {
  id: string; name: string; email: string; phone: string | null; createdAt: string; updatedAt: string;
}
export interface CustomerOverview {
  generatedAt: string;
  counts: Record<ShipmentStatus, number> & { total: number; active: number; completed: number; overdue: number };
  activeShipments: { data: ShipmentResponseDto[]; hasMore: boolean; limit: number };
}

export function profileUpdate(body: unknown): Partial<Pick<CustomerProfile, 'name' | 'phone'>> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) invalidField('body', 'Must be an object');
  const value = body as Record<string, unknown>;
  if (!Object.keys(value).length || Object.keys(value).some(key => !['name', 'phone'].includes(key))) invalidField('body', 'Only name and phone may be updated');
  const result: Partial<Pick<CustomerProfile, 'name' | 'phone'>> = {};
  if (Object.hasOwn(value, 'name')) {
    if (typeof value.name !== 'string' || Array.from(value.name.trim()).length < 2 || Array.from(value.name.trim()).length > 100) invalidField('name', 'Must contain 2 to 100 characters after trimming');
    result.name = (value.name as string).trim();
  }
  if (Object.hasOwn(value, 'phone')) {
    if (value.phone !== null && (typeof value.phone !== 'string' || !/^\+?[0-9]{9,15}$/.test(value.phone.trim()))) invalidField('phone', 'Must be null or contain 9 to 15 digits, optionally prefixed with +');
    result.phone = value.phone === null ? null : (value.phone as string).trim();
  }
  return result;
}
export function overviewLimit(query: Record<string, unknown>): number {
  if (Object.keys(query).some(key => key !== 'activeLimit')) invalidField('query', 'Unknown overview query field');
  if (query.activeLimit === undefined) return 5;
  if (typeof query.activeLimit !== 'string' || !/^(?:[1-9]|1[0-9]|20)$/.test(query.activeLimit)) invalidField('activeLimit', 'Must be an integer from 1 to 20');
  return Number(query.activeLimit);
}
export function noCustomerQuery(query: Record<string, unknown>): void {
  if (Object.keys(query).length) invalidField('query', 'Query fields are not supported');
}
