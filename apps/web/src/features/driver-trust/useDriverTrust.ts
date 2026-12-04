import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../api/client'
import { getDriverTrustConfig, getShipmentEvidence, type ShipmentEvidence } from '../../api/endpoints/driver-trust'
import { useAuth } from '../auth/useAuth'

export function driverTrustError(cause: unknown) {
  if (cause instanceof ApiError) {
    if (cause.code === 'DRIVER_AVATAR_NOT_APPROVED') return 'Ảnh đại diện tài xế cần được quản trị viên duyệt trước khi nhận đơn.'
    if (cause.code === 'AVATAR_REVIEW_STALE') return 'Ảnh đã thay đổi hoặc được xử lý. Hãy tải lại danh sách trước khi duyệt.'
    if (cause.code === 'DRIVER_SUSPENDED') return 'Tài khoản tài xế đang bị khóa. Vui lòng liên hệ quản trị viên.'
    if (cause.code === 'SHIPMENT_EVIDENCE_REQUIRED') return 'Cần chụp và tải đủ ảnh minh chứng trước khi xác nhận.'
    if (cause.code === 'HANDOVER_RECEIPT_REQUIRED') return 'Tài xế cần xác nhận nhận bàn giao trước khi giao hàng.'
    if (cause.code === 'EVIDENCE_FINALIZED') return 'Ảnh đã được xác nhận. Không thể thay ảnh của bước đã hoàn tất.'
    if (cause.status === 401) return 'Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.'
    if (cause.status === 403) return 'Tài khoản không có quyền thực hiện thao tác này.'
    if (cause.status === 413) return 'Ảnh quá lớn. Vui lòng chọn ảnh nhỏ hơn hoặc chụp lại.'
    if (cause.status === 415) return 'Chỉ nhận ảnh JPG, PNG hoặc WebP.'
    if (cause.status === 400) return 'Thông tin hoặc ảnh chưa hợp lệ. Vui lòng kiểm tra lại.'
    if (cause.status === 404) return 'Thông tin không còn khả dụng hoặc bạn không có quyền xem.'
    if (cause.status === 409) return 'Thông tin đã thay đổi. Hãy tải lại trước khi tiếp tục.'
  }
  return 'Chưa hoàn tất thao tác. Kiểm tra kết nối và thử lại.'
}
export function useDriverTrustConfig() {
  const { user } = useAuth()
  const actor = user?.id ?? ''
  const [revision, setRevision] = useState(0)
  const [state, setState] = useState<{ actor: string; enabled: boolean | null; error: string }>({ actor: '', enabled: null, error: '' })
  useEffect(() => {
    if (!actor) return
    const controller = new AbortController()
    void getDriverTrustConfig(controller.signal).then(value => {
      if (!controller.signal.aborted) setState({ actor, enabled: value.enabled, error: '' })
    }).catch(cause => {
      if (!controller.signal.aborted) setState({ actor, enabled: cause instanceof ApiError && cause.status === 404 ? false : null,
        error: cause instanceof ApiError && cause.status === 404 ? '' : driverTrustError(cause) })
    })
    return () => controller.abort()
  }, [actor, revision])
  return { enabled: state.actor === actor ? state.enabled : null, error: state.actor === actor ? state.error : '',
    retry: useCallback(() => setRevision(value => value + 1), []) }
}
export function useShipmentEvidence(shipmentId: string | undefined, status?: string) {
  const { user } = useAuth()
  const config = useDriverTrustConfig()
  const retryConfig = config.retry
  const actor = user?.id ?? ''
  const [revision, setRevision] = useState(0)
  const [result, setResult] = useState<{ key: string; data: ShipmentEvidence | null; error: string }>({ key: '', data: null, error: '' })
  const key = `${actor}:${shipmentId}:${status}:${revision}`
  useEffect(() => {
    if (!actor || !shipmentId || !config.enabled) return
    const controller = new AbortController()
    void getShipmentEvidence(shipmentId, controller.signal).then(data => {
      if (!controller.signal.aborted) setResult({ key, data, error: '' })
    }).catch(cause => { if (!controller.signal.aborted) setResult({ key, data: null, error: driverTrustError(cause) }) })
    return () => controller.abort()
  }, [actor, shipmentId, config.enabled, key])
  return { enabled: config.enabled, data: result.key === key ? result.data : null,
    error: config.error || (result.key === key ? result.error : ''),
    refresh: useCallback(() => { retryConfig(); setRevision(value => value + 1) }, [retryConfig]) }
}
