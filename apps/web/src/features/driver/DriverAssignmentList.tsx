import { useEffect, useState } from 'react'
import { getDriverAssignments, type AssignmentView, type DriverAssignment } from '../../api/endpoints/driver-assignments'
import { ShipmentPriceDetails } from '../../components/shipment/ShipmentPriceDetails'
import { formatDateTime } from '../../utils'
import { DriverAssignmentActions } from './DriverAssignmentActions'
import { DriverOrderCard } from './DriverOrderCard'
import { watchDriverResume } from './driver-resume'
import { driverShipmentError } from './driver-shipment-error'
import { notifyDriverAssignmentsChanged } from './useDriverAssignmentNotices'

const labels = {
  PENDING: 'Chờ phản hồi',
  REJECTED: 'Đã từ chối',
  EXPIRED: 'Hết thời gian phản hồi',
  CANCELLED: 'Đề nghị đã hủy',
}

export function DriverAssignmentList({ view, search }: { view: AssignmentView; search?: string }) {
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
        const result = await getDriverAssignments(view, cursor, undefined, controller.signal, search)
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
  }, [view, cursor, search, reload])

  return <>
    {notice && <p role="status">{notice}</p>}
    {error && <p role="alert">{error} <button type="button" className="btn btn-outline"
      onClick={() => setReload(value => value + 1)}>Thử lại</button></p>}
    {!page && !error && <p role="status">Đang tải lượt gán…</p>}
    {page?.data.length === 0 && <p className="driver-list-message" role={search ? 'status' : undefined}>
      {search
        ? (view === 'pending' ? 'Không tìm thấy đơn khớp với từ khóa.' : 'Không tìm thấy lượt gán khớp với từ khóa.')
        : (view === 'pending' ? 'Không có đơn chờ phản hồi.' : 'Không có lượt gán đã kết thúc.')}
    </p>}
    {page && page.data.length > 0 && <ul className={view === 'pending'
      ? 'driver-shipment-list driver-shipment-list--home'
      : 'driver-shipment-list driver-shipment-list--compact'}>{page.data.map(assignment => <DriverOrderCard
      key={assignment.offerId}
      order={assignment}
      tone={view === 'pending' ? 'pending' : 'history'}
      highlightDropoff={view === 'pending'}
      showStops={assignment.status === 'PENDING'}
      meta={assignment.status !== 'PENDING' && assignment.resolvedAt
        ? <time className="driver-compact-time" dateTime={assignment.resolvedAt}>{formatDateTime(assignment.resolvedAt)}</time>
        : undefined}
      status={<span className="status-badge driver-offer-status" data-status={assignment.status}>
        <i aria-hidden="true" />{labels[assignment.status]}
      </span>}>
      {assignment.status === 'PENDING' && <>
        <ShipmentPriceDetails key={assignment.offerId} shipmentId={assignment.shipmentId} compact />
        <DriverAssignmentActions assignment={assignment} onResolved={decision => {
          setPage(current => current && { ...current, data: current.data.filter(item => item.offerId !== assignment.offerId) })
          notifyDriverAssignmentsChanged(assignment.offerId)
          setNotice(decision === 'ACCEPTED' ? 'Đã chấp nhận đơn. Xem trong Trang chủ.'
            : decision === 'REJECTED' ? 'Đã từ chối đơn.' : 'Lượt gán đã thay đổi. Đang cập nhật danh sách.')
          setReload(value => value + 1)
        }} />
      </>}
    </DriverOrderCard>)}</ul>}
    {page && (cursors.length > 1 || page.nextCursor) && <nav className="driver-shipment-actions" aria-label="Phân trang lượt gán">
      <button type="button" className="btn btn-outline" disabled={cursors.length === 1}
        onClick={() => { setPage(null); setCursors(items => items.slice(0, -1)) }}>Trang trước</button>
      <span>Trang {cursors.length}</span>
      <button type="button" className="btn btn-outline" disabled={!page.nextCursor}
        onClick={() => { setPage(null); setCursors(items => [...items, page.nextCursor ?? undefined]) }}>Trang tiếp</button>
    </nav>}
  </>
}
