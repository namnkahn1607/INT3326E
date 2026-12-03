import { invalidField } from '../shipments/dto/create-shipment.dto';

export interface CustomerProfile { fullName: string; email: string; phone: string | null }
export interface CustomerProfilePatch { fullName?: string; phone?: string | null }
export interface CustomerSettings extends CustomerProfile {
  companyName: string | null;
  createdAt: string;
  shipmentCount: number;
  avatarVersion: string | null;
}
export interface CustomerSettingsPatch extends CustomerProfilePatch { companyName?: string | null }
interface AdministrativeArea { code: number; name: string }
export interface CustomerDefaultAddress {
  street: string;
  area: string;
  details: string;
  point: { lat: number; lng: number };
  divisions: { province: AdministrativeArea; district: AdministrativeArea; ward: AdministrativeArea } | null;
}

export function noQuery(query: Record<string, unknown>): void {
  if (Object.keys(query).length) invalidField('query', 'Tham số truy vấn không được hỗ trợ');
}

function object(value: unknown, field: string, keys: string[]): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) invalidField(field, 'Phải là một đối tượng');
  const result = value as Record<string, unknown>;
  if (Object.keys(result).some(key => !keys.includes(key))) invalidField(field, 'Có trường không được hỗ trợ');
  return result;
}

function text(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string') invalidField(field, 'Phải là chuỗi ký tự');
  const result = value.trim();
  const length = Array.from(result).length;
  if (length < min || length > max || result.includes(String.fromCharCode(0))) invalidField(field, `Độ dài phải từ ${min} đến ${max} ký tự hợp lệ`);
  return result;
}

export function parseCustomerProfilePatch(value: unknown): CustomerProfilePatch {
  const body = object(value, 'body', ['fullName', 'phone']);
  if (!Object.keys(body).length) invalidField('body', 'Cần có thông tin cần cập nhật');
  const patch: CustomerProfilePatch = {};
  if ('fullName' in body) patch.fullName = text(body.fullName, 'fullName', 2, 100);
  if ('phone' in body) {
    patch.phone = body.phone === null ? null : text(body.phone, 'phone', 9, 16);
    if (patch.phone !== null && !/^\+?\d{9,15}$/.test(patch.phone)) invalidField('phone', 'Số điện thoại không hợp lệ');
  }
  return patch;
}

export function parseCustomerSettingsPatch(value: unknown): CustomerSettingsPatch {
  const body = object(value, 'body', ['fullName', 'phone', 'companyName']);
  if (!Object.keys(body).length) invalidField('body', 'Cần có thông tin cần cập nhật');
  const profile = Object.fromEntries(Object.entries(body).filter(([key]) => key !== 'companyName'));
  const patch: CustomerSettingsPatch = Object.keys(profile).length ? parseCustomerProfilePatch(profile) : {};
  if ('companyName' in body) patch.companyName = body.companyName === null ? null : text(body.companyName, 'companyName', 0, 100) || null;
  return patch;
}

function area(value: unknown, field: string): AdministrativeArea {
  const body = object(value, field, ['code', 'name']);
  if (!Number.isSafeInteger(body.code) || Number(body.code) <= 0) invalidField(field + '.code', 'Mã khu vực không hợp lệ');
  return { code: body.code as number, name: text(body.name, field + '.name', 1, 100) };
}

export function parseCustomerDefaultAddress(value: unknown): CustomerDefaultAddress {
  const body = object(value, 'body', ['street', 'area', 'details', 'point', 'divisions']);
  const point = object(body.point, 'point', ['lat', 'lng']);
  for (const [key, max] of [['lat', 90], ['lng', 180]] as const) {
    if (typeof point[key] !== 'number' || !Number.isFinite(point[key]) || Math.abs(point[key]) > max) {
      invalidField('point.' + key, 'Tọa độ không hợp lệ');
    }
  }
  let divisions: CustomerDefaultAddress['divisions'] = null;
  if (body.divisions !== null && body.divisions !== undefined) {
    const value = object(body.divisions, 'divisions', ['province', 'district', 'ward']);
    divisions = { province: area(value.province, 'divisions.province'), district: area(value.district, 'divisions.district'),
      ward: area(value.ward, 'divisions.ward') };
  }
  const address = { street: text(body.street, 'street', 1, 255), area: text(body.area, 'area', 0, 255),
    details: text(body.details, 'details', 0, 500), point: { lat: point.lat as number, lng: point.lng as number }, divisions };
  const combined = [address.details, address.street, address.area].filter(Boolean).join(', ');
  if (Array.from(combined).length < 5 || Array.from(combined).length > 255) {
    invalidField('street', 'Địa chỉ đầy đủ cần từ 5 đến 255 ký tự để dùng khi tạo đơn');
  }
  return address;
}

export function parseNotificationReadReceipts(value: unknown): string[] {
  const body = object(value, 'body', ['notificationIds']);
  if (!Array.isArray(body.notificationIds) || body.notificationIds.length < 1 || body.notificationIds.length > 100 ||
    !body.notificationIds.every(id => typeof id === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id))) {
    invalidField('notificationIds', 'Cần từ 1 đến 100 mã thông báo UUID hợp lệ');
  }
  return [...new Set((body.notificationIds as string[]).map(id => id.toLowerCase()))];
}
