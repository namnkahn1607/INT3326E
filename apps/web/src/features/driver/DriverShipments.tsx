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

type ActiveSummary = { delivering: number; pickup: number }

const activeStatCards = [
  { status: 'PICKED_UP', tone: 'delivering', icon: 'truck', label: 'Đang giao', note: 'Đơn đã lấy, đang đi giao', key: 'delivering' },
  { status: 'ASSIGNED', tone: 'pickup', icon: 'box', label: 'Chờ lấy hàng', note: 'Đơn đã nhận, chờ tới lấy', key: 'pickup' },
] as const

function DriverActiveStats({ summary, status, onToggleStatus }: {
  summary: ActiveSummary | null
  status: ShipmentStatus | ''
  onToggleStatus: (next: 'PICKED_UP' | 'ASSIGNED') => void
}) {
  return <div className="driver-overview-stats" role="group" aria-label="Thống kê đơn đang xử lý">
    {activeStatCards.map(card => {
      const count = summary ? summary[card.key] : null
      const pressed = status === card.status
      return <button key={card.status} type="button" className="driver-stat-card" data-tone={card.tone}
        aria-pressed={pressed} aria-label={`${card.label}: ${count === null ? 'đang tải' : `${count} đơn`}`}
        onClick={() => onToggleStatus(card.status)}>
        <span className="driver-stat-icon" aria-hidden="true"><Icon name={card.icon} /></span>
        <span className="driver-stat-label">{card.label}</span>
        <span className="driver-stat-note">{card.note}</span>
        <strong className="driver-stat-value">{count === null ? '—' : count}</strong>
      </button>
    })}
  </div>
}

function DriverShipmentView({ view, initialTrackingNumber }: {
  view: 'active' | 'pending' | 'history'; initialTrackingNumber: string
}) {
  const [status, setStatus] = useState<ShipmentStatus | ''>('')
  const [summary, setSummary] = useState<ActiveSummary | null>(null)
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
    {view === 'active' && <DriverActiveStats summary={summary} status={status} onToggleStatus={next => {
      setStatus(current => current === next ? '' : next)
      setCursors([undefined])
    }} />}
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
        {view === 'history' && <>
          <label className="ui-visually-hidden" htmlFor="driver-shipment-status">Trạng thái đơn</label>
          <select id="driver-shipment-status" value={status} onChange={event => {
            setStatus(event.target.value as ShipmentStatus | ''); setCursors([undefined])
          }}>
            <option value="">Tất cả trạng thái</option>
            {(['DELIVERED', 'DELIVERY_FAILED'] as const).map(value =>
              <option key={value} value={value}>{SHIPMENT_STATUS_MAP[value].label}</option>)}
          </select>
        </>}
        <button type="button" className="btn btn-outline driver-refresh-btn" aria-label="Làm mới danh sách"
          title="Làm mới danh sách" onClick={() => setReload(value => value + 1)}>
          <Icon name="refresh" />
        </button>
      </div>}
      {searchTooLong && <p id="driver-shipment-search-error" className="driver-shipment-search-error" role="alert">
        {view === 'pending' ? 'Nhập đầy đủ mã vận đơn để tìm đề nghị được gán.' : 'Từ khóa tìm kiếm tối đa 255 ký tự.'}
      </p>}
    </div>
    <section className={view === 'active' ? 'driver-orders driver-orders--home' : 'driver-panel driver-orders'}
      aria-labelledby="driver-shipments-title">
      {view !== 'active' && <div className="driver-panel-title">
        <span className="driver-glyph"><Icon name="box" /></span>
        <h2 id="driver-shipments-title">{view === 'pending' ? 'Đề nghị phân công' : 'Đơn và lượt gán'}</h2>
      </div>}
      {view !== 'pending' && <>
      {view === 'history' && <h3>Đơn đã kết thúc</h3>}
      <DriverShipmentList key={status + ':' + search + ':' + cursor + ':' + reload} status={status || undefined}
        view={view} search={search || undefined} cursor={cursor}
        historyPageNumber={cursors.length} onPrevious={() => setCursors(values => values.slice(0, -1))}
        onNext={next => setCursors(values => [...values, next])} onRetry={() => setReload(value => value + 1)}
        onSummaryChange={view === 'active' ? setSummary : undefined} />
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

function splitDropoffAddress(address: string) {
  const comma = address.indexOf(',')
  if (comma <= 0 || comma >= address.length - 1) return { primary: address, secondary: null }
  const primary = address.slice(0, comma).trim()
  const secondary = address.slice(comma + 1).trim()
  return primary && secondary ? { primary, secondary } : { primary: address, secondary: null }
}

function DriverHomeOrderCard({ shipment }: { shipment: ShipmentResponse }) {
  const pickupAddress = shipment.pickupAddress?.trim() || '...'
  const dropoffAddress = shipment.dropoffAddress?.trim() || '...'
  const dropoff = splitDropoffAddress(dropoffAddress)
  const recipientName = shipment.recipientName?.trim() || '...'
  const isDelivering = shipment.status === 'PICKED_UP'
  const action = isDelivering ? 'Tiếp tục giao' : 'Xem đơn lấy hàng'
  return <li className="driver-home-card">
    <div className="driver-home-card-head">
      <div className="driver-home-card-identity">
        <span className="driver-home-card-icon" aria-hidden="true"><Icon name="box" /></span>
        <h3 translate="no">{shipment.trackingNumber}</h3>
      </div>
      <div className="driver-home-card-badges">
        {shipment.isLate && <span className="driver-card-late">Quá hạn</span>}
        <StatusBadge status={shipment.status} />
      </div>
    </div>
    <div className="driver-home-card-body">
      <dl className="driver-home-stops">
        <div className="driver-home-stop" data-stop="pickup" data-done={isDelivering || undefined}>
          <span className="driver-home-stop-icon" aria-hidden="true">
            <Icon name={isDelivering ? 'check' : 'box'} />
          </span>
          <dt>{isDelivering ? 'Đã lấy hàng' : 'Điểm lấy'}</dt>
          <dd className="driver-card-address" title={pickupAddress}>{pickupAddress}</dd>
        </div>
        <div className="driver-home-stop" data-stop="dropoff">
          <span className="driver-home-stop-icon" aria-hidden="true">
            <Icon name="pin" />
          </span>
          <dt>Điểm giao</dt>
          <dd className="driver-card-address driver-home-dropoff" title={dropoffAddress}>
            <strong className="driver-home-dropoff-primary">{dropoff.primary}</strong>
            {dropoff.secondary && <span className="driver-home-dropoff-secondary">{dropoff.secondary}</span>}
          </dd>
        </div>
      </dl>
      <div className="driver-home-card-side">
        <div className="driver-home-recipient">
          <span className="driver-home-side-label">Người nhận</span>
          <strong className="driver-home-recipient-name" title={recipientName}>{recipientName}</strong>
        </div>
        <Link className="btn btn-primary driver-home-cta" to={'/driver/shipments/' + shipment.id}
          state={{ fromHistory: false }} aria-label={action + ' ' + shipment.trackingNumber}>
          {action}
          <Icon name="arrow" />
        </Link>
      </div>
    </div>
  </li>
}

function DriverShipmentCard({ shipment, fromHistory }: { shipment: ShipmentResponse; fromHistory: boolean }) {
  if (!fromHistory) return <DriverHomeOrderCard shipment={shipment} />
  const recipientName = shipment.recipientName?.trim() || '...'
  return <DriverOrderCard order={shipment} status={<StatusBadge status={shipment.status} />}>
    <div className="driver-card-details">
      <p className="driver-card-recipient" title={recipientName}><strong>Người nhận:</strong> {recipientName}</p>
      <p><strong>Hạn giao:</strong> {shipment.expectedDeliveryAt
        ? <time dateTime={shipment.expectedDeliveryAt}>{formatDateTime(shipment.expectedDeliveryAt)}</time>
        : '...'}</p>
    </div>
    <div className="driver-card-actions">
      <Link className="btn btn-outline" to={'/driver/shipments/' + shipment.id} state={{ fromHistory }}
        aria-label={'Xem đơn ' + shipment.trackingNumber}>Xem đơn</Link>
      {shipment.isLate && <span className="driver-card-late">Quá hạn</span>}
    </div>
  </DriverOrderCard>
}

function DriverShipmentList({ view, status, search, cursor, historyPageNumber, onPrevious, onNext, onRetry, onSummaryChange }: {
  view: 'active' | 'history'
  status?: ShipmentStatus; search?: string; cursor?: string; historyPageNumber: number
  onPrevious: () => void; onNext: (cursor: string) => void; onRetry: () => void
  onSummaryChange?: (updater: (current: ActiveSummary | null) => ActiveSummary | null) => void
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
          if (!search) {
            if (!status) {
              const delivering = data.filter(item => item.status === 'PICKED_UP').length
              onSummaryChange?.(() => ({ delivering, pickup: data.length - delivering }))
            } else if (status === 'PICKED_UP') {
              onSummaryChange?.(current => current ? { ...current, delivering: data.length } : null)
            } else if (status === 'ASSIGNED') {
              onSummaryChange?.(current => current ? { ...current, pickup: data.length } : null)
            }
          }
        } else {
          const page = await getShipments({ ...query, cursor, limit: pageSize }, signal)
          if (signal.aborted) return
          setResult({ data: page.data, nextCursor: page.pagination.nextCursor })
        }
        setError(null)
      } catch (cause) {
        if (!signal.aborted) {
          setError(driverShipmentError(cause))
          if (view === 'active' && !status && !search) onSummaryChange?.(() => null)
        }
      } finally {
        reading = false
      }
    }
    const stopWatching = watchDriverResume(refresh)
    void refresh()
    return () => { controller.abort(); stopWatching() }
  }, [view, status, search, cursor, onSummaryChange])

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
      <ul className={active ? 'driver-shipment-list driver-shipment-list--home' : 'driver-shipment-list'}>{shipments.map(shipment => <DriverShipmentCard key={shipment.id}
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
