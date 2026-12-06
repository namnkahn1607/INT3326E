import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router'
import { getDriverHistorySummary, getShipments, isTrackingNumber } from '../../api/endpoints/shipments'
import { Icon } from '../../components/ui/Icon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SHIPMENT_STATUS_MAP, type ShipmentStatus } from '../../types/shipment'
import type { ShipmentResponse } from '../../types/shipment-api'
import { characterCount, formatDateTime } from '../../utils'
import { DriverGreeting } from './DriverGreeting'
import { DriverAssignmentList } from './DriverAssignmentList'
import { DriverOrderCard } from './DriverOrderCard'
import { readActiveShipments } from './driver-active-shipments'
import { driverShipmentError } from './driver-shipment-error'
import { watchDriverResume } from './driver-resume'
import { useAuth } from '../auth/useAuth'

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
    {view === 'history' && <h1 id="driver-shipments-title" className="driver-page-heading">Lịch sử</h1>}
    <DriverShipmentView key={view + ':' + initialTrackingNumber} view={view} initialTrackingNumber={initialTrackingNumber} />
  </>
}

export function DriverHistoryPage() {
  const { user } = useAuth()
  return <div className="driver-dashboard driver-detail-layout">
    <Link className="driver-back" to="/driver">← Về tổng quan</Link>
    <section className="driver-panel driver-orders" aria-labelledby="driver-history-title">
      <div className="driver-panel-title">
        <span className="driver-glyph"><Icon name="clock" /></span>
        <h1 id="driver-history-title">Lịch sử đơn hàng</h1>
      </div>
      <DriverShipmentView key={user?.id} view="history" initialTrackingNumber="" />
    </section>
  </div>
}

type ShipmentSummary = Partial<Record<ShipmentStatus, number>>
type StatCard = { status: ShipmentStatus; tone: string; icon: ComponentProps<typeof Icon>['name']; label: string; note?: string }

const activeStatCards: StatCard[] = [
  { status: 'PICKED_UP', tone: 'delivering', icon: 'truck', label: 'Đang giao', note: 'Đơn đã lấy, đang đi giao' },
  { status: 'ASSIGNED', tone: 'pickup', icon: 'box', label: 'Chờ lấy hàng', note: 'Đơn đã nhận, chờ tới lấy' },
]
const historyStatCards: StatCard[] = [
  { status: 'DELIVERED', tone: 'delivered', icon: 'check', label: SHIPMENT_STATUS_MAP.DELIVERED.label },
  { status: 'DELIVERY_FAILED', tone: 'failed', icon: 'close', label: SHIPMENT_STATUS_MAP.DELIVERY_FAILED.label },
]

function DriverShipmentStats({ cards, label, summary, status, onToggleStatus }: {
  cards: StatCard[]
  label: string
  summary: ShipmentSummary | 'unavailable' | null
  status: ShipmentStatus | ''
  onToggleStatus: (next: ShipmentStatus) => void
}) {
  const missingCount = summary === 'unavailable' ? 'chưa có số liệu' : 'đang tải'
  return <div className="driver-overview-stats" role="group" aria-label={label}>
    {cards.map(card => {
      const count = summary && summary !== 'unavailable' ? summary[card.status]?.toLocaleString('vi-VN') : undefined
      return <button key={card.status} type="button" className="driver-stat-card" data-tone={card.tone}
        aria-pressed={status === card.status}
        aria-label={`${card.label}: ${count === undefined ? missingCount : `${count} đơn`}`}
        onClick={() => onToggleStatus(card.status)}>
        <span className="driver-stat-icon" aria-hidden="true"><Icon name={card.icon} /></span>
        <span className="driver-stat-label">{card.label}</span>
        {card.note && <span className="driver-stat-note">{card.note}</span>}
        <strong className="driver-stat-value">{count ?? '—'}</strong>
      </button>
    })}
  </div>
}

function DriverHistoryStats({ reload, status, onToggleStatus }: {
  reload: number; status: ShipmentStatus | ''; onToggleStatus: (next: ShipmentStatus) => void
}) {
  const [summary, setSummary] = useState<ShipmentSummary | 'unavailable' | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let reading = false
    async function refresh() {
      if (reading) return
      reading = true
      try {
        const { delivered, failed } = await getDriverHistorySummary(signal)
        if (!signal.aborted) setSummary({ DELIVERED: delivered, DELIVERY_FAILED: failed })
      } catch {
        if (!signal.aborted) setSummary('unavailable')
      } finally {
        reading = false
      }
    }
    const stopWatching = watchDriverResume(refresh)
    void refresh()
    return () => { controller.abort(); stopWatching() }
  }, [reload])

  return <>
    <DriverShipmentStats cards={historyStatCards} label="Thống kê đơn đã kết thúc" summary={summary}
      status={status} onToggleStatus={onToggleStatus} />
    {summary === 'unavailable' && <p className="driver-history-summary-error" role="status">
      Chưa tải được thống kê. Dùng nút làm mới để thử lại.
    </p>}
  </>
}

function DriverShipmentView({ view, initialTrackingNumber }: {
  view: 'active' | 'pending' | 'history'; initialTrackingNumber: string
}) {
  const [status, setStatus] = useState<ShipmentStatus | ''>('')
  const [summary, setSummary] = useState<ShipmentSummary | null>(null)
  const [searchDraft, setSearchDraft] = useState(initialTrackingNumber)
  const [search, setSearch] = useState(initialTrackingNumber)
  const [searchTooLong, setSearchTooLong] = useState(false)
  const searchInput = useRef<HTMLInputElement>(null)
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined])
  const [reload, setReload] = useState(0)
  const cursor = cursors.at(-1)

  function toggleStatus(next: ShipmentStatus) {
    setStatus(current => current === next ? '' : next)
    setCursors([undefined])
  }

  function applySearch(value: string) {
    const keyword = value.trim()
    if (characterCount(keyword) > 255) {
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
    if (keyword === search) return
    const delay = keyword === '' ? 0 : searchDebounceMs
    const timer = window.setTimeout(() => {
      setSearch(keyword)
      setCursors([undefined])
    }, delay)
    return () => window.clearTimeout(timer)
  }, [searchDraft, search])

  return <>
    {view === 'active' && <DriverShipmentStats cards={activeStatCards} label="Thống kê đơn đang xử lý" summary={summary}
      status={status} onToggleStatus={toggleStatus} />}
    {view === 'history' && <DriverHistoryStats reload={reload} status={status} onToggleStatus={toggleStatus} />}
    <div className="driver-shipment-toolbar">
      <form className="driver-shipment-search" role="search" aria-label="Tìm đơn được phân công" onSubmit={event => {
        event.preventDefault()
        applySearch(searchDraft)
      }}>
        <div className="driver-shipment-search-field">
          <label className="ui-visually-hidden" htmlFor="driver-shipment-search">
            Mã vận đơn, địa chỉ lấy/giao hoặc tên người nhận
          </label>
          <span className="driver-search-icon" aria-hidden="true"><Icon name="search" /></span>
          <input ref={searchInput} id="driver-shipment-search" name="search" role="searchbox" enterKeyHint="search"
            autoComplete="off" spellCheck={false}
            placeholder="Mã đơn, địa chỉ hoặc người nhận…"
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
      {view !== 'pending' &&
        <button type="button" className="btn btn-outline driver-refresh-btn" aria-label="Làm mới danh sách"
          title="Làm mới danh sách" onClick={() => setReload(value => value + 1)}>
          <Icon name="refresh" />
        </button>}
      {searchTooLong && <p id="driver-shipment-search-error" className="driver-shipment-search-error" role="alert">
        Từ khóa tìm kiếm tối đa 255 ký tự.
      </p>}
    </div>
    <section className="driver-orders driver-orders--home" aria-labelledby="driver-shipments-title">
      {view !== 'pending' && <>
      {view === 'history' && <h2>Đơn đã kết thúc</h2>}
      <DriverShipmentList key={status + ':' + search + ':' + cursor + ':' + reload} status={status || undefined}
        view={view} search={search || undefined} cursor={cursor}
        historyPageNumber={cursors.length} onPrevious={() => setCursors(values => values.slice(0, -1))}
        onNext={next => setCursors(values => [...values, next])} onRetry={() => setReload(value => value + 1)}
        onSummaryChange={view === 'active' ? setSummary : undefined} />
      </>}
      {view !== 'active' && <>
        {view === 'history' && <h2>Lượt gán đã kết thúc</h2>}
        <DriverAssignmentList key={search + ':' + reload} view={view} search={search || undefined} />
      </>}
    </section>
  </>
}

function DriverShipmentCard({ shipment, fromHistory }: { shipment: ShipmentResponse; fromHistory: boolean }) {
  const { pathname } = useLocation()
  const recipientName = shipment.recipientName?.trim() || '...'
  const isDelivering = shipment.status === 'PICKED_UP'
  const action = fromHistory ? 'Xem đơn' : isDelivering ? 'Tiếp tục giao' : 'Xem đơn lấy hàng'
  const badges = <>
    {shipment.isLate && <span className="driver-card-late">Quá hạn</span>}
    <StatusBadge status={shipment.status} />
  </>

  if (!fromHistory) {
    return <DriverOrderCard
      order={shipment}
      tone="active"
      pickupLabel={isDelivering ? 'Đã lấy hàng' : 'Điểm lấy'}
      pickupDone={isDelivering}
      highlightDropoff
      status={badges}>
      <div className="driver-home-recipient">
        <span className="driver-home-side-label">Người nhận</span>
        <strong className="driver-home-recipient-name" title={recipientName}>{recipientName}</strong>
      </div>
      <Link className="btn btn-primary driver-home-cta" to={'/driver/shipments/' + shipment.id}
        state={{ fromHistory: false }} aria-label={action + ' ' + shipment.trackingNumber}>
        {action}
        <Icon name="arrow" />
      </Link>
    </DriverOrderCard>
  }

  return <DriverOrderCard
    order={shipment}
    tone="history"
    pickupLabel="Điểm lấy"
    pickupDone={shipment.status === 'DELIVERED'}
    status={badges}>
    <div className="driver-history-meta">
      <div className="driver-home-recipient">
        <span className="driver-home-side-label">Người nhận</span>
        <strong className="driver-home-recipient-name" title={recipientName}>{recipientName}</strong>
      </div>
      <div className="driver-history-deadline">
        <span className="driver-home-side-label">Hạn giao</span>
        <span className="driver-history-deadline-value">
          {shipment.expectedDeliveryAt
            ? <time dateTime={shipment.expectedDeliveryAt}>{formatDateTime(shipment.expectedDeliveryAt)}</time>
            : '...'}
        </span>
      </div>
    </div>
    <Link className="btn btn-outline driver-home-cta" to={'/driver/shipments/' + shipment.id}
      state={{ fromHistory: true, historyPath: pathname }} aria-label={action + ' ' + shipment.trackingNumber}>
      {action}
      <Icon name="arrow" />
    </Link>
  </DriverOrderCard>
}

function DriverShipmentList({ view, status, search, cursor, historyPageNumber, onPrevious, onNext, onRetry, onSummaryChange }: {
  view: 'active' | 'history'
  status?: ShipmentStatus; search?: string; cursor?: string; historyPageNumber: number
  onPrevious: () => void; onNext: (cursor: string) => void; onRetry: () => void
  onSummaryChange?: (updater: (current: ShipmentSummary | null) => ShipmentSummary | null) => void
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
              onSummaryChange?.(() => ({ PICKED_UP: delivering, ASSIGNED: data.length - delivering }))
            } else if (status === 'PICKED_UP') {
              onSummaryChange?.(current => current ? { ...current, PICKED_UP: data.length } : null)
            } else if (status === 'ASSIGNED') {
              onSummaryChange?.(current => current ? { ...current, ASSIGNED: data.length } : null)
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
      <ul className="driver-shipment-list driver-shipment-list--home">{shipments.map(shipment => <DriverShipmentCard key={shipment.id}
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
