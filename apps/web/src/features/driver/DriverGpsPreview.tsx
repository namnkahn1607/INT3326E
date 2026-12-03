import { useEffect, useRef, useState } from 'react'
import { sendLocation } from '../../api/endpoints/locations'
import { Icon } from '../../components/ui/Icon'
import { GpsEmitter } from './GpsEmitter'
import { GpsDeliveryQueue, INITIAL_GPS_DELIVERY } from './gps-delivery'

export function DriverGpsPreview({ accountId, token }: { accountId: string; token: string | null }) {
  const [deliveryState, setDeliveryState] = useState(INITIAL_GPS_DELIVERY)
  const delivery = useRef<GpsDeliveryQueue | null>(null)
  const accountToken = useRef(token)
  const { sending, acceptedCount, lastAccepted, error, queuedCount, discardedCount, online } = deliveryState

  useEffect(() => { accountToken.current = token }, [token])
  useEffect(() => {
    // A buffered sample must never read the global token of a newly signed-in account.
    const queue = new GpsDeliveryQueue(setDeliveryState, (event, signal) => sendLocation(event, signal, accountToken.current))
    delivery.current = queue
    return () => { queue.dispose(); delivery.current = null }
  }, [])

  return <section className="driver-panel driver-gps" aria-labelledby="driver-gps-title">
    <div className="driver-panel-title">
      <span className="driver-glyph"><Icon name="pin" /></span>
      <h2 id="driver-gps-title">Gửi vị trí GPS</h2>
    </div>
    <GpsEmitter driverId={accountId} onEmit={event => delivery.current?.enqueue(event)}
      onRunningChange={running => delivery.current?.setRunning(running)}
      description="Sau khi bắt đầu, mỗi 8 giây tạo hoặc lấy một mẫu rồi gửi. Dừng để ngừng lấy mẫu và tạm dừng gửi bù; yêu cầu đã gửi có thể hoàn tất." />
    <div className="driver-send-status" role="status" aria-live="polite" aria-busy={sending}>
      <p>{sending ? 'Đang gửi mẫu GPS…' : 'Không có yêu cầu đang gửi.'}</p>
      <div className="driver-gps-metrics">
        <p>Số mẫu được API chấp nhận: <strong>{acceptedCount}</strong></p>
        <p>Số mẫu chờ gửi: <strong>{queuedCount}</strong></p>
      </div>
      {discardedCount > 0 && <p>Đã bỏ {discardedCount} mẫu hết hạn, vượt giới hạn hoặc bị từ chối.</p>}
      {!online && <p>Đang mất mạng. Mẫu được giữ tạm để gửi bù khi kết nối phục hồi.</p>}
      {lastAccepted && <dl>
        <dt>Mã sự kiện gần nhất</dt><dd>{lastAccepted.eventId}</dd>
        <dt>Thời điểm API tiếp nhận</dt><dd><time dateTime={lastAccepted.receivedAt}>{lastAccepted.receivedAt}</time></dd>
      </dl>}
    </div>
    {error && <p className="driver-send-error" role="alert">{error}</p>}
    <p className="driver-note">Giữ tạm tối đa 100 mẫu trong 5 phút. Rời trang hoặc đổi tài khoản sẽ xóa các mẫu chưa gửi.</p>
    <p className="driver-note">API chấp nhận chưa xác nhận vị trí đã lưu hoặc hiển thị trên bản đồ.</p>
  </section>
}
