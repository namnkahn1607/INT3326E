import { ApiError } from '../../api/client'

export function driverShipmentError(cause: unknown): string {
  if (cause instanceof ApiError) {
    if (cause.code === 'DRIVER_SUSPENDED') return 'Tài khoản tài xế đang bị khóa. Vui lòng liên hệ quản trị viên.'
    if (cause.code === 'SHIPMENT_EVIDENCE_REQUIRED') return 'Cần chụp và tải đủ ảnh minh chứng trước khi xác nhận.'
    if (cause.code === 'HANDOVER_RECEIPT_REQUIRED') return 'Cần xác nhận nhận bàn giao trước khi giao hàng.'
    if (cause.status === 401) return 'Phiên đăng nhập không hợp lệ. Hãy đăng nhập lại.'
    if (cause.status === 403) return 'Bạn không còn quyền thao tác với đơn này. Đơn có thể đã được phân công lại.'
    if (cause.code === 'USER_NOT_PROVISIONED') return 'Tài khoản chưa được liên kết với tài xế. Liên hệ quản trị viên.'
    if (cause.code === 'INVALID_SHIPMENT_ID') return 'Đường dẫn đơn hàng không hợp lệ.'
    if (cause.status === 404) return 'Không tìm thấy đơn hoặc chức năng này chưa sẵn sàng. Hãy tải lại thông tin hoặc liên hệ hỗ trợ.'
    if (cause.status === 409) return 'Trạng thái đơn đã thay đổi. Hãy đọc lại thông tin trước khi thao tác.'
    if (cause.code === 'INVALID_RESPONSE') return 'Chưa xác nhận được kết quả từ máy chủ. Hãy đọc lại thông tin đơn.'
  }
  return 'Chưa kết nối được máy chủ. Hãy kiểm tra mạng và đọc lại thông tin.'
}

export function splitAddressLine(address: string) {
  const comma = address.indexOf(',')
  if (comma <= 0 || comma >= address.length - 1) return { primary: address, secondary: null }
  const primary = address.slice(0, comma).trim()
  const secondary = address.slice(comma + 1).trim()
  return primary && secondary ? { primary, secondary } : { primary: address, secondary: null }
}
