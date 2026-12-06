import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useOutletContext, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { confirmHandoverReceipt } from '../../api/endpoints/driver-trust'
import { deliverShipment, failShipment, getShipmentById, normalizeDeliveryNotes, normalizeFailureReason, pickupShipment } from '../../api/endpoints/shipments'
import { ShipmentLifecycleDetails } from '../../components/shipment/ShipmentLifecycleDetails'
import { ShipmentPriceDetails } from '../../components/shipment/ShipmentPriceDetails'
import { Icon } from '../../components/ui/Icon'
import { StatusBadge } from '../../components/ui/StatusBadge'
import type { ShipmentDetail, ShipmentResponse } from '../../types/shipment-api'
import { formatDateTime, formatNumber } from '../../utils'
import { useAuth } from '../auth/useAuth'
import { DriverEvidencePanel } from '../driver-trust/DriverEvidencePanel'
import { useShipmentEvidence } from '../driver-trust/useDriverTrust'
import { driverShipmentError, splitAddressLine } from './driver-shipment-error'
import type { DriverGpsOutlet } from './DriverGpsSession'
import { DriverShipmentDirections } from './DriverShipmentDirections'
import './driver.css'

type Phase = 'loading' | 'ready' | 'review' | 'submitting' | 'reconciling' | 'blocked'

const OTHER_FAILURE_REASON = 'Lý do khác'
const FAILURE_REASON_CHOICES = ['Không liên lạc được', 'Sai địa chỉ', 'Người nhận từ chối', OTHER_FAILURE_REASON] as const

export function DriverShipmentDetailPage() {
  const { id = '' } = useParams()
  const { user, loading } = useAuth()
  if (loading) return <p role="status">Đang kiểm tra phiên tài xế…</p>
  if (!user || user.role !== 'DRIVER') return <p role="alert">Cần đăng nhập bằng tài khoản Driver.</p>
  return <DriverShipmentDetail key={user.id + ':' + id} id={id} />
}

function DriverShipmentDetail({ id }: { id: string }) {
  const { observeShipment, getDirectionsOrigin } = useOutletContext<DriverGpsOutlet | null>() ?? {}
  const { state } = useLocation()
  const fromHistory = state?.fromHistory === true
  const fromMap = state?.fromMap === true
  // Giữ đúng điểm vào: tab Lịch sử hiện tại hoặc trang lịch sử riêng.
  const historyPath = state?.historyPath === '/driver/history' ? '/driver/history' : '/driver?view=history'
  const backTo = fromMap ? '/driver?view=map&shipmentId=' + encodeURIComponent(id) : fromHistory ? historyPath : '/driver'
  const [shipment, setShipment] = useState<ShipmentResponse | ShipmentDetail | null>(null)
  const [phase, setPhase] = useState<Phase>('loading')
  const [notes, setNotes] = useState('')
  const [failure, setFailure] = useState(false)
  const [failureChoice, setFailureChoice] = useState<(typeof FAILURE_REASON_CHOICES)[number] | ''>('')
  const [customReason, setCustomReason] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [proofBusy, setProofBusy] = useState(false)
  const proof = useShipmentEvidence(shipment?.id, shipment?.status)
  const receiptRequired = proof.data?.receiptRequired === true
  const proofReady = !proofBusy && (proof.enabled === false || !!proof.data && proof.data.requiredKinds.every(kind =>
    proof.data!.evidence.some(photo => photo.referenceId === proof.data!.referenceId && photo.kind === kind)))
  const reading = useRef<AbortController | null>(null)
  const writing = useRef<AbortController | null>(null)
  const posting = useRef(false)
  const confirmed = useRef<ShipmentResponse | null>(null)
  const reviewPanel = useRef<HTMLElement | null>(null)
  const reviewButton = useRef<HTMLButtonElement | null>(null)
  const refreshButton = useRef<HTMLButtonElement | null>(null)
  const notesInput = useRef<HTMLTextAreaElement | null>(null)
  const firstFailureChoice = useRef<HTMLInputElement | null>(null)
  const previousPhase = useRef<Phase>('loading')
  const customReasonSelected = failureChoice === OTHER_FAILURE_REASON
  const failureReason = customReasonSelected ? customReason : failureChoice

  useEffect(() => {
    const controller = new AbortController()
    reading.current = controller
    getShipmentById(id, controller.signal).then(value => {
      if (!controller.signal.aborted) {
        observeShipment?.(value)
        setShipment(value); setPhase('ready')
      }
    }).catch(cause => {
      if (!controller.signal.aborted) { setError(driverShipmentError(cause)); setPhase('blocked') }
    })
    return () => { reading.current?.abort(); writing.current?.abort() }
  }, [id, observeShipment])
  useEffect(() => {
    if (phase === 'review') reviewPanel.current?.focus()
    else if (phase === 'blocked') refreshButton.current?.focus()
    else if (previousPhase.current === 'review' && phase === 'ready') reviewButton.current?.focus()
    previousPhase.current = phase
  }, [phase])
  useEffect(() => { if (failure) firstFailureChoice.current?.focus() }, [failure])

  async function readLatest(message = '', attemptedPickup = false) {
    reading.current?.abort()
    const controller = new AbortController()
    reading.current = controller
    const snapshot = confirmed.current
    const confirmedMessage = snapshot ? snapshot.status === 'PICKED_UP'
      ? 'Máy chủ đã xác nhận lấy hàng.' : snapshot.status === 'DELIVERY_FAILED'
        ? 'Máy chủ đã xác nhận giao thất bại.' : 'Máy chủ đã xác nhận giao thành công.' : ''
    setPhase('reconciling'); setError(message); setNotes(''); setFieldError('')
    setFailure(false); setFailureChoice(''); setCustomReason('')
    setNotice(confirmedMessage || 'Đang đọc lại trạng thái hiện tại.')
    try {
      const value = await getShipmentById(id, controller.signal)
      if (!controller.signal.aborted) {
        observeShipment?.(value, attemptedPickup)
        setShipment(value); setPhase('ready')
        setNotice(confirmedMessage || 'Đã đọc lại trạng thái hiện tại. Hãy kiểm tra trước khi xác nhận thao tác mới.')
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        const accessLost = cause instanceof ApiError && [401, 403, 404].includes(cause.status)
        if (accessLost) confirmed.current = null
        setShipment(accessLost ? null : snapshot); setPhase('blocked'); setError(driverShipmentError(cause))
        setNotice(confirmedMessage ? confirmedMessage + ' Chưa tải được thông tin bổ sung.'
          : 'Chưa đọc được trạng thái hiện tại. Thao tác đang bị khóa.')
      }
    }
  }

  async function submit() {
    if (posting.current || phase !== 'review' || !shipment || !['ASSIGNED', 'PICKED_UP'].includes(shipment.status)) return
    if (failure && shipment.status !== 'PICKED_UP') return
    if (!failure && !proofReady) return
    posting.current = true
    const controller = new AbortController()
    writing.current = controller
    confirmed.current = null
    setPhase('submitting'); setError(''); setNotice('')
    const attemptedPickup = shipment.status === 'ASSIGNED'
    try {
      if (receiptRequired && !failure) {
        await confirmHandoverReceipt(id, controller.signal)
        if (controller.signal.aborted) return
        proof.refresh()
        await readLatest()
        if (!controller.signal.aborted) setNotice('Đã xác nhận nhận bàn giao. Tiếp tục giao đơn và chụp ảnh khi bàn giao cho người nhận.')
        return
      }
      const result = attemptedPickup
        ? await pickupShipment(id, controller.signal) : failure
          ? await failShipment(id, failureReason, controller.signal) : await deliverShipment(id, notes, controller.signal)
      if (controller.signal.aborted) return
      confirmed.current = result
      observeShipment?.(result, attemptedPickup)
      setShipment(result)
      await readLatest()
    } catch (cause) {
      if (!controller.signal.aborted) await readLatest(driverShipmentError(cause), attemptedPickup)
    } finally { posting.current = false }
  }

  const busy = phase === 'loading' || phase === 'submitting' || phase === 'reconciling'
  const pickup = shipment?.status === 'ASSIGNED'
  const delivering = shipment?.status === 'PICKED_UP'
  const actionable = pickup || delivering
  const pickedOrDone = !!shipment && shipment.status !== 'ASSIGNED' && shipment.status !== 'CREATED'
  const terminal = shipment?.status === 'DELIVERED' || shipment?.status === 'DELIVERY_FAILED'
  const dropoff = shipment ? splitAddressLine(shipment.dropoffAddress?.trim() || '...') : null
  const showSideActions = actionable || phase === 'review' || phase === 'submitting'
  const label = receiptRequired && !failure ? 'Xác nhận nhận bàn giao' : pickup ? 'Xác nhận đã lấy hàng' : failure ? 'Xác nhận giao thất bại' : 'Xác nhận giao thành công'

  return <div className="driver-dashboard driver-detail-layout">
    <div className="driver-detail-topbar">
      <Link className="driver-back" to={backTo}>
        <span aria-hidden="true">←</span> {fromMap ? 'Về bản đồ' : fromHistory ? 'Về lịch sử' : 'Về trang chủ'}
      </Link>
      <button ref={refreshButton} type="button" className="btn btn-outline driver-detail-refresh" disabled={busy || phase === 'review'}
        aria-label="Đọc lại thông tin đơn" title="Đọc lại thông tin đơn" onClick={() => void readLatest()}>
        <Icon name="refresh" />
        <span aria-hidden="true">Làm mới</span>
        <span className="ui-visually-hidden">Đọc lại thông tin đơn</span>
      </button>
    </div>

    <section className="driver-shipment-detail" aria-busy={busy} aria-labelledby="driver-detail-title">
      {!shipment && <h1 id="driver-detail-title" className="driver-detail-fallback-title">Chi tiết đơn tài xế</h1>}
      {phase === 'loading' && <p className="driver-detail-callout" role="status">Đang tải chi tiết đơn…</p>}
      {notice && <p className="driver-detail-callout" role="status">{notice}</p>}
      {error && <p className="driver-detail-callout driver-detail-callout--alert" role="alert">{error}</p>}
      {phase === 'submitting' && <p className="driver-detail-callout" role="status">Đang gửi xác nhận…</p>}
      {phase === 'reconciling' && <p className="driver-detail-callout" role="status">Đang tải lại thông tin đơn…</p>}

      {shipment && <div className="driver-detail-grid" data-terminal={(!showSideActions) || undefined}>
        <article className="driver-detail-card">
          <div className="driver-home-card-head">
            <div className="driver-home-card-identity">
              <span className="driver-home-card-icon" aria-hidden="true"><Icon name="box" /></span>
              <div className="driver-detail-heading">
                <h1 id="driver-detail-title" className="driver-detail-kicker">Chi tiết đơn tài xế</h1>
                <h2 translate="no">{shipment.trackingNumber}</h2>
              </div>
            </div>
            <div className="driver-home-card-badges">
              {shipment.isLate && <span className="driver-card-late">Quá hạn</span>}
              <StatusBadge status={shipment.status} />
            </div>
          </div>

          <div className="driver-detail-card-body">
            <dl className="driver-home-stops driver-detail-stops">
              <div className="driver-home-stop" data-stop="pickup" data-done={pickedOrDone || undefined}>
                <span className="driver-home-stop-icon" aria-hidden="true">
                  <Icon name={pickedOrDone ? 'check' : 'box'} />
                </span>
                <dt>{pickedOrDone ? 'Đã lấy hàng' : 'Địa chỉ lấy hàng'}</dt>
                <dd>{shipment.pickupAddress?.trim() || '...'}</dd>
                {pickup && <DriverShipmentDirections shipmentId={shipment.id} key="pickup" stop="pickup" destination={shipment.pickupLocation}
                  getOrigin={() => getDirectionsOrigin?.() ?? null} />}
              </div>

              <div className="driver-home-stop" data-stop="dropoff" data-done={shipment.status === 'DELIVERED' || undefined}>
                <span className="driver-home-stop-icon" aria-hidden="true">
                  <Icon name={shipment.status === 'DELIVERED' ? 'check' : 'pin'} />
                </span>
                <dt>Địa chỉ giao hàng</dt>
                <dd className="driver-home-dropoff">
                  <strong className="driver-home-dropoff-primary">{dropoff?.primary}</strong>
                  {dropoff?.secondary && <span className="driver-home-dropoff-secondary">{dropoff.secondary}</span>}
                </dd>
                {delivering && getDirectionsOrigin &&
                  <DriverShipmentDirections shipmentId={shipment.id} key="dropoff" stop="dropoff" destination={shipment.dropoffLocation}
                    getOrigin={() => getDirectionsOrigin(shipment.id)} />}
              </div>
            </dl>

            <div className="driver-detail-recipient">
              <div className="driver-detail-recipient-info">
                <span className="driver-detail-field-label">Người nhận</span>
                <strong>{shipment.recipientName}</strong>
                <span className="driver-detail-phone">{shipment.recipientPhone}</span>
              </div>
              {delivering && (
                <a className="btn driver-call-btn" href={`tel:${shipment.recipientPhone}`}>
                  <Icon name="phone" />Gọi người nhận
                </a>
              )}
            </div>

            {(shipment.packageDescription || shipment.packageWeightKg != null || shipment.expectedDeliveryAt || shipment.notes) && (
              <div className="driver-detail-extra">
                {(shipment.packageDescription || shipment.packageWeightKg != null || shipment.expectedDeliveryAt) && (
                  <dl className="driver-detail-meta">
                    {shipment.packageDescription && <div><dt>Kiện hàng</dt><dd>{shipment.packageDescription}</dd></div>}
                    {shipment.packageWeightKg != null && <div><dt>Khối lượng</dt><dd>{formatNumber(shipment.packageWeightKg, 3)} kg</dd></div>}
                    {shipment.expectedDeliveryAt && <div><dt>Hạn giao</dt><dd>{formatDateTime(shipment.expectedDeliveryAt)}</dd></div>}
                  </dl>
                )}
                {shipment.notes && (
                  <p className="driver-detail-note"><strong>Ghi chú đơn hàng:</strong> {shipment.notes}</p>
                )}
              </div>
            )}
          </div>
        </article>

        {showSideActions && <div className="driver-detail-side">
          {actionable && !failure && <DriverEvidencePanel key={shipment.id + ':' + shipment.status} shipmentId={shipment.id}
            proof={proof} disabled={phase !== 'ready'} onBusy={setProofBusy} />}

          {actionable && phase === 'ready' && <div className="driver-panel driver-action-card">
            <form className="driver-shipment-form" noValidate onSubmit={event => {
              event.preventDefault()
              if (!failure && !proofReady) return
              if (failure && !failureChoice) {
                setFieldError('Chọn lý do giao thất bại.'); firstFailureChoice.current?.focus()
                return
              }
              try {
                if (!failure) setNotes(pickup ? '' : normalizeDeliveryNotes(notes))
                else if (customReasonSelected) setCustomReason(normalizeFailureReason(customReason))
                setFieldError(''); setError(''); setPhase('review')
              } catch { setFieldError(failure ? 'Nhập lý do từ 5 đến 500 ký tự.' : 'Ghi chú giao hàng tối đa 255 ký tự.'); notesInput.current?.focus() }
            }}>
              {failure ? <>
                <fieldset className="driver-failure-choices" aria-invalid={!!fieldError && !failureChoice}
                  aria-describedby={fieldError && !failureChoice ? 'driver-failure-error' : undefined}>
                  <legend>Lý do giao thất bại <span className="shipment-required" aria-hidden="true">*</span></legend>
                  {FAILURE_REASON_CHOICES.map((choice, index) => <label key={choice}>
                    <input ref={index === 0 ? firstFailureChoice : undefined} type="radio" name="failureReason" value={choice}
                      checked={failureChoice === choice} required onChange={() => { setFailureChoice(choice); setFieldError('') }} />
                    {choice}
                  </label>)}
                </fieldset>
                {customReasonSelected && <>
                  <label htmlFor="driver-failure-reason">Nhập lý do <span className="shipment-required" aria-hidden="true">*</span></label>
                  <textarea ref={notesInput} id="driver-failure-reason" rows={3} value={customReason} required aria-invalid={!!fieldError}
                    aria-describedby={fieldError ? 'driver-failure-error' : undefined}
                    onChange={event => { setCustomReason(event.target.value); setFieldError('') }} />
                </>}
                {fieldError && <p id="driver-failure-error" role="alert">{fieldError}</p>}
              </> : !pickup && !receiptRequired && <>
                <label htmlFor="driver-delivery-notes">Ghi chú giao hàng (không bắt buộc)</label>
                <textarea ref={notesInput} id="driver-delivery-notes" rows={3} value={notes} aria-invalid={!!fieldError}
                  aria-describedby={fieldError ? 'driver-delivery-notes-error' : 'driver-delivery-notes-help'}
                  onChange={event => { setNotes(event.target.value); setFieldError('') }} />
                <p id="driver-delivery-notes-help">Tối đa 255 ký tự.</p>
                {fieldError && <p id="driver-delivery-notes-error" role="alert">{fieldError}</p>}
              </>}
              <button ref={reviewButton} type="submit" className="btn btn-primary driver-detail-cta" disabled={!failure && !proofReady}>{receiptRequired && !failure ? 'Đã nhận bàn giao' : pickup ? 'Đã lấy hàng' : failure ? 'Xem lại báo cáo' : 'Giao thành công'}</button>
              {!failure && !proofReady && !proofBusy && (
                <p className="driver-action-hint">Chụp đủ ảnh minh chứng phía trên để mở khóa xác nhận.</p>
              )}
              {failure && <button type="button" className="btn btn-outline" onClick={() => {
                setFailure(false); setFailureChoice(''); setCustomReason(''); setFieldError('')
              }}>Hủy báo cáo</button>}
            </form>
            {!pickup && !failure && <button type="button" className="btn btn-outline driver-failure-toggle"
              onClick={() => { setFailure(true); setFieldError('') }}>Báo giao thất bại</button>}
          </div>}

          {(phase === 'review' || phase === 'submitting') && <section ref={reviewPanel} className="driver-shipment-review"
            tabIndex={-1} aria-labelledby="driver-confirm-title">
            <h2 id="driver-confirm-title">{label}</h2>
            <p>Đơn: <strong>{shipment.trackingNumber}</strong></p>
            {!failure && <p>{pickup || receiptRequired ? 'Chỉ xác nhận khi bạn đã nhận kiện hàng và chụp đủ ảnh minh chứng.' : 'Chỉ xác nhận sau khi hàng đã được giao cho người nhận.'}</p>}
            {pickup && <p>App sẽ chia sẻ vị trí của bạn trong lúc giao hàng.</p>}
            {failure ? <p>Lý do: {failureReason}</p> : notes && <p>Ghi chú: {notes}</p>}
            <div className="driver-shipment-actions">
              <button type="button" className="btn btn-primary" disabled={phase === 'submitting'} onClick={() => void submit()}>{label}</button>
              <button type="button" className="btn btn-outline" disabled={phase === 'submitting'} onClick={() => setPhase('ready')}>Hủy xác nhận</button>
            </div>
          </section>}
        </div>}

        <div className="driver-detail-secondary">
          <ShipmentPriceDetails key={shipment.id} shipmentId={shipment.id} compact />
          <ShipmentLifecycleDetails shipment={shipment} hidePrice collapsibleHistory historyDefaultOpen={terminal} />
        </div>
      </div>}
    </section>
  </div>
}
