import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { getShipments, isTrackingNumber } from '../../api/endpoints/shipments'
import { Icon } from '../../components/ui/Icon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SHIPMENT_STATUS_MAP, type ShipmentStatus } from '../../types/shipment'
import type { ShipmentPage, ShipmentResponse } from '../../types/shipment-api'
import { driverShipmentError } from './driver-shipment-error'
import { watchDriverResume } from './driver-resume'

export function DriverShipments() {
  const [status, setStatus] = useState<ShipmentStatus | ''>('')
  const [searchDraft, setSearchDraft] = useState('')
  const [trackingNumber, setTrackingNumber] = useState('')
  const [invalidTrackingNumber, setInvalidTrackingNumber] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [reload, setReload] = useState(0)
  const cursor = cursors.at(-1)

  function applyTrackingSearch(value: string) {
    const normalized = value.trim().toUpperCase()
    if (normalized && !isTrackingNumber(normalized)) {
      setInvalidTrackingNumber(true)
      searchInput.current?.focus()
      return
    }
    setSearchDraft(normalized)
    setTrackingNumber(normalized)
    setInvalidTrackingNumber(false)
    setCursors([undefined])
    setReload(previous => previous + 1)
  }

  return <section className="driver-panel driver-orders" aria-labelledby="driver-shipments-title">
    <div className="driver-panel-title">
      <span className="driver-glyph"><Icon name="box" /></span>
      <h2 id="driver-shipments-title">Đơn được phân công</h2>
    </div>
    <form className="driver-shipment-search" role="search" aria-label="Tìm đơn theo mã vận đơn" onSubmit={event => {
      event.preventDefault()
      applyTrackingSearch(searchDraft)
    }}>
      <div className="driver-shipment-search-field">
        <label htmlFor="driver-tracking-number">Mã vận đơn</label>
        <input ref={searchInput} id="driver-tracking-number" name="trackingNumber" role="searchbox" enterKeyHint="search"
          placeholder="Nhập đầy đủ mã vận đơn" autoComplete="off" autoCapitalize="characters" spellCheck={false}
          value={searchDraft} aria-invalid={invalidTrackingNumber || undefined}
          aria-describedby={invalidTrackingNumber ? 'driver-tracking-error' : undefined} onChange={event => {
            setSearchDraft(event.target.value)
            setInvalidTrackingNumber(false)
          }} />
      </div>
      <div className="driver-shipment-search-actions">
        <button type="submit" className="btn btn-primary">Tìm đơn</button>
        {(searchDraft || trackingNumber) && <button type="button" className="btn btn-outline" onClick={() => {
          applyTrackingSearch('')
          searchInput.current?.focus()
        }}>Xóa tìm kiếm</button>}
      </div>
      {invalidTrackingNumber && <p id="driver-tracking-error" className="driver-shipment-search-error" role="alert">
        Hãy nhập đầy đủ mã vận đơn, ví dụ PF20261203ABC234.
      </p>}
    </form>
    <div className="driver-shipment-controls">
      <label htmlFor="driver-shipment-status">Trạng thái đơn</label>
      <select id="driver-shipment-status" value={status} onChange={event => {
        setStatus(event.target.value as ShipmentStatus | ''); setCursors([undefined])
      }}>
        <option value="">Tất cả trạng thái</option>
        {(['ASSIGNED', 'PICKED_UP', 'DELIVERED', 'DELIVERY_FAILED'] as const).map(value =>
          <option key={value} value={value}>{SHIPMENT_STATUS_MAP[value].label}</option>)}
      </select>
      <button type="button" className="btn btn-outline" onClick={() => setReload(value => value + 1)}>Làm mới danh sách</button>
    </div>
    <DriverShipmentList key={status + ':' + trackingNumber + ':' + cursor + ':' + reload} status={status || undefined}
      trackingNumber={trackingNumber || undefined} cursor={cursor}
      pageNumber={cursors.length} onPrevious={() => setCursors(values => values.slice(0, -1))}
      onNext={next => setCursors(values => [...values, next])} onRetry={() => setReload(value => value + 1)} />
  </section>
}

function ShipmentStops({ shipment }: { shipment: ShipmentResponse }) {
  return <dl className="driver-stops">
    <div><dt>Lấy hàng</dt><dd>{shipment.pickupAddress}</dd></div>
    <div><dt>Giao hàng</dt><dd>{shipment.dropoffAddress}</dd></div>
  </dl>
}

function DriverShipmentList({ status, trackingNumber, cursor, pageNumber, onPrevious, onNext, onRetry }: {
  status?: ShipmentStatus; trackingNumber?: string; cursor?: string; pageNumber: number
  onPrevious: () => void; onNext: (cursor: string) => void; onRetry: () => void
}) {
  const [page, setPage] = useState<ShipmentPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let reading = false
    async function refresh() {
      if (reading) return
      reading = true
      try {
        const value = await getShipments({ status, cursor, limit: 20, ...(trackingNumber ? { trackingNumber } : {}) }, signal)
        if (!signal.aborted) {
          setPage(value)
          setError(null)
        }
      } catch (cause) {
        if (!signal.aborted) setError(driverShipmentError(cause))
      } finally {
        reading = false
      }
    }
    const stopWatching = watchDriverResume(refresh)
    void refresh()
    return () => { controller.abort(); stopWatching() }
  }, [status, trackingNumber, cursor])

  if (error) return <div className="driver-list-message" role="alert"><p>{error}</p>
    <button type="button" className="btn btn-outline" onClick={onRetry}>Thử tải lại danh sách</button></div>
  if (!page) return <p className="driver-list-message" role="status">Đang tải đơn được phân công…</p>
  const priority = !status && !trackingNumber && !cursor && (page.data.find(item => item.status === 'PICKED_UP')
    ?? page.data.find(item => item.status === 'ASSIGNED'))
  const emptyMessage = trackingNumber ? 'Không tìm thấy đơn khớp với mã vận đơn' + (status ? ' và trạng thái đã chọn.' : '.')
    : status ? 'Không có đơn phù hợp trạng thái đã chọn.' : 'Chưa có đơn trên trang này.'
  return <>
    {priority && <section className="driver-priority" aria-labelledby="driver-priority-title">
      <div className="driver-priority-heading">
        <div><h3 id="driver-priority-title">Hành trình ưu tiên</h3><p translate="no">{priority.trackingNumber}</p></div>
        <StatusBadge status={priority.status} />
      </div>
      <ShipmentStops shipment={priority} />
      <Link className="btn btn-primary" to={'/driver/shipments/' + priority.id}>Mở hành trình</Link>
    </section>}
    {!trackingNumber && <p className="driver-list-count" role="status">{page.data.length} đơn trên trang {pageNumber}.</p>}
    {trackingNumber && page.data.length > 0 && <p className="driver-list-count" role="status">Tìm thấy đơn khớp mã vận đơn.</p>}
    {page.data.length === 0 ? <p className="driver-list-message" role={trackingNumber ? 'status' : undefined}>{emptyMessage}</p> :
      <ul className="driver-shipment-list">{page.data.map(item => <li key={item.id}>
        <div className="driver-card-heading">
          <h3 translate="no">{item.trackingNumber}</h3><StatusBadge status={item.status} />
        </div>
        <ShipmentStops shipment={item} />
        <div className="driver-card-foot">
          <p><strong>Người nhận:</strong> {item.recipientName}</p>
          <Link className="btn btn-outline" to={'/driver/shipments/' + item.id}
            aria-label={'Xem đơn ' + item.trackingNumber}>Xem đơn</Link>
        </div>
      </li>)}</ul>}
    {!trackingNumber && <nav className="driver-shipment-actions" aria-label="Phân trang đơn tài xế">
      <button type="button" className="btn btn-outline" disabled={pageNumber === 1} onClick={onPrevious}>Trang trước</button>
      <span>Trang {pageNumber}</span>
      <button type="button" className="btn btn-outline" disabled={!page.pagination.hasMore}
        onClick={() => { if (page.pagination.nextCursor) onNext(page.pagination.nextCursor) }}>Trang tiếp</button>
    </nav>}
  </>
}
