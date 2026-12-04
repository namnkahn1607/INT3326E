import { useEffect, useState } from 'react'
import { getDriverAssignments, type AssignmentView, type DriverAssignment } from '../../api/endpoints/driver-assignments'
import { formatDateTime } from '../../utils'
import { DriverAssignmentActions } from './DriverAssignmentActions'
import { watchDriverResume } from './driver-resume'
import { driverShipmentError } from './driver-shipment-error'

const labels = {
  REJECTED: 'Đã từ chối',
  EXPIRED: 'Hết thời gian phản hồi',
  CANCELLED: 'Đề nghị đã hủy',
}

export function DriverAssignmentList({ view, trackingNumber }: { view: AssignmentView; trackingNumber?: string }) {
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [page, setPage] = useState<{ data: DriverAssignment[]; nextCursor: string | null } | null>(null)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [reload, setReload] = useState(0)
  const cursor = cursors.at(-1)

  useEffect(() => {
    const controller = new AbortController()
    let reading = false
    async function refresh() {
      if (reading) return
      reading = true
      try {
        const result = await getDriverAssignments(view, cursor, trackingNumber, controller.signal)
        if (!controller.signal.aborted) { setPage(result); setError('') }
      } catch (cause) {
        if (!controller.signal.aborted) setError(driverShipmentError(cause))
      } finally {
        reading = false
      }
    }
    const stopWatching = watchDriverResume(refresh)
    const timer = view === 'pending' ? window.setInterval(() => {
      if (document.visibilityState === 'visible') void refresh()
    }, 3_000) : undefined
    void refresh()
    return () => { controller.abort(); stopWatching(); window.clearInterval(timer) }
  }, [view, cursor, trackingNumber, reload])

  return <>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error} <button type="button" className="btn btn-outline"
      onClick={() => setReload(value => value + 1)}>Thử lại</button></p>}
    {!page && !error && <p role="status">Đang tải lượt gán…</p>}
    {page?.data.length === 0 && <p className="driver-list-message">
      {view === 'pending' ? 'Không có đơn chờ phản hồi.' : 'Không có lượt gán đã kết thúc.'}
    </p>}
    {page && page.data.length > 0 && <ul className="driver-shipment-list">{page.data.map(assignment => <li key={assignment.offerId}>
      <div className="driver-card-heading"><h3 translate="no">{assignment.trackingNumber}</h3>
        {assignment.status !== 'PENDING' && <span>{labels[assignment.status]}</span>}
      </div>
      {assignment.status === 'PENDING' ? <>
        <dl className="driver-stops">
          <div><dt>Lấy hàng</dt><dd>{assignment.pickupAddress}</dd></div>
          <div><dt>Giao hàng</dt><dd>{assignment.dropoffAddress}</dd></div>
        </dl>
        <ShipmentPriceDetails key={assignment.offerId} shipmentId={assignment.shipmentId} />
        <DriverAssignmentActions assignment={assignment} onResolved={decision => {
          setPage(current => current && { ...current, data: current.data.filter(item => item.offerId !== assignment.offerId) })
          setNotice(decision === 'ACCEPTED' ? 'Đã chấp nhận đơn. Xem trong Đơn đang xử lý.'
            : decision === 'REJECTED' ? 'Đã từ chối đơn.' : 'Lượt gán đã thay đổi. Đang cập nhật danh sách.')
          setReload(value => value + 1)
        }} />
      </> : assignment.resolvedAt && <time dateTime={assignment.resolvedAt}>{formatDateTime(assignment.resolvedAt)}</time>}
    </li>)}</ul>}
    {page && (cursors.length > 1 || page.nextCursor) && <nav className="driver-shipment-actions" aria-label="Phân trang lượt gán">
      <button type="button" className="btn btn-outline" disabled={cursors.length === 1}
        onClick={() => { setPage(null); setCursors(items => items.slice(0, -1)) }}>Trang trước</button>
      <span>Trang {cursors.length}</span>
      <button type="button" className="btn btn-outline" disabled={!page.nextCursor}
        onClick={() => { setPage(null); setCursors(items => [...items, page.nextCursor ?? undefined]) }}>Trang tiếp</button>
    </nav>}
  </>
}
import { ShipmentPriceDetails } from '../../components/shipment/ShipmentPriceDetails'
