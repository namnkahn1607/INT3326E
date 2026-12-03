import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { getShipments, isTrackingNumber } from '../../api/endpoints/shipments'
import { Icon } from '../../components/ui/Icon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SHIPMENT_STATUS_MAP, type ShipmentStatus } from '../../types/shipment'
import type { ShipmentPage, ShipmentResponse } from '../../types/shipment-api'
import { DriverAssignmentList } from './DriverAssignmentList'
import { DriverToday } from './DriverToday'
import { driverShipmentError } from './driver-shipment-error'
import { watchDriverResume } from './driver-resume'

export function DriverShipments() {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'pending' ? 'pending' : params.get('view') === 'history' ? 'history' : 'active'
  const trackingNumber = params.get('trackingNumber')
  const initialTrackingNumber = view === 'pending' && isTrackingNumber(trackingNumber) ? trackingNumber : ''
  return <section className="driver-panel driver-orders" aria-labelledby="driver-shipments-title">
    <div className="driver-panel-title">
      <span className="driver-glyph"><Icon name="box" /></span>
      <h2 id="driver-shipments-title">Đơn hàng</h2>
    </div>
    <nav className="driver-order-tabs" aria-label="Nhóm đơn hàng">
      {([['active', 'Đơn đang xử lý'], ['pending', 'Đơn được gán'], ['history', 'Lịch sử']] as const).map(([value, label]) =>
        <button key={value} type="button" className={'btn ' + (view === value ? 'btn-primary' : 'btn-outline')}
          aria-current={view === value ? 'page' : undefined} onClick={() => setParams(value === 'active' ? {} : { view: value })}>
          {label}
        </button>)}
    </nav>
    <DriverShipmentView key={view + ':' + initialTrackingNumber} view={view} initialTrackingNumber={initialTrackingNumber} />
  </section>
}

function DriverShipmentView({ view, initialTrackingNumber }: { view: 'active' | 'pending' | 'history'; initialTrackingNumber: string }) {
  const [status, setStatus] = useState<ShipmentStatus | ''>('')
  const [searchDraft, setSearchDraft] = useState(initialTrackingNumber)
  const [trackingNumber, setTrackingNumber] = useState(initialTrackingNumber)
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

  return <>
    {view === 'active' && <DriverToday key={reload} />}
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
    {view !== 'pending' && <>
    {view === 'history' && <h3>Đơn đã kết thúc</h3>}
    <div className="driver-shipment-controls">
      <label htmlFor="driver-shipment-status">Trạng thái đơn</label>
      <select id="driver-shipment-status" value={status} onChange={event => {
        setStatus(event.target.value as ShipmentStatus | ''); setCursors([undefined])
      }}>
        <option value="">Tất cả trạng thái</option>
        {(view === 'active' ? ['ASSIGNED', 'PICKED_UP'] as const : ['DELIVERED', 'DELIVERY_FAILED'] as const).map(value =>
          <option key={value} value={value}>{SHIPMENT_STATUS_MAP[value].label}</option>)}
      </select>
      <button type="button" className="btn btn-outline" onClick={() => setReload(value => value + 1)}>Làm mới danh sách</button>
    </div>
    <DriverShipmentList key={status + ':' + trackingNumber + ':' + cursor + ':' + reload} status={status || undefined}
      view={view} trackingNumber={trackingNumber || undefined} cursor={cursor}
      pageNumber={cursors.length} onPrevious={() => setCursors(values => values.slice(0, -1))}
      onNext={next => setCursors(values => [...values, next])} onRetry={() => setReload(value => value + 1)} />
    </>}
    {view !== 'active' && <>
      {view === 'history' && <h3>Lượt gán đã kết thúc</h3>}
      <DriverAssignmentList key={trackingNumber + ':' + reload} view={view} trackingNumber={trackingNumber || undefined} />
    </>}
  </>
}

function ShipmentStops({ shipment }: { shipment: ShipmentResponse }) {
  return <dl className="driver-stops">
    <div><dt>Lấy hàng</dt><dd>{shipment.pickupAddress}</dd></div>
    <div><dt>Giao hàng</dt><dd>{shipment.dropoffAddress}</dd></div>
  </dl>
}

function DriverShipmentList({ view, status, trackingNumber, cursor, pageNumber, onPrevious, onNext, onRetry }: {
  view: 'active' | 'history'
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
        const value = await getShipments({ status, cursor, limit: 20, driverView: view, ...(trackingNumber ? { trackingNumber } : {}) }, signal)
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
  }, [view, status, trackingNumber, cursor])

  if (error) return <div className="driver-list-message" role="alert"><p>{error}</p>
    <button type="button" className="btn btn-outline" onClick={onRetry}>Thử tải lại danh sách</button></div>
  if (!page) return <p className="driver-list-message" role="status">Đang tải đơn được phân công…</p>
  const emptyMessage = trackingNumber ? 'Không tìm thấy đơn khớp với mã vận đơn' + (status ? ' và trạng thái đã chọn.' : '.')
    : status ? 'Không có đơn phù hợp trạng thái đã chọn.' : 'Chưa có đơn trên trang này.'
  return <>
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
