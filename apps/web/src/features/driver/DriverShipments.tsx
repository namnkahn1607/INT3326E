import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { getShipments, isTrackingNumber, type ShipmentQuery } from '../../api/endpoints/shipments'
import { Icon } from '../../components/ui/Icon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SHIPMENT_STATUS_MAP, type ShipmentStatus } from '../../types/shipment'
import type { ShipmentResponse } from '../../types/shipment-api'
import { characterCount, formatDateTime } from '../../utils'
import { DriverGreeting } from './DriverGreeting'
import { DriverAssignmentList } from './DriverAssignmentList'
import { DriverOrderCard } from './DriverOrderCard'
import { driverShipmentError } from './driver-shipment-error'
import { watchDriverResume } from './driver-resume'

const pageSize = 20
const searchDebounceMs = 300

export function DriverShipments({ welcomeName }: { welcomeName?: string }) {
  const [params] = useSearchParams()
  const view = params.get('view') === 'pending' ? 'pending' : params.get('view') === 'history' ? 'history' : 'active'
  const trackingNumber = params.get('trackingNumber')
  const initialTrackingNumber = view === 'pending' && isTrackingNumber(trackingNumber) ? trackingNumber : ''
  return <>
    {view === 'active' && <header className="driver-overview-header">
      {welcomeName && <DriverGreeting name={welcomeName} />}
      <h1 id="driver-shipments-title" className="driver-page-heading">Đơn đang xử lý</h1>
    </header>}
    {view === 'history' && <>
      <Link className="driver-back" to="/driver?view=profile"><span aria-hidden="true">←</span> Về hồ sơ</Link>
      <h1 className="driver-page-heading">Lịch sử đơn hàng</h1>
    </>}
    <DriverShipmentView key={view + ':' + initialTrackingNumber} view={view} initialTrackingNumber={initialTrackingNumber} />
  </>
}

function DriverShipmentView({ view, initialTrackingNumber }: {
  view: 'active' | 'pending' | 'history'; initialTrackingNumber: string
}) {
  const [status, setStatus] = useState<ShipmentStatus | ''>('')
  const [searchDraft, setSearchDraft] = useState(initialTrackingNumber)
  const [search, setSearch] = useState(initialTrackingNumber)
  const [searchTooLong, setSearchTooLong] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [reload, setReload] = useState(0)
  const cursor = cursors.at(-1)

  function applySearch(value: string) {
    const keyword = value.trim()
    if (characterCount(keyword) > 255 || (view === 'pending' && !!keyword && !isTrackingNumber(keyword.toUpperCase()))) {
      setSearchTooLong(true)
      searchInput.current?.focus()
      return
    }
    setSearchDraft(keyword)
    setSearch(keyword)
    setSearchTooLong(false)
    setCursors([undefined])
    setReload(previous => previous + 1)
  }

  useEffect(() => {
    const keyword = searchDraft.trim()
    if (characterCount(keyword) > 255) return
    if (view === 'pending' && !!keyword && !isTrackingNumber(keyword.toUpperCase())) return
    if (keyword === search) return
    const delay = keyword === '' ? 0 : searchDebounceMs
    const timer = window.setTimeout(() => {
      setSearch(keyword)
      setCursors([undefined])
    }, delay)
    return () => window.clearTimeout(timer)
  }, [searchDraft, search, view])

  return <>
    <div className="driver-shipment-toolbar">
      <form className="driver-shipment-search" role="search" aria-label="Tìm đơn được phân công" onSubmit={event => {
        event.preventDefault()
        applySearch(searchDraft)
      }}>
        <div className="driver-shipment-search-field">
          <label className="ui-visually-hidden" htmlFor="driver-shipment-search">
            {view === 'pending' ? 'Mã vận đơn' : 'Mã vận đơn, địa chỉ lấy/giao hoặc tên người nhận'}
          </label>
          <span className="driver-search-icon" aria-hidden="true"><Icon name="search" /></span>
          <input ref={searchInput} id="driver-shipment-search" name="search" role="searchbox" enterKeyHint="search"
            autoComplete="off" spellCheck={false}
            placeholder={view === 'pending' ? 'Nhập mã vận đơn…' : 'Mã đơn, địa chỉ hoặc người nhận…'}
            value={searchDraft} aria-invalid={searchTooLong || undefined}
            aria-describedby={searchTooLong ? 'driver-shipment-search-error' : undefined} onChange={event => {
              const nextValue = event.target.value
              setSearchDraft(nextValue)
              setSearchTooLong(characterCount(nextValue.trim()) > 255)
            }} />
          {(searchDraft || search) && <button type="button" className="driver-search-clear"
            aria-label="Xóa tìm kiếm" title="Xóa tìm kiếm" onClick={() => {
              applySearch('')
              searchInput.current?.focus()
            }}><Icon name="close" /></button>}
        </div>
      </form>
      {view !== 'pending' && <div className="driver-shipment-controls">
        <label className="ui-visually-hidden" htmlFor="driver-shipment-status">Trạng thái đơn</label>
        <select id="driver-shipment-status" value={status} onChange={event => {
          setStatus(event.target.value as ShipmentStatus | ''); setCursors([undefined])
        }}>
          <option value="">Tất cả trạng thái</option>
          {(view === 'active' ? ['ASSIGNED', 'PICKED_UP'] as const : ['DELIVERED', 'DELIVERY_FAILED'] as const).map(value =>
            <option key={value} value={value}>{SHIPMENT_STATUS_MAP[value].label}</option>)}
        </select>
        <button type="button" className="btn btn-outline driver-refresh-btn" aria-label="Làm mới danh sách"
          title="Làm mới danh sách" onClick={() => setReload(value => value + 1)}>
          <Icon name="refresh" />
        </button>
      </div>}
      {searchTooLong && <p id="driver-shipment-search-error" className="driver-shipment-search-error" role="alert">
        {view === 'pending' ? 'Nhập đầy đủ mã vận đơn để tìm đề nghị được gán.' : 'Từ khóa tìm kiếm tối đa 255 ký tự.'}
      </p>}
    </div>
    <section className="driver-panel driver-orders" aria-labelledby="driver-shipments-title">
      {view !== 'active' && <div className="driver-panel-title">
        <span className="driver-glyph"><Icon name="box" /></span>
        <h2 id="driver-shipments-title">{view === 'pending' ? 'Đề nghị phân công' : 'Đơn và lượt gán'}</h2>
      </div>}
      {view !== 'pending' && <>
      {view === 'history' && <h3>Đơn đã kết thúc</h3>}
      <DriverShipmentList key={status + ':' + search + ':' + cursor + ':' + reload} status={status || undefined}
        view={view} search={search || undefined} cursor={cursor}
        historyPageNumber={cursors.length} onPrevious={() => setCursors(values => values.slice(0, -1))}
        onNext={next => setCursors(values => [...values, next])} onRetry={() => setReload(value => value + 1)} />
      </>}
      {view !== 'active' && (!search || isTrackingNumber(search.toUpperCase())) && <>
        {view === 'history' && <h3>Lượt gán đã kết thúc</h3>}
        <DriverAssignmentList key={search + ':' + reload} view={view} trackingNumber={search ? search.toUpperCase() : undefined} />
      </>}
    </section>
  </>
}

function shipmentDeadline(shipment: ShipmentResponse) {
  return shipment.expectedDeliveryAt ? Date.parse(shipment.expectedDeliveryAt) : Number.MAX_SAFE_INTEGER
}

async function readActiveShipments(query: ShipmentQuery, signal: AbortSignal) {
  const shipments = new Map<string, ShipmentResponse>()
  let cursor: string | undefined
  do {
    const page = await getShipments({ ...query, cursor, limit: 100 }, signal)
    signal.throwIfAborted()
    for (const shipment of page.data) {
      if (shipment.status === 'ASSIGNED' || shipment.status === 'PICKED_UP') shipments.set(shipment.id, shipment)
    }
    cursor = page.pagination.nextCursor ?? undefined
  } while (cursor)
  // The API paginates by creation time, so deadline priority requires all matching active pages.
  return [...shipments.values()].sort((a, b) => Number(b.status === 'PICKED_UP') - Number(a.status === 'PICKED_UP') ||
    shipmentDeadline(a) - shipmentDeadline(b))
}

function DriverShipmentCard({ shipment, fromHistory }: { shipment: ShipmentResponse; fromHistory: boolean }) {
  const recipientName = shipment.recipientName?.trim() || '...'
  const action = fromHistory ? 'Xem đơn' : shipment.status === 'PICKED_UP' ? 'Tiếp tục giao' : 'Xem đơn lấy hàng'
  return <DriverOrderCard order={shipment} status={<StatusBadge status={shipment.status} />}>
    <div className="driver-card-details">
      <p className="driver-card-recipient" title={recipientName}><strong>Người nhận:</strong> {recipientName}</p>
      <p><strong>Hạn giao:</strong> {shipment.expectedDeliveryAt
        ? <time dateTime={shipment.expectedDeliveryAt}>{formatDateTime(shipment.expectedDeliveryAt)}</time>
        : '...'}</p>
    </div>
    <div className="driver-card-actions">
      <Link className="btn btn-outline" to={'/driver/shipments/' + shipment.id} state={{ fromHistory }}
        aria-label={action + ' ' + shipment.trackingNumber}>{action}</Link>
      {shipment.isLate && <span className="driver-card-late">Quá hạn</span>}
    </div>
  </DriverOrderCard>
}

function DriverShipmentList({ view, status, search, cursor, historyPageNumber, onPrevious, onNext, onRetry }: {
  view: 'active' | 'history'
  status?: ShipmentStatus; search?: string; cursor?: string; historyPageNumber: number
  onPrevious: () => void; onNext: (cursor: string) => void; onRetry: () => void
}) {
  const [result, setResult] = useState<{ data: ShipmentResponse[]; nextCursor: string | null } | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [activePageNumber, setActivePageNumber] = useState(1)
  const active = view === 'active'
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let reading = false
    async function refresh() {
      if (reading) return
      reading = true
      try {
        const query = { status, driverView: view, ...(search ? { search } : {}) }
        if (view === 'active') {
          const data = await readActiveShipments(query, signal)
          if (signal.aborted) return
          setResult({ data, nextCursor: null })
          setActivePageNumber(current => Math.min(current, Math.max(1, Math.ceil(data.length / pageSize))))
        } else {
          const page = await getShipments({ ...query, cursor, limit: pageSize }, signal)
          if (signal.aborted) return
          setResult({ data: page.data, nextCursor: page.pagination.nextCursor })
        }
        setError(null)
      } catch (cause) {
        if (!signal.aborted) setError(driverShipmentError(cause))
      } finally {
        reading = false
      }
    }
    const stopWatching = watchDriverResume(refresh)
    void refresh()
    return () => { controller.abort(); stopWatching() }
  }, [view, status, search, cursor])

  if (error) return <div className="driver-list-message" role="alert"><p>{error}</p>
    <button type="button" className="btn btn-outline" onClick={onRetry}>Thử tải lại danh sách</button></div>
  if (!result) return <p className="driver-list-message" role="status">Đang tải đơn được phân công…</p>
  const pageNumber = active ? activePageNumber : historyPageNumber
  const end = pageNumber * pageSize
  const shipments = active ? result.data.slice(end - pageSize, end) : result.data
  const hasNext = active ? end < result.data.length : result.nextCursor !== null
  const emptyMessage = search ? 'Không tìm thấy đơn khớp với từ khóa' + (status ? ' và trạng thái đã chọn.' : '.')
    : status ? 'Không có đơn phù hợp trạng thái đã chọn.' : 'Chưa có đơn trên trang này.'
  return <>
    {(!search || shipments.length > 0) && <p className="driver-list-count" role="status">{shipments.length} đơn trên trang {pageNumber}.</p>}
    {shipments.length === 0 ? <p className="driver-list-message" role={search ? 'status' : undefined}>{emptyMessage}</p> :
      <ul className="driver-shipment-list">{shipments.map(shipment => <DriverShipmentCard key={shipment.id}
        shipment={shipment} fromHistory={!active} />)}</ul>}
    {(!search || pageNumber > 1 || hasNext) && <nav className="driver-shipment-actions" aria-label="Phân trang đơn tài xế">
      <button type="button" className="btn btn-outline" disabled={pageNumber === 1}
        onClick={active ? () => setActivePageNumber(value => value - 1) : onPrevious}>Trang trước</button>
      <span>Trang {pageNumber}</span>
      <button type="button" className="btn btn-outline" disabled={!hasNext}
        onClick={() => {
          if (active) setActivePageNumber(value => value + 1)
          else if (result.nextCursor) onNext(result.nextCursor)
        }}>Trang tiếp</button>
    </nav>}
  </>
}
