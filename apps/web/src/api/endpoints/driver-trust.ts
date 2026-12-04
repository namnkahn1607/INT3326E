import { ApiError, apiClient } from '../client'
import { isRecord } from './pagination'
import { isShipmentId, isUserId } from './shipments'

export type EvidenceKind = 'PICKUP_SELFIE' | 'PICKUP_PARCEL' | 'DELIVERY_PARCEL'
export type AvatarReviewStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUPERSEDED'
export type DriverReportState = 'OPEN' | 'IN_REVIEW' | 'RESOLVED' | 'DISMISSED'
export interface AvatarSubmission { id: string; driverId: string; status: AvatarReviewStatus; createdAt: string; reviewedAt: string | null; reason: string | null; driverName?: string }
export interface AvatarReview { approved: AvatarSubmission | null; pending: AvatarSubmission | null; latest: AvatarSubmission | null }
export interface DriverReference { id: string; driverId: string; driverName: string; avatarSubmissionId: string; createdAt: string; receiptConfirmedAt: string | null; legacy: boolean }
export interface EvidencePhoto { id: string; referenceId: string; kind: EvidenceKind; uploadedAt: string; sealedAt: string | null }
export interface DriverReport { id: string; referenceId: string; state: DriverReportState; description: string; resolution: string | null; createdAt: string; updatedAt: string;
  shipmentId?: string; driverId?: string; trackingNumber?: string; driverName?: string; customerName?: string }
export interface ShipmentEvidence { enabled: true; shipmentId: string; referenceId: string | null; receiptRequired: boolean; requiredKinds: EvidenceKind[];
  references: DriverReference[]; evidence: EvidencePhoto[]; reports: DriverReport[]; nextCursor: string | null }
export interface TrustPage<T> { data: T[]; nextCursor: string | null }
export interface DriverAccess {
  driver: { id: string; name: string; email: string; phone: string | null }
  access: { suspended: boolean; desiredSuspended: boolean; firebaseSynced: boolean; reason: string | null; updatedAt: string | null }
  activeShipmentCount: number; activeShipments: {id: string; trackingNumber: string; status: 'ASSIGNED' | 'PICKED_UP'}[]
  history: {id: string; suspended: boolean; reason: string; reportId: string | null; createdAt: string; adminName: string}[]
  cleanupPending?: boolean
}
export interface ReportDetail { report: DriverReport; reference: DriverReference; evidence: EvidencePhoto[];
  history: {id: string; fromState: DriverReportState; toState: DriverReportState; reason: string; createdAt: string; adminName: string}[] }
const invalid = () => new ApiError(200, 'INVALID_RESPONSE')
const uuid = (v: unknown): v is string => typeof v === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(v)
const date = (v: unknown): v is string => typeof v === 'string' && Number.isFinite(Date.parse(v))
const textOrNull = (v: unknown) => v === null || typeof v === 'string'
const dateOrNull = (v: unknown) => v === null || date(v)
const kind = (v: unknown) => ['PICKUP_SELFIE', 'PICKUP_PARCEL', 'DELIVERY_PARCEL'].includes(String(v))
function avatar(v: unknown): AvatarSubmission {
  if (!isRecord(v) || !uuid(v.id) || !isUserId(v.driverId) || !['PENDING', 'APPROVED', 'REJECTED', 'SUPERSEDED'].includes(String(v.status)) || !date(v.createdAt) || !dateOrNull(v.reviewedAt) || !textOrNull(v.reason)) throw invalid()
  return v as unknown as AvatarSubmission
}
function reference(v: unknown): DriverReference {
  if (!isRecord(v) || !uuid(v.id) || !isUserId(v.driverId) || typeof v.driverName !== 'string' || !uuid(v.avatarSubmissionId) || !date(v.createdAt) || !dateOrNull(v.receiptConfirmedAt) || typeof v.legacy !== 'boolean') throw invalid()
  return v as unknown as DriverReference
}
function photo(v: unknown): EvidencePhoto {
  if (!isRecord(v) || !uuid(v.id) || !uuid(v.referenceId) || !kind(v.kind) || !date(v.uploadedAt) || !dateOrNull(v.sealedAt)) throw invalid()
  return v as unknown as EvidencePhoto
}
function report(v: unknown): DriverReport {
  if (!isRecord(v) || !uuid(v.id) || !uuid(v.referenceId) || !['OPEN', 'IN_REVIEW', 'RESOLVED', 'DISMISSED'].includes(String(v.state)) || typeof v.description !== 'string' || !textOrNull(v.resolution) || !date(v.createdAt) || !date(v.updatedAt)) throw invalid()
  return v as unknown as DriverReport
}
function page<T>(v: unknown, parse: (row: unknown) => T): TrustPage<T> {
  if (!isRecord(v) || !Array.isArray(v.data) || v.data.length > 20 || !(v.nextCursor === null || typeof v.nextCursor === 'string' && v.nextCursor.length > 0)) throw invalid()
  return { data: v.data.map(parse), nextCursor: v.nextCursor }
}
function shipmentPath(id: string) { if (!isShipmentId(id)) throw new ApiError(400, 'INVALID_SHIPMENT_ID'); return '/shipments/' + encodeURIComponent(id) }
function driverPath(id: string) { if (!isUserId(id)) throw new ApiError(400, 'INVALID_DRIVER_ID'); return '/admin/driver-trust/drivers/' + encodeURIComponent(id) }
function objectPath(id: string) { if (!uuid(id)) throw new ApiError(400, 'INVALID_REFERENCE_ID'); return encodeURIComponent(id) }
function queryPage(key: string, value: string, cursor?: string) { const p = new URLSearchParams({ [key]: value }); if (cursor) p.set('cursor', cursor); return '?' + p }
export async function getDriverTrustConfig(signal?: AbortSignal) {
  const v = await apiClient<unknown>('/driver-trust/config', { signal, expectedStatus: 200 })
  if (!isRecord(v) || typeof v.enabled !== 'boolean') throw invalid()
  return { enabled: v.enabled }
}
export async function getAvatarReview(signal?: AbortSignal, driverId?: string): Promise<AvatarReview> {
  const v = await apiClient<unknown>(driverId ? driverPath(driverId) + '/avatar-review' : '/drivers/me/avatar-review', { signal, expectedStatus: 200 })
  if (!isRecord(v)) throw invalid()
  return { approved: v.approved === null ? null : avatar(v.approved), pending: v.pending === null ? null : avatar(v.pending), latest: v.latest === null ? null : avatar(v.latest) }
}
export async function submitDriverAvatar(file: File, signal?: AbortSignal) {
  const body = new FormData(); body.set('file', file)
  const result = avatar(await apiClient<unknown>('/drivers/me/avatar-submissions', { method: 'POST', body, signal, expectedStatus: 201 }))
  if (result.status !== 'PENDING') throw invalid()
  return result
}
export const getTrustAvatarImage = (id: string, signal?: AbortSignal) => apiClient<Blob>('/driver-trust/avatars/' + objectPath(id) + '/content', { signal, expectedStatus: 200, responseType: 'blob' })
export const getEvidenceImage = (shipmentId: string, id: string, signal?: AbortSignal) => apiClient<Blob>(shipmentPath(shipmentId) + '/evidence/' + objectPath(id) + '/content', { signal, expectedStatus: 200, responseType: 'blob' })
export async function getShipmentEvidence(id: string, signal?: AbortSignal, cursor?: string): Promise<ShipmentEvidence> {
  const v = await apiClient<unknown>(shipmentPath(id) + '/evidence' + (cursor ? '?' + new URLSearchParams({ cursor }) : ''), { signal, expectedStatus: 200 })
  if (!isRecord(v) || v.enabled !== true || v.shipmentId !== id || !(v.referenceId === null || uuid(v.referenceId)) || typeof v.receiptRequired !== 'boolean' ||
    !Array.isArray(v.requiredKinds) || !v.requiredKinds.every(kind) || !Array.isArray(v.references) || !Array.isArray(v.evidence) || !Array.isArray(v.reports) || !(v.nextCursor === null || typeof v.nextCursor === 'string')) throw invalid()
  const result = { ...v, references: v.references.map(reference), evidence: v.evidence.map(photo), reports: v.reports.map(report) } as ShipmentEvidence
  const refs = new Set(result.references.map(row => row.id))
  if (refs.size !== result.references.length || !cursor && result.referenceId !== null && !refs.has(result.referenceId) ||
    result.evidence.some(row => !refs.has(row.referenceId)) || result.reports.some(row => !refs.has(row.referenceId)) ||
    new Set(result.evidence.map(row => row.id)).size !== result.evidence.length ||
    new Set(result.evidence.map(row => row.referenceId + ':' + row.kind)).size !== result.evidence.length ||
    new Set(result.requiredKinds).size !== result.requiredKinds.length) throw invalid()
  return result
}
export async function uploadShipmentEvidence(id: string, evidenceKind: EvidenceKind, blob: Blob, signal?: AbortSignal) {
  const body = new FormData(); body.set('file', blob, 'capture.jpg')
  const result = photo(await apiClient<unknown>(shipmentPath(id) + '/evidence/' + evidenceKind, { method: 'PUT', body, signal, expectedStatus: 200 }))
  if (result.kind !== evidenceKind) throw invalid()
  return result
}
export async function confirmHandoverReceipt(id: string, signal?: AbortSignal) {
  const v = await apiClient<unknown>(shipmentPath(id) + '/handover-receipt', { method: 'POST', body: '{}', signal, expectedStatus: 200 })
  if (!isRecord(v) || v.received !== true) throw invalid()
}
export async function createDriverReport(shipmentId: string, referenceId: string, description: string, signal?: AbortSignal) {
  objectPath(referenceId)
  const result = report(await apiClient<unknown>(shipmentPath(shipmentId) + '/driver-reports', { method: 'POST', body: JSON.stringify({ referenceId, description }), signal, expectedStatus: 201 }))
  if (result.referenceId !== referenceId) throw invalid()
  return result
}
export async function getAvatarSubmissions(status: AvatarReviewStatus = 'PENDING', cursor?: string, signal?: AbortSignal) {
  return page(await apiClient<unknown>('/admin/driver-trust/avatar-submissions' + queryPage('status', status, cursor), { signal, expectedStatus: 200 }), avatar)
}
export async function reviewDriverAvatar(id: string, decision: 'APPROVED' | 'REJECTED', reason: string, signal?: AbortSignal) {
  const result = avatar(await apiClient<unknown>('/admin/driver-trust/avatar-submissions/' + objectPath(id) + '/review', { method: 'POST', body: JSON.stringify({ decision, ...(reason.trim() ? { reason: reason.trim() } : {}) }), signal, expectedStatus: 200 }))
  if (result.id !== id || result.status !== decision) throw invalid()
  return result
}
export async function getDriverReports(state: DriverReportState = 'OPEN', cursor?: string, signal?: AbortSignal) {
  return page(await apiClient<unknown>('/admin/driver-trust/reports' + queryPage('state', state, cursor), { signal, expectedStatus: 200 }), report)
}
export async function getDriverReportDetail(id: string, signal?: AbortSignal): Promise<ReportDetail> {
  const v = await apiClient<unknown>('/admin/driver-trust/reports/' + objectPath(id), { signal, expectedStatus: 200 })
  if (!isRecord(v) || !Array.isArray(v.evidence) || !Array.isArray(v.history) || !v.history.every(row => isRecord(row) && uuid(row.id) && typeof row.reason === 'string' && typeof row.adminName === 'string' && date(row.createdAt))) throw invalid()
  const result = { report: report(v.report), reference: reference(v.reference), evidence: v.evidence.map(photo), history: v.history as ReportDetail['history'] }
  if (result.report.id !== id || !isShipmentId(result.report.shipmentId) || result.report.driverId !== result.reference.driverId ||
    result.report.referenceId !== result.reference.id || result.evidence.some(row => row.referenceId !== result.reference.id)) throw invalid()
  return result
}
export async function updateDriverReport(id: string, state: Exclude<DriverReportState, 'OPEN'>, reason: string, signal?: AbortSignal) {
  const result = report(await apiClient<unknown>('/admin/driver-trust/reports/' + objectPath(id), { method: 'PATCH', body: JSON.stringify({ state, reason }), signal, expectedStatus: 200 }))
  if (result.id !== id || result.state !== state) throw invalid()
  return result
}
function access(v: unknown, id: string): DriverAccess {
  if (!isRecord(v) || !isRecord(v.driver) || v.driver.id !== id || typeof v.driver.name !== 'string' || typeof v.driver.email !== 'string' || !textOrNull(v.driver.phone) ||
    !isRecord(v.access) || !['suspended', 'desiredSuspended', 'firebaseSynced'].every(key => typeof (v.access as Record<string, unknown>)[key] === 'boolean') || !textOrNull(v.access.reason) || !dateOrNull(v.access.updatedAt) ||
    !Number.isSafeInteger(v.activeShipmentCount) || (v.activeShipmentCount as number) < 0 || !Array.isArray(v.activeShipments) || !v.activeShipments.every(row => isRecord(row) && isShipmentId(row.id) && typeof row.trackingNumber === 'string' && ['ASSIGNED', 'PICKED_UP'].includes(String(row.status))) ||
    !Array.isArray(v.history) || !v.history.every(row => isRecord(row) && uuid(row.id) && typeof row.suspended === 'boolean' && typeof row.reason === 'string' && typeof row.adminName === 'string' && date(row.createdAt))) throw invalid()
  return v as unknown as DriverAccess
}
export async function getDriverAccess(id: string, signal?: AbortSignal) { return access(await apiClient<unknown>(driverPath(id), { signal, expectedStatus: 200 }), id) }
export async function setDriverAccess(id: string, suspended: boolean, reason: string, reportId?: string, signal?: AbortSignal) {
  return access(await apiClient<unknown>(driverPath(id) + '/access', { method: 'PATCH', body: JSON.stringify({ suspended, reason, ...(reportId ? { reportId } : {}) }), signal, expectedStatus: 200 }), id)
}
export async function retryDriverAccessSync(id: string, signal?: AbortSignal) { return access(await apiClient<unknown>(driverPath(id) + '/access-sync', { method: 'POST', body: '{}', signal, expectedStatus: 200 }), id) }
export async function getHandoverDrivers(cursor?: string, signal?: AbortSignal) {
  return page(await apiClient<unknown>('/admin/driver-trust/eligible-drivers' + (cursor ? '?' + new URLSearchParams({ cursor }) : ''), { signal, expectedStatus: 200 }), row => {
    if (!isRecord(row) || !isUserId(row.id) || typeof row.name !== 'string') throw invalid()
    return row as unknown as { id: string; name: string }
  })
}
export async function transferDriverShipment(oldDriverId: string, shipmentId: string, driverId: string, reason: string, signal?: AbortSignal) {
  shipmentPath(shipmentId); driverPath(driverId)
  const v = await apiClient<unknown>(driverPath(oldDriverId) + '/handovers', { method: 'POST', body: JSON.stringify({ shipmentId, driverId, reason }), signal, expectedStatus: 200 })
  if (!isRecord(v) || v.transferred !== true || v.shipmentId !== shipmentId || v.driverId !== driverId || !['ASSIGNED', 'PICKED_UP'].includes(String(v.status))) throw invalid()
}
