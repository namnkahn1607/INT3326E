import { useCallback, useEffect, useMemo, useRef, useState, type UIEvent } from 'react'
import { useSearchParams } from 'react-router'
import { ApiError } from '../../api/client'
import { getDrivers } from '../../api/endpoints/drivers'
import { getManualOffer, sendManualOffer, type ManualDispatchOffer } from '../../api/endpoints/driver-assignments'
import { getShipmentById, getShipments, isShipmentId } from '../../api/endpoints/shipments'
import { StatusBadge } from '../../components/ui/StatusBadge'
import { Icon } from '../../components/ui/Icon'
import type { DriverResponse } from '../../types/driver-api'
import type { ShipmentDetail, ShipmentResponse } from '../../types/shipment-api'
import { formatDateTime } from '../../utils'
import { useAuth } from '../auth/useAuth'
import { AdminPageFeedback } from './AdminPageFeedback'
import { adminErrorMessage } from './admin-errors'
import { AdminShipmentDetail } from './AdminShipmentDetail'
import { useAdminFeed } from './useAdminFeed'
import { sortAssignmentOrders } from './assignment-order-sort'
import { useGpsClock } from '../../components/shipment/useGpsClock'
import { gpsFreshness } from '../../components/shipment/gps-freshness'
import { AutoDispatchControls } from './AutoDispatchControls'
import './admin-api.css'
import './admin-assignment.css'

export function AdminAssignmentPage() {
  const { user } = useAuth()
  return <Assignment key={user?.id ?? 'signed-out'} />
}

function Assignment() {
  const now = useGpsClock()
  const [params, setParams] = useSearchParams()
  const id = params.get('shipmentId') ?? ''
  const [status, setStatus] = useState<'CREATED' | 'ASSIGNED'>('CREATED')
  const [busy, setBusy] = useState(false)
  const [selectedDriver, setSelectedDriver] = useState<string | null>(null)
  const [review, setReview] = useState<{ id: string; driver: DriverResponse } | null>(null)
  const [notice, setNotice] = useState('')
  const load = useCallback((cursor: string | undefined, signal: AbortSignal) => getShipments({ status, cursor }, signal), [status])
  const state = useAdminFeed(load, status)
  const loadDrivers = useCallback((cursor: string | undefined, signal: AbortSignal) => getDrivers({ cursor }, signal), [])
  const directory = useAdminFeed(loadDrivers, 'drivers')
  const target = directory.page?.data.find(driver => driver.id === selectedDriver) ?? null
  const location = target && gpsFreshness(target.currentLocation, target.locationClientTimestamp, target.isLocationStale, now) === 'fresh' ? target.currentLocation : null
  const orders = useMemo(() => sortAssignmentOrders(state.page?.data ?? [], location), [state.page?.data, location])
  // A browser history change must discard the previous confirmation intent.
  if (review && review.id !== id) setReview(null)
  const activeReview = review?.id === id ? review : null
  const reviewButton = useRef<HTMLButtonElement>(null), wasReviewing = useRef(false)
  useEffect(() => {
    // The opener becomes enabled only after the modal has unmounted.
    if (wasReviewing.current && !activeReview) reviewButton.current?.focus()
    wasReviewing.current = !!activeReview
  }, [activeReview])
  const locked = busy || !!activeReview
  const canReview = !!target && isShipmentId(id) && !locked && !state.loading && !directory.loading
  function clear() { setParams({}); setNotice('') }
  function closeReview() { setReview(null) }
  return <div className="admin-page admin-api-page admin-assignment-page">
    <div className="page-header"><h1 className="page-title">Phân công tài xế</h1>
      <div className="assignment-toolbar">
      <AutoDispatchControls disabled={locked} onLock={setBusy} onChanged={() => { state.refresh(); directory.refresh() }} />
      <div className="assignment-status-filter">
        <label htmlFor="assignment-status">Trạng thái đơn</label>
        <select id="assignment-status" disabled={locked} value={status} onChange={event => { setStatus(event.target.value as 'CREATED' | 'ASSIGNED'); clear() }}>
          <option value="CREATED">Chờ phân công</option><option value="ASSIGNED">Đã phân công — có thể gán lại</option>
        </select>
      </div>
      </div>
    </div>
    {notice && <p className="admin-api-message assignment-success" role="status">{notice}</p>}
    <div className="assignment-split-layout">
      <DriverChoices directory={directory} locked={locked} selected={target?.id ?? null}
        onSelect={driver => { setSelectedDriver(driver?.id ?? null); setNotice('') }} />
      <section className="assignment-col assignment-orders" aria-labelledby="assignment-orders-title">
        <div className="col-header"><h2 id="assignment-orders-title"><Icon name="box" />Đơn hàng</h2>
          <div className="assignment-heading-actions">
            <button ref={reviewButton} className="btn btn-primary" type="button" disabled={!canReview}
              onClick={() => { if (canReview && target) setReview({ id, driver: target }) }}>Xác nhận lựa chọn</button>
            <button type="button" className="assignment-refresh" aria-label="Tải lại đơn hàng" title="Tải lại đơn hàng"
              disabled={locked || state.loading} onClick={() => { clear(); state.refresh() }}><Icon name="refresh" /></button>
          </div>
        </div>
        <AdminPageFeedback loading={state.loading} error={state.error} empty={state.page?.data.length === 0} label="đơn hàng" onRetry={state.refresh} />
        <div className="assignment-cards-list" role="region" aria-label="Danh sách đơn để phân công" tabIndex={0} onScroll={event => loadNearEnd(event, state, locked)}>
          {orders.map(item => <button type="button" key={item.id}
            className={'assignment-select-card ui-selection-card' + (id === item.id ? ' selected' : '')}
            disabled={locked || !target} aria-pressed={id === item.id} title={!target ? 'Chọn tài xế trước' : undefined}
            onClick={() => { setNotice(''); if (id === item.id) clear(); else setParams({ shipmentId: item.id }) }}>
            <div className="card-top"><strong>{item.trackingNumber}</strong><StatusBadge status={item.status} /></div>
            <span className="assignment-recipient">{item.recipientName}</span>
            <span className="assignment-route"><span title={item.pickupAddress}>{item.pickupAddress}</span><Icon name="arrow" /><span title={item.dropoffAddress}>{item.dropoffAddress}</span></span>
          </button>)}
          <FeedTail state={state} label="đơn hàng" locked={locked} />
        </div>
        {id && !isShipmentId(id) && <p className="admin-api-error" role="alert">Mã đơn không hợp lệ. Chọn lại đơn từ danh sách.</p>}
      </section>
    </div>
    {activeReview && <AssignmentDialog key={activeReview.id + ':' + activeReview.driver.id} id={activeReview.id} driver={activeReview.driver}
      onClose={closeReview} onLock={setBusy} onInvalidate={() => setSelectedDriver(null)} onDirectoryRefresh={directory.refresh}
      onAssigned={(result, driver) => {
        setReview(null); setBusy(false); setSelectedDriver(null); setParams({})
        setNotice('Đã gửi đề nghị đơn ' + result.trackingNumber + ' cho ' + driver.name + '. Hạn phản hồi ' + formatDateTime(result.expiresAt) + '.')
        state.refresh(); directory.refresh()
      }} />}
  </div>
}

type DriverDirectory = ReturnType<typeof useAdminFeed<DriverResponse>>
type FeedState = Pick<DriverDirectory, 'loadingMore' | 'moreError' | 'loadMore'>

function loadNearEnd(event: UIEvent<HTMLDivElement>, state: FeedState, locked: boolean) {
  const element = event.currentTarget
  if (!locked && !state.loadingMore && !state.moreError && element.scrollHeight - element.scrollTop - element.clientHeight < 80) void state.loadMore()
}

function FeedTail({ state, label, locked }: { state: FeedState; label: string; locked: boolean }) {
  if (state.loadingMore) return <p className="assignment-feed-status" role="status">Đang tải thêm {label}…</p>
  if (state.moreError) return <div className="assignment-feed-status" role="alert"><p>{adminErrorMessage(state.moreError)}</p>
    <button className="btn btn-outline" type="button" disabled={locked} onClick={() => void state.loadMore()}>Thử lại</button></div>
  return null
}

function DriverChoices({ directory: state, locked, selected, onSelect }: {
  directory: DriverDirectory; locked: boolean; selected: string | null
  onSelect: (driver: DriverResponse | null) => void
}) {
  function change(action: () => void) { onSelect(null); action() }
  return <section className="assignment-col assignment-drivers" aria-labelledby="assignment-drivers-title">
    <div className="col-header"><h2 id="assignment-drivers-title"><Icon name="truck" />Tài xế</h2>
      <button className="assignment-refresh" type="button" aria-label="Tải lại tài xế" title="Tải lại tài xế" disabled={locked || state.loading} onClick={() => change(state.refresh)}><Icon name="refresh" /></button></div>
    <AdminPageFeedback loading={state.loading} error={state.error} empty={state.page?.data.length === 0} label="tài xế" onRetry={() => change(state.refresh)} />
    {state.page && <>
      <div className="assignment-cards-list" role="region" aria-label="Danh sách tài xế để phân công" tabIndex={0} onScroll={event => loadNearEnd(event, state, locked)}>{state.page.data.map(driver => <button type="button" key={driver.id}
        className={'assignment-select-card ui-selection-card' + (selected === driver.id ? ' selected' : '')}
        disabled={locked} aria-pressed={selected === driver.id} title={driver.id} onClick={() => onSelect(driver)}>
        <span className="assignment-driver-heading"><strong>{driver.name}</strong><span className="assignment-count">{driver.activeShipmentCount} đơn</span></span>
        <span className="admin-api-id">{driver.id}</span>
      </button>)}<FeedTail state={state} label="tài xế" locked={locked} /></div>
    </>}
  </section>
}

type Phase = 'loading' | 'review' | 'submitting' | 'reconciling' | 'blocked'

function AssignmentDialog({ id, driver, onClose, onLock, onInvalidate, onAssigned, onDirectoryRefresh }: {
  id: string; driver: DriverResponse; onClose: () => void; onLock: (locked: boolean) => void
  onInvalidate: () => void; onAssigned: (result: ManualDispatchOffer, driver: DriverResponse) => void; onDirectoryRefresh: () => void
}) {
  const [detail, setDetail] = useState<ShipmentResponse | ShipmentDetail | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [intentValid, setIntentValid] = useState(true)
  const [error, setError] = useState<unknown>()
  const [notice, setNotice] = useState('')
  const reading = useRef<AbortController | null>(null)
  const writing = useRef<AbortController | null>(null)
  const posting = useRef(false), mounted = useRef(false)
  const dialog = useRef<HTMLDialogElement>(null), heading = useRef<HTMLHeadingElement>(null)
  useEffect(() => {
    mounted.current = true
    const controller = new AbortController()
    reading.current = controller
    getShipmentById(id, controller.signal).then(value => {
      if (!controller.signal.aborted) { setDetail(value); setPhase('review') }
    }).catch(cause => { if (!controller.signal.aborted) { setError(cause); setPhase('blocked') } })
    return () => { mounted.current = false; reading.current?.abort(); writing.current?.abort(); onLock(false) }
  }, [id, onLock])
  useEffect(() => {
    const element = dialog.current!, opener = document.activeElement
    element.showModal(); heading.current?.focus()
    return () => {
      element.close()
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
    }
  }, [])
  const assignable = detail?.status === 'CREATED' || detail?.status === 'ASSIGNED'
  const sameDriver = driver.id === detail?.driverId
  const locked = phase === 'submitting' || phase === 'reconciling'
  const canSubmit = phase === 'review' && intentValid && assignable && !sameDriver

  function close() {
    if (posting.current || locked) return
    dialog.current?.close(); onClose()
  }
  async function readLatest(reason = 'Thông tin chi tiết cần được xác minh lại.') {
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    setPhase('reconciling'); onLock(true); setIntentValid(false); onInvalidate(); setError(undefined); setNotice(reason)
    try {
      const value = await getShipmentById(id, controller.signal)
      const offer = await getManualOffer(id, controller.signal).catch(() => null)
      if (!controller.signal.aborted) {
        setDetail(value); setPhase('review'); onDirectoryRefresh()
        setNotice(offer?.driverId === driver.id
          ? 'Máy chủ đã nhận đề nghị. Đang chờ tài xế phản hồi.'
          : reason + ' Đã đọc lại trạng thái hiện tại. Chọn lại tài xế và xác nhận mới nếu vẫn muốn phân công.')
      }
    } catch (cause) {
      if (!controller.signal.aborted) { setError(cause); setPhase('blocked'); setNotice(reason + ' Chưa đọc được kết quả hiện tại; thao tác ghi đang bị khóa.') }
    } finally { if (mounted.current) onLock(false) }
  }
  async function submit() {
    if (posting.current || !canSubmit || !detail) return
    posting.current = true
    const controller = new AbortController()
    writing.current = controller
    setPhase('submitting'); setError(undefined); setNotice(''); onLock(true)
    try {
      const result = await sendManualOffer(id, driver.id, controller.signal)
      if (!mounted.current) return
      onAssigned(result, driver)
    } catch (cause) {
      if (!mounted.current) return
      const uncertain = !(cause instanceof ApiError) || cause.status >= 500 ||
        (cause.status === 409 && cause.code !== 'USER_NOT_PROVISIONED') ||
        ['REQUEST_TIMEOUT', 'NETWORK_ERROR', 'INVALID_RESPONSE'].includes(cause.code)
      if (uncertain) await readLatest(adminErrorMessage(cause))
      else { setError(cause); setIntentValid(false); onInvalidate(); setPhase('review') }
    } finally {
      posting.current = false
      if (mounted.current) onLock(false)
    }
  }

  return <dialog ref={dialog} className="assignment-dialog" aria-labelledby="assignment-review-title"
    aria-busy={phase === 'loading' || locked} onCancel={event => { event.preventDefault(); close() }}
    onClick={event => {
      if (event.target !== event.currentTarget) return
      const bounds = event.currentTarget.getBoundingClientRect()
      if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) close()
    }}>
    <header className="assignment-dialog-header">
      <h2 id="assignment-review-title" ref={heading} tabIndex={-1}>{detail?.driverId ? 'Gán lại tài xế' : 'Xác nhận phân công'}</h2>
      <button className="assignment-dialog-close" type="button" aria-label="Đóng cửa sổ" disabled={locked} onClick={close}><Icon name="close" /></button>
    </header>
    <div className="assignment-dialog-body">
      <section className="assignment-review-order" aria-label="Thông tin đơn hàng">
        <p className="assignment-column-label">Đơn hàng</p>
        {phase === 'loading' && <AdminPageFeedback loading label="chi tiết đơn" onRetry={() => void readLatest()} />}
        {detail && <>
          <AdminShipmentDetail shipment={detail} compact />
          <dl className="assignment-extra-detail">
            <div><dt>Số điện thoại người nhận</dt><dd>{detail.recipientPhone}</dd></div>
            {detail.packageDescription && <div><dt>Hàng hóa</dt><dd>{detail.packageDescription}</dd></div>}
            {detail.packageWeightKg !== null && <div><dt>Khối lượng</dt><dd>{detail.packageWeightKg} kg</dd></div>}
            {detail.notes && <div><dt>Ghi chú</dt><dd>{detail.notes}</dd></div>}
          </dl>
        </>}
      </section>
      <section className="assignment-review-driver" aria-label="Thông tin tài xế">
        <p className="assignment-column-label">Tài xế</p>
        <h3>{driver.name}</h3>
        <dl className="assignment-extra-detail">
          <div><dt>Mã tài xế</dt><dd className="admin-api-id">{driver.id}</dd></div>
          <div><dt>Đơn đang xử lý</dt><dd>{driver.activeShipmentCount}</dd></div>
          {driver.currentLocation && <div><dt>Vị trí gần nhất</dt><dd>{driver.currentLocation.lat}, {driver.currentLocation.lng}</dd></div>}
          {driver.locationClientTimestamp && <div><dt>GPS cập nhật</dt><dd>{formatDateTime(driver.locationClientTimestamp)}</dd></div>}
        </dl>
      </section>
      <div className="assignment-dialog-feedback">
        {notice && <p className="admin-api-message" role="status">{notice}</p>}
        {!!error && <p className="admin-api-message admin-api-error" role="alert">{adminErrorMessage(error)}</p>}
        {phase === 'reconciling' && <p role="status">Đang đọc lại chi tiết, không gửi lại Assign.</p>}
        {phase === 'blocked' && <button className="btn btn-outline" type="button" onClick={() => void readLatest()}>Đọc lại chi tiết</button>}
        {detail && !assignable && <p id="assignment-disabled" role="status">Đơn không còn cho phép phân công vì đã lấy hàng hoặc kết thúc.</p>}
        {sameDriver && <p id="assignment-disabled" role="status">Người được chọn đã là tài xế hiện hành; không cần gửi lại.</p>}
      </div>
    </div>
    <footer className="assignment-dialog-footer">
      <button className="btn btn-outline" type="button" disabled={locked} onClick={close}>Hủy</button>
      <button className="btn btn-primary" type="button" disabled={!canSubmit} aria-busy={locked}
        aria-describedby={detail && (!assignable || sameDriver) ? 'assignment-disabled' : undefined} onClick={() => void submit()}>
        {phase === 'submitting' ? 'Đang phân công…' : phase === 'reconciling' ? 'Đang đọc lại…' : 'Xác nhận phân công'}
      </button>
    </footer>
  </dialog>
}
