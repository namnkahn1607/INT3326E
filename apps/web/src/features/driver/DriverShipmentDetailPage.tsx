import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useOutletContext, useParams } from 'react-router'
import { ApiError } from '../../api/client'
import { deliverShipment, failShipment, getShipmentById, normalizeDeliveryNotes, normalizeFailureReason, pickupShipment } from '../../api/endpoints/shipments'
import { ShipmentLifecycleDetails } from '../../components/shipment/ShipmentLifecycleDetails'
import { StatusBadge } from '../../components/ui/StatusBadge'
import type { ShipmentDetail, ShipmentResponse } from '../../types/shipment-api'
import { useAuth } from '../auth/useAuth'
import { DriverDeliveryDirections } from './DriverDeliveryDirections'
import type { DriverGpsOutlet } from './DriverGpsSession'
import { driverShipmentError } from './driver-shipment-error'
import { DriverEvidencePanel } from '../driver-trust/DriverEvidencePanel'
import { useShipmentEvidence } from '../driver-trust/useDriverTrust'
import { confirmHandoverReceipt } from '../../api/endpoints/driver-trust'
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
  const fromHistory = useLocation().state?.fromHistory === true
  const { observeShipment, getDirectionsOrigin } = useOutletContext<DriverGpsOutlet | null>() ?? {}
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
  const actionable = pickup || shipment?.status === 'PICKED_UP'
  const label = receiptRequired && !failure ? 'Xác nhận nhận bàn giao' : pickup ? 'Xác nhận đã lấy hàng' : failure ? 'Xác nhận giao thất bại' : 'Xác nhận giao thành công'
  return <div className="driver-dashboard driver-detail-layout">
    <Link className="driver-back" to={fromHistory ? '/driver/history' : '/driver'}>
      {fromHistory ? '← Về lịch sử đơn hàng' : '← Về đơn được phân công'}
    </Link>
    <section className="driver-panel driver-shipment-detail" aria-busy={busy} aria-labelledby="driver-detail-title">
      <h1 id="driver-detail-title">Chi tiết đơn tài xế</h1>
      {phase === 'loading' && <p role="status">Đang tải chi tiết đơn…</p>}
      {shipment && <>
        <div className="driver-detail-identity">
          <h2 translate="no">{shipment.trackingNumber}</h2><StatusBadge status={shipment.status} />
        </div>
        <dl className="driver-stops">
          <div><dt>Địa chỉ lấy hàng</dt><dd>{shipment.pickupAddress}</dd></div>
          <div><dt>Địa chỉ giao hàng</dt><dd>{shipment.dropoffAddress}</dd></div>
        </dl>
        {shipment.status === 'ASSIGNED' && (
          <a className="btn btn-outline" target="_blank" rel="noreferrer"
            href={`https://www.google.com/maps/dir/?${new URLSearchParams({
              api: '1',
              destination: `${shipment.pickupLocation.lat},${shipment.pickupLocation.lng}`,
              dir_action: 'navigate',
            })}`}>
            Chỉ đường đến điểm lấy
          </a>
        )}
        {shipment.status === 'PICKED_UP' && getDirectionsOrigin &&
          <DriverDeliveryDirections destination={shipment.dropoffLocation} getOrigin={() => getDirectionsOrigin(shipment.id)} />}
        <dl className="driver-detail-fields">
          <div><dt>Người nhận</dt><dd>{shipment.recipientName}</dd></div>
          <div>
            <dt>Điện thoại</dt>
            <dd className="driver-recipient-phone">
              <span>{shipment.recipientPhone}</span>
              {shipment.status === 'PICKED_UP' && (
                <a className="btn btn-outline" href={`tel:${shipment.recipientPhone}`}>Gọi người nhận</a>
              )}
            </dd>
          </div>
          {shipment.notes && <div><dt>Ghi chú đơn hàng</dt><dd>{shipment.notes}</dd></div>}
          {shipment.packageDescription && <div><dt>Kiện hàng</dt><dd>{shipment.packageDescription}</dd></div>}
        </dl>
      </>}
      {notice && <p role="status">{notice}</p>}
      {error && <p className="driver-send-error" role="alert">{error}</p>}
      {phase === 'submitting' && <p role="status">Đang gửi xác nhận…</p>}
      {phase === 'reconciling' && <p role="status">Đang tải lại thông tin đơn…</p>}
      <button ref={refreshButton} type="button" className="btn btn-outline" disabled={busy || phase === 'review'}
        onClick={() => void readLatest()}>Đọc lại thông tin đơn</button>
      {shipment && actionable && !failure && <DriverEvidencePanel key={shipment.id + ':' + shipment.status} shipmentId={shipment.id}
        proof={proof} disabled={phase !== 'ready'} onBusy={setProofBusy} />}
      {actionable && phase === 'ready' && <form className="driver-shipment-form" noValidate onSubmit={event => {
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
        <button ref={reviewButton} type="submit" className="btn btn-primary" disabled={!failure && !proofReady}>{receiptRequired && !failure ? 'Đã nhận bàn giao' : pickup ? 'Đã lấy hàng' : failure ? 'Xem lại báo cáo' : 'Giao thành công'}</button>
        {failure && <button type="button" className="btn btn-outline" onClick={() => {
          setFailure(false); setFailureChoice(''); setCustomReason(''); setFieldError('')
        }}>Hủy báo cáo</button>}
      </form>}
      {!pickup && actionable && phase === 'ready' && !failure && <button type="button" className="btn btn-outline driver-failure-toggle"
        onClick={() => { setFailure(true); setFieldError('') }}>Báo giao thất bại</button>}
      {(phase === 'review' || phase === 'submitting') && <section ref={reviewPanel} className="driver-shipment-review"
        tabIndex={-1} aria-labelledby="driver-confirm-title">
        <h2 id="driver-confirm-title">{label}</h2>
        <p>Đơn: <strong>{shipment?.trackingNumber}</strong></p>
        {!failure && <p>{pickup || receiptRequired ? 'Chỉ xác nhận khi bạn đã nhận kiện hàng và chụp đủ ảnh minh chứng.' : 'Chỉ xác nhận sau khi hàng đã được giao cho người nhận.'}</p>}
        {pickup && <p>App sẽ chia sẻ vị trí của bạn trong lúc giao hàng.</p>}
        {failure ? <p>Lý do: {failureReason}</p> : notes && <p>Ghi chú: {notes}</p>}
        <div className="driver-shipment-actions">
          <button type="button" className="btn btn-primary" disabled={phase === 'submitting'} onClick={() => void submit()}>{label}</button>
          <button type="button" className="btn btn-outline" disabled={phase === 'submitting'} onClick={() => setPhase('ready')}>Hủy xác nhận</button>
        </div>
      </section>}
      {shipment && <ShipmentLifecycleDetails shipment={shipment} />}
    </section>
  </div>
}
