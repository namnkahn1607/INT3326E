import { useEffect, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router'
import { getShipments } from '../../api/endpoints/shipments'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { AppliedFilters, type AppliedFilter } from '../../components/ui/AppliedFilters'
import { DataSkeleton } from '../../components/ui/DataSkeleton'
import { formatDateTime } from '../../utils'
import { SHIPMENT_STATUS_MAP, type ShipmentStatus } from '../../types/shipment'
import type { ShipmentPage } from '../../types/shipment-api'
import { useAuth } from '../auth/useAuth'
import { shipmentErrorMessage } from './shipment-form'
import './customer-api.css'
import { customerSearch } from './customer-search'

const historyStatuses: ShipmentStatus[] = ['DELIVERED', 'DELIVERY_FAILED']

export function CustomerShipmentsPage({ history = false }: { history?: boolean }) {
  const { user } = useAuth()
  return <CustomerList key={(user?.id ?? 'signed-out') + ':' + history} history={history} />
}

function CustomerList({ history }: { history: boolean }) {
  const [params, setParams] = useSearchParams()
  const searchForm = useRef<HTMLFormElement>(null)
  const trackingNumber = params.get('trackingNumber')?.trim() || undefined
  const search = params.get('search')?.trim() || undefined
  const rawStatus = params.get('status') ?? ''
  const statuses = history ? historyStatuses : Object.keys(SHIPMENT_STATUS_MAP) as ShipmentStatus[]
  const filter = statuses.includes(rawStatus as ShipmentStatus) ? rawStatus as ShipmentStatus : history ? 'DELIVERED' : ''
  const scope = JSON.stringify([trackingNumber, search, filter])
  const [paging, setPaging] = useState<{ scope: string; cursors: (string | undefined)[] }>({ scope, cursors: [undefined] })
  // A cursor belongs to its filter set, including when browser Back changes the URL.
  const cursors = paging.scope === scope ? paging.cursors : [undefined]
  const [reload, setReload] = useState(0)
  const cursor = cursors.at(-1)
  function update(filters: { status?: string; trackingNumber?: string; search?: string }) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(filters)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    setPaging({ scope: '', cursors: [undefined] })
    setParams(next)
  }
  function clear() {
    searchForm.current?.reset()
    update({ status: '', trackingNumber: '', search: '' }); document.getElementById('customer-status')?.focus()
  }
  const applied: AppliedFilter[] = []
  if (filter && (!history || filter !== 'DELIVERED')) applied.push({ key: 'status', label: 'Trạng thái', value: SHIPMENT_STATUS_MAP[filter].label,
    onRemove: () => { update({ status: '' }); document.getElementById('customer-status')?.focus() } })
  if (trackingNumber) applied.push({ key: 'tracking', label: 'Mã vận đơn', value: trackingNumber,
    onRemove: () => { update({ trackingNumber: '' }); document.getElementById('customer-status')?.focus() } })
  if (search) applied.push({ key: 'search', label: 'Từ khóa', value: search,
    onRemove: () => { update({ search: '' }); document.getElementById('customer-tracking')?.focus() } })
  return <div className={'page-container customer-api-page' + (history ? ' customer-history-page' : '')}>
    <div className="page-header"><div>
      <h1 className="page-title">{history ? 'Lịch sử giao hàng' : 'Đơn hàng của tôi'}</h1>
      <p className="page-subtitle">{history ? 'Đơn đã giao thành công hoặc giao thất bại.' : 'Tra cứu đơn hàng và theo dõi tình trạng giao nhận.'}</p>
    </div></div>
    <form ref={searchForm} className="ui-search-form" onSubmit={event => {
      event.preventDefault()
      update(customerSearch(String(new FormData(event.currentTarget).get('trackingNumber') ?? '')))
    }}>
      <div className="ui-search-field"><label htmlFor="customer-tracking">Tìm đơn hàng</label>
        <input key={trackingNumber ?? search ?? ''} id="customer-tracking" name="trackingNumber" defaultValue={trackingNumber ?? search ?? ''}
          maxLength={100} placeholder="Mã vận đơn, tên hoặc SĐT người nhận…" spellCheck={false} autoComplete="off" /></div>
      <button type="submit" className="btn btn-outline">Tra cứu</button>
    </form>
    <div className="filter-toolbar" role="group" aria-label="Lọc đơn hàng">
      <label htmlFor="customer-status">Trạng thái</label>
      <select id="customer-status" value={filter} onChange={event => {
        update({ status: event.target.value })
      }}>
        {!history && <option value="">Tất cả trạng thái</option>}
        {statuses.map(value =>
          <option key={value} value={value}>{SHIPMENT_STATUS_MAP[value].label}</option>)}
      </select>
      <button type="button" className="btn btn-outline" onClick={() => setReload(value => value + 1)}>Làm mới</button>
    </div>
    <AppliedFilters filters={applied} onClear={clear} />
    <ShipmentListData key={scope + ':' + cursor + ':' + reload} history={history} status={filter || undefined} cursor={cursor}
      trackingNumber={trackingNumber} search={search}
      onClear={clear} pageNumber={cursors.length} onPrevious={() => setPaging({ scope, cursors: cursors.slice(0, -1) })}
      onNext={next => setPaging({ scope, cursors: [...cursors, next] })} onRetry={() => setReload(value => value + 1)} />
  </div>
}

function ShipmentListData({ history, status, cursor, trackingNumber, search, pageNumber, onPrevious, onNext, onRetry, onClear }: {
  history: boolean
  status?: ShipmentStatus; cursor?: string; pageNumber: number
  trackingNumber?: string; search?: string
  onPrevious: () => void; onNext: (cursor: string) => void; onRetry: () => void
  onClear: () => void
}) {
  const [page, setPage] = useState<ShipmentPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    getShipments({ status, cursor, ...(trackingNumber ? { trackingNumber } : {}), ...(search ? { search, searchMode: 'query' as const } : {}) }, controller.signal).then(value => {
      if (!controller.signal.aborted) setPage(value)
    }).catch(cause => { if (!controller.signal.aborted) setError(shipmentErrorMessage(cause)) })
    return () => controller.abort()
  }, [status, cursor, trackingNumber, search])

  if (error) return <div className="customer-error" role="alert"><h2>Chưa tải được danh sách</h2><p>{error}</p>
    <button type="button" className="btn btn-outline" onClick={onRetry}>Thử lại</button></div>
  if (!page) return <DataSkeleton label="Đang tải danh sách đơn…" />
  const filtered = !!trackingNumber || (history ? status !== 'DELIVERED' : !!status)
  const historyEmptyTitle = trackingNumber ? 'Không có kết quả phù hợp'
    : status === 'DELIVERY_FAILED' ? 'Chưa có đơn giao thất bại' : 'Chưa có đơn giao thành công'
  const emptyTitle = filtered ? 'Không có kết quả phù hợp' : pageNumber > 1 ? 'Không còn đơn trên trang này' : 'Chưa có đơn hàng'
  return <>
    {!history && <p className="ui-result-count" role="status">{page.data.length} đơn trên trang {pageNumber}{filtered ? ' theo bộ lọc hiện tại' : ''}.</p>}
    {page.data.length === 0 ? <section className="customer-empty">
      <h2>{history ? historyEmptyTitle : emptyTitle}</h2>
      {!history && <p>{filtered ? 'Thử bỏ bớt điều kiện hoặc kiểm tra lại mã vận đơn.' : pageNumber > 1 ? 'Quay về trang trước để tiếp tục xem đơn.' : 'Chọn “Tạo đơn mới” trên thanh điều hướng để tạo đơn giao hàng đầu tiên.'}</p>}
      {!history && filtered && <button type="button" className="btn btn-outline" onClick={onClear}>Xóa bộ lọc</button>}
    </section> : <div className="data-table-wrapper customer-orders-table" role="region" aria-label={history ? 'Lịch sử giao hàng' : 'Đơn hàng, cuộn ngang để xem đầy đủ'} tabIndex={0}>
      <table className="data-table"><thead><tr><th scope="col">{history ? 'Mã vận đơn / Cập nhật' : 'Mã vận đơn / Ngày tạo'}</th><th scope="col">Điểm lấy → Điểm giao</th>
        <th scope="col">Người nhận</th><th scope="col">Trạng thái</th><th scope="col">Thao tác</th></tr></thead>
        <tbody>{page.data.map(item => <tr key={item.id}>
          <td><strong className="tracking-code" translate="no">{item.trackingNumber}</strong><time className="ui-table-secondary" dateTime={history ? item.updatedAt : item.createdAt}>{formatDateTime(history ? item.updatedAt : item.createdAt)}</time></td>
          <td><span className="ui-order-address"><strong>Lấy:</strong> {item.pickupAddress}</span><span className="ui-order-address"><strong>Giao:</strong> {item.dropoffAddress}</span></td>
          <td>{item.recipientName}</td><td><StatusBadge status={item.status} /></td>
          <td><Link className="btn btn-outline" to={'/customer/shipments/' + item.id} aria-label={'Xem chi tiết đơn ' + item.trackingNumber}>Xem chi tiết</Link></td>
        </tr>)}</tbody></table>
    </div>}
    <nav className="customer-pagination" aria-label="Phân trang đơn hàng">
      <button type="button" className="btn btn-outline" disabled={pageNumber === 1} aria-describedby={pageNumber === 1 ? 'customer-page-boundary' : undefined} onClick={onPrevious}>Trang trước</button>
      <span>Trang {pageNumber}</span>
      <button type="button" className="btn btn-outline" data-testid="next-page" disabled={!page.pagination.hasMore} aria-describedby={!page.pagination.hasMore ? 'customer-page-boundary' : undefined}
        onClick={() => { if (page.pagination.nextCursor) onNext(page.pagination.nextCursor) }}>Trang tiếp</button>
    </nav>
    <p id="customer-page-boundary" className={history ? 'sr-only' : 'ui-disabled-reason'}>{pageNumber === 1 ? 'Bạn đang ở trang đầu. ' : ''}{!page.pagination.hasMore ? 'Không còn trang tiếp theo trong kết quả hiện tại.' : ''}</p>
  </>
}
