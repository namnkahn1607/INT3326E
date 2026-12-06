import type { AvatarSubmission, DriverReference, EvidencePhoto, ShipmentEvidence } from '../../api/endpoints/driver-trust'
import type { UserProfile } from '../auth/context'

export const trustDriverId = 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAX'
export const trustShipmentId = 'sh_01ARZ3NDEKTSV4RRFFQ69G5FAV'
export const trustAvatar: AvatarSubmission = { id: '10a00000-0000-4000-8000-000000000001', driverId: trustDriverId, status: 'APPROVED', createdAt: '2026-12-04T00:00:00.000Z', reviewedAt: '2026-12-04T00:01:00.000Z', reason: null, driverName: 'Nguyễn An' }
export const trustPending: AvatarSubmission = { ...trustAvatar, id: '10a00000-0000-4000-8000-000000000002', status: 'PENDING', reviewedAt: null }
export const trustReference: DriverReference = { id: '20a00000-0000-4000-8000-000000000001', driverId: trustDriverId, driverName: 'Nguyễn An', avatarSubmissionId: trustAvatar.id, createdAt: '2026-12-04T00:02:00.000Z', receiptConfirmedAt: null, legacy: false }
export const trustSelfie: EvidencePhoto = { id: '30a00000-0000-4000-8000-000000000001', referenceId: trustReference.id, kind: 'PICKUP_SELFIE', uploadedAt: '2026-12-04T00:03:00.000Z', sealedAt: null }
export const trustParcel: EvidencePhoto = { ...trustSelfie, id: '30a00000-0000-4000-8000-000000000002', kind: 'PICKUP_PARCEL' }
export const trustSummary: ShipmentEvidence = { enabled: true, shipmentId: trustShipmentId, referenceId: trustReference.id, receiptRequired: false, requiredKinds: ['PICKUP_SELFIE', 'PICKUP_PARCEL'], references: [trustReference], evidence: [], reports: [], nextCursor: null }
export const trustUser: UserProfile = { id: 'trust-driver-firebase', email: 'driver@example.test', role: 'DRIVER', fullName: 'Nguyễn An', displayName: 'Nguyễn An' }
