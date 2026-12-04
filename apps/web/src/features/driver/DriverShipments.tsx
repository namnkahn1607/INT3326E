import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router'
import { getShipments, isTrackingNumber } from '../../api/endpoints/shipments'
import { Icon } from '../../components/ui/Icon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { SHIPMENT_STATUS_MAP, type ShipmentStatus } from '../../types/shipment'
import type { ShipmentPage, ShipmentResponse } from '../../types/shipment-api'
import { characterCount } from '../../utils'
import { useAuth } from '../auth/useAuth'
import { DriverCompanion } from './DriverCompanion'
import { useDriverToday } from './useDriverToday'
import { DriverAssignmentList } from './DriverAssignmentList'
import { DriverToday } from './DriverToday'
import { driverShipmentError } from './driver-shipment-error'
import { watchDriverResume } from './driver-resume'

export function DriverShipments({ welcome }: { welcome?: { name: string; account: string } }) {
  const [params, setParams] = useSearchParams()
  const view = params.get('view') === 'pending' ? 'pending' : 'active'
  const trackingNumber = params.get('trackingNumber')
  const initialTrackingNumber = view === 'pending' && isTrackingNumber(trackingNumber) ? trackingNumber : ''
  const [todayRevision, setTodayRevision] = useState(0)
  const today = useDriverToday(todayRevision)
  return <>
    {welcome && <DriverCompanion {...welcome} groups={today.groups} />}
    <section className="driver-panel driver-orders" aria-labelledby="driver-shipments-title">
    <div className="driver-panel-title">
      <span className="driver-glyph"><Icon name="box" /></span>
      <h2 id="driver-shipments-title">Đơn hàng</h2>
    </div>
    <nav className="driver-order-tabs" aria-label="Nhóm đơn hàng">
      {([['active', 'Đơn đang xử lý'], ['pending', 'Đơn chờ xử lý']] as const).map(([value, label]) =>
        <button key={value} type="button" className={'btn ' + (view === value ? 'btn-primary' : 'btn-outline')}
          aria-current={view === value ? 'page' : undefined} onClick={() => {
            setParams(value === 'active' ? {} : { view: value })
            if (value === 'active') setTodayRevision(revision => revision + 1)
          }}>
          {label}
        </button>)}
    </nav>
    <DriverShipmentView key={view + ':' + initialTrackingNumber} view={view} initialTrackingNumber={initialTrackingNumber}
      refreshToday={() => setTodayRevision(value => value + 1)}>
      {view === 'active' && <DriverToday {...today} />}
    </DriverShipmentView>
  </section></>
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
      <DriverShipmentView key={user?.id} view="history" />
    </section>
  </div>
}

function DriverShipmentView({ view, initialTrackingNumber = '', children, refreshToday }: {
  view: 'active' | 'pending' | 'history'; initialTrackingNumber?: string; children?: ReactNode; refreshToday?: () => void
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
    refreshToday?.()
  }

  return <>
    {children}
    <form className="driver-shipment-search" role="search" aria-label="Tìm đơn được phân công" onSubmit={event => {
      event.preventDefault()
      applySearch(searchDraft)
    }}>
      <div className="driver-shipment-search-field">
        <label htmlFor="driver-shipment-search">{view === 'pending' ? 'Mã vận đơn' : 'Mã vận đơn, địa chỉ lấy/giao hoặc tên người nhận'}</label>
        <input ref={searchInput} id="driver-shipment-search" name="search" role="searchbox" enterKeyHint="search"
          autoComplete="off" spellCheck={false} value={searchDraft} aria-invalid={searchTooLong || undefined}
          aria-describedby={searchTooLong ? 'driver-shipment-search-error' : undefined} onChange={event => {
            setSearchDraft(event.target.value)
            setSearchTooLong(false)
          }} />
      </div>
      <div className="driver-shipment-search-actions">
        <button type="submit" className="btn btn-primary">Tìm đơn</button>
        {(searchDraft || search) && <button type="button" className="btn btn-outline" onClick={() => {
          applySearch('')
          searchInput.current?.focus()
        }}>Xóa tìm kiếm</button>}
      </div>
      {searchTooLong && <p id="driver-shipment-search-error" className="driver-shipment-search-error" role="alert">
        {view === 'pending' ? 'Nhập đầy đủ mã vận đơn để tìm đề nghị được gán.' : 'Từ khóa tìm kiếm tối đa 255 ký tự.'}
      </p>}
    </form>
    {view !== 'pending' && <>
    {view === 'history' && <h2>Đơn đã kết thúc</h2>}
    <div className="driver-shipment-controls">
      <label htmlFor="driver-shipment-status">Trạng thái đơn</label>
      <select id="driver-shipment-status" value={status} onChange={event => {
        setStatus(event.target.value as ShipmentStatus | ''); setCursors([undefined])
      }}>
        <option value="">Tất cả trạng thái</option>
        {(view === 'active' ? ['ASSIGNED', 'PICKED_UP'] as const : ['DELIVERED', 'DELIVERY_FAILED'] as const).map(value =>
          <option key={value} value={value}>{SHIPMENT_STATUS_MAP[value].label}</option>)}
      </select>
      <button type="button" className="btn btn-outline" onClick={() => { setReload(value => value + 1); refreshToday?.() }}>Làm mới danh sách</button>
    </div>
    <DriverShipmentList key={status + ':' + search + ':' + cursor + ':' + reload} status={status || undefined}
      view={view} search={search || undefined} cursor={cursor}
      pageNumber={cursors.length} onPrevious={() => setCursors(values => values.slice(0, -1))}
      onNext={next => setCursors(values => [...values, next])} onRetry={() => setReload(value => value + 1)} />
    </>}
    {view !== 'active' && (!search || isTrackingNumber(search.toUpperCase())) && <>
      {view === 'history' && <h2>Lượt gán đã kết thúc</h2>}
      <DriverAssignmentList key={search + ':' + reload} view={view} trackingNumber={search ? search.toUpperCase() : undefined} />
    </>}
  </>
}

function ShipmentStops({ shipment }: { shipment: ShipmentResponse }) {
  return <dl className="driver-stops">
    <div><dt>Lấy hàng</dt><dd>{shipment.pickupAddress}</dd></div>
    <div><dt>Giao hàng</dt><dd>{shipment.dropoffAddress}</dd></div>
  </dl>
}

function DriverShipmentList({ view, status, search, cursor, pageNumber, onPrevious, onNext, onRetry }: {
  view: 'active' | 'history'
  status?: ShipmentStatus; search?: string; cursor?: string; pageNumber: number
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
        const value = await getShipments({ status, cursor, limit: 20, driverView: view, ...(search ? { search } : {}) }, signal)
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
  }, [view, status, search, cursor])

  if (error) return <div className="driver-list-message" role="alert"><p>{error}</p>
    <button type="button" className="btn btn-outline" onClick={onRetry}>Thử tải lại danh sách</button></div>
  if (!page) return <p className="driver-list-message" role="status">Đang tải đơn được phân công…</p>
  const emptyMessage = search ? 'Không tìm thấy đơn khớp với từ khóa' + (status ? ' và trạng thái đã chọn.' : '.')
    : status ? 'Không có đơn phù hợp trạng thái đã chọn.' : 'Chưa có đơn trên trang này.'
  return <>
    {(!search || page.data.length > 0) && <p className="driver-list-count" role="status">{page.data.length} đơn trên trang {pageNumber}.</p>}
    {page.data.length === 0 ? <p className="driver-list-message" role={search ? 'status' : undefined}>{emptyMessage}</p> :
      <ul className="driver-shipment-list">{page.data.map(item => <li key={item.id}>
        <div className="driver-card-heading">
          <h3 translate="no">{item.trackingNumber}</h3><StatusBadge status={item.status} />
        </div>
        <ShipmentStops shipment={item} />
        <div className="driver-card-foot">
          <p><strong>Người nhận:</strong> {item.recipientName}</p>
          <Link className="btn btn-outline" to={'/driver/shipments/' + item.id}
            state={view === 'history' ? { fromHistory: true } : undefined}
            aria-label={'Xem đơn ' + item.trackingNumber}>Xem đơn</Link>
        </div>
      </li>)}</ul>}
    {(!search || pageNumber > 1 || page.pagination.hasMore) && <nav className="driver-shipment-actions" aria-label="Phân trang đơn tài xế">
      <button type="button" className="btn btn-outline" disabled={pageNumber === 1} onClick={onPrevious}>Trang trước</button>
      <span>Trang {pageNumber}</span>
      <button type="button" className="btn btn-outline" disabled={!page.pagination.hasMore}
        onClick={() => { if (page.pagination.nextCursor) onNext(page.pagination.nextCursor) }}>Trang tiếp</button>
    </nav>}
  </>
}
