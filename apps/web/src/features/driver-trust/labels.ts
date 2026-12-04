import type { EvidenceKind } from '../../api/endpoints/driver-trust'

export const evidenceLabels: Record<EvidenceKind, string> = { PICKUP_SELFIE: 'Ảnh rõ mặt tài xế', PICKUP_PARCEL: 'Kiện hàng khi lấy', DELIVERY_PARCEL: 'Kiện hàng khi bàn giao' }
export const reportStateLabels = { OPEN: 'Đã tiếp nhận', IN_REVIEW: 'Đang xác minh', RESOLVED: 'Đã xử lý', DISMISSED: 'Đã kết thúc xác minh' } as const
