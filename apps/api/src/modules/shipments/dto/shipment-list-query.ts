import { createHash } from 'node:crypto';
import { UserRole } from '../../auth/enums/user-role.enum';
import type { BusinessUser } from '../../users/entities/user.entity';
import { invalidField } from './create-shipment.dto';
import { SHIPMENT_STATUSES, type ShipmentStatus } from './shipment-response.dto';

export const SHIPMENT_ID = /^sh_[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
export const BUSINESS_USER_ID = /^usr_[0-7][0-9A-HJKMNP-TV-Z]{25}$/;
const TRACKING_NUMBER = /^PF\d{8}[0-9A-HJKMNP-TV-Z]{6}$/;
const CURSOR_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}Z$/;

export interface ShipmentCursor { createdAt: string; id: string }
export interface ShipmentListQuery {
  limit: number;
  status: ShipmentStatus | null;
  trackingNumber: string | null;
  search?: string | null;
  driverSearch?: string;
  driverView?: 'active' | 'history';
  after: ShipmentCursor | null;
}

export function parseShipmentId(id: string): string {
  if (!SHIPMENT_ID.test(id)) invalidField('shipmentId', 'Mã đơn phải có dạng sh_ULID');
  return id;
}

function cursorScope(actor: BusinessUser, query: ShipmentListQuery): string {
  const filter = query.driverSearch === undefined
    ? query.search
    : { driverSearch: createHash('sha256').update(query.driverSearch).digest('base64url') };
  return JSON.stringify([actor.role, actor.id, query.status, query.trackingNumber, ...(filter ? [filter] : []), ...(query.driverView ? [{ driverView: query.driverView }] : [])]);
}

export function encodeShipmentCursor(actor: BusinessUser, query: ShipmentListQuery, after: ShipmentCursor): string {
  return Buffer.from(JSON.stringify({ v: 1, scope: cursorScope(actor, query), ...after })).toString('base64url');
}

export function parseShipmentSearch(body: unknown): string {
  if (!body || typeof body !== 'object' || Object.keys(body).join(',') !== 'search' ||
      !('search' in body) || typeof body.search !== 'string') {
    invalidField('search', 'Cần cung cấp một từ khóa tìm kiếm');
  }
  const keyword = body.search.trim();
  const search = keyword.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[Đđ]/g, 'd').toLowerCase().trim();
  if (!search || keyword.includes('\0') || Array.from(keyword).length > 255) {
    invalidField('search', 'Từ khóa tìm kiếm phải có từ 1 đến 255 ký tự hợp lệ');
  }
  return search;
}

/** SQL predicate matching a normalized driver keyword against a substring of code, addresses, or recipient name. */
export function driverShipmentSearchClause(param: string): string {
  return `(${param}::text IS NULL OR strpos(lower(s."trackingCode"), ${param}) > 0 OR EXISTS (
    SELECT 1 FROM unnest(ARRAY[s."pickupAddress", s."deliveryAddress", s."recipientName"]) AS fields(value)
    WHERE strpos(lower(translate(regexp_replace(normalize(fields.value, NFD), '[\u0300-\u036f]', '', 'g'), 'Đđ', 'Dd')), ${param}) > 0
  ))`;
}

export function parseShipmentListQuery(raw: Record<string, unknown>, actor: BusinessUser, driverSearch?: string): ShipmentListQuery {
  const allowed = ['limit', 'cursor', 'status', 'trackingNumber', 'driverView'];
  if (driverSearch === undefined) allowed.push('search');
  if (Object.keys(raw).some(key => !allowed.includes(key))) {
    invalidField('query', 'Tham số truy vấn không được hỗ trợ');
  }
  let limit = 20;
  if (raw.limit !== undefined) {
    if (typeof raw.limit !== 'string' || !/^[1-9]\d{0,2}$/.test(raw.limit) || Number(raw.limit) > 100) {
      invalidField('limit', 'Phải là số nguyên từ 1 đến 100');
    }
    limit = Number(raw.limit);
  }
  if (raw.status !== undefined && (typeof raw.status !== 'string' || !SHIPMENT_STATUSES.includes(raw.status as ShipmentStatus))) {
    invalidField('status', 'Trạng thái đơn không hợp lệ');
  }
  if (raw.trackingNumber !== undefined && (typeof raw.trackingNumber !== 'string' || !TRACKING_NUMBER.test(raw.trackingNumber))) {
    invalidField('trackingNumber', 'Phải nhập đầy đủ mã vận đơn đúng định dạng');
  }
  const driverView = raw.driverView;
  if (driverView !== undefined && (actor.role !== UserRole.DRIVER || (driverView !== 'active' && driverView !== 'history'))) {
    invalidField('driverView', 'Chỉ tài xế có thể chọn active hoặc history');
  }
  const query: ShipmentListQuery = { limit, status: raw.status as ShipmentStatus ?? null,
    trackingNumber: raw.trackingNumber as string ?? null, after: null, driverView };
  if (driverSearch !== undefined) query.driverSearch = driverSearch;
  if (raw.search !== undefined) {
    if (typeof raw.search !== 'string' || Array.from(raw.search.trim()).length < 1 || Array.from(raw.search.trim()).length > 100 || raw.search.includes(String.fromCharCode(0))) {
      invalidField('search', 'Cần từ 1 đến 100 ký tự tìm kiếm');
    }
    query.search = raw.search.trim();
  }
  if (raw.cursor === undefined) return query;
  try {
    const token = raw.cursor;
    if (typeof token !== 'string' || token.length > 1024 || !/^[A-Za-z0-9_-]+$/.test(token)) throw new Error();
    const bytes = Buffer.from(token, 'base64url');
    if (bytes.toString('base64url') !== token) throw new Error();
    const value = JSON.parse(bytes.toString('utf8'));
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        Object.keys(value).sort().join(',') !== 'createdAt,id,scope,v' ||
        value.v !== 1 || value.scope !== cursorScope(actor, query) ||
        typeof value.id !== 'string' || !SHIPMENT_ID.test(value.id) ||
        typeof value.createdAt !== 'string' || !CURSOR_TIME.test(value.createdAt) || value.createdAt.startsWith('0000')) throw new Error();
    const milliseconds = `${value.createdAt.slice(0, 23)}Z`;
    if (new Date(milliseconds).toISOString() !== milliseconds) throw new Error();
    query.after = { createdAt: value.createdAt, id: value.id };
    return query;
  } catch {
    invalidField('cursor', 'Cursor không hợp lệ hoặc không khớp bộ lọc hiện tại');
  }
}

// SQL luôn lọc theo quyền hiện tại; cursor chỉ giữ vị trí phân trang, không cấp thêm quyền.
export function shipmentScope(actor: BusinessUser): [string, string | null] {
  return [actor.role, actor.role === UserRole.ADMIN ? null : actor.id];
}
