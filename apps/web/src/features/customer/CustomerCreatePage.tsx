import { useEffect, useRef, useState, type ChangeEvent, type FocusEvent, type FormEvent } from 'react'
import { Link } from 'react-router'
import { createShipment } from '../../api/endpoints/shipments'
import { ShipmentQuoteReceipt } from './ShipmentQuoteReceipt'
import { useAutomaticShipmentQuote } from './useAutomaticShipmentQuote'
import { ApiError } from '../../api/client'
import type { ShipmentResponse } from '../../types/shipment-api'
import { useAuth } from '../auth/useAuth'
import { ShipmentAddressModal, type ShipmentAddressValue } from './ShipmentAddressModal'
import { CustomerHomeIcon } from './CustomerHomeIcon'
import { getCustomerDefaultAddress } from '../../api/endpoints/customer-account'
import type { AdministrativeSelection } from './administrative-areas'
import { canRetryIntent, classifyCreateFailure, emptyShipmentDraft, shipmentErrorMessage, validateShipmentDraft,
  type CreateIntent, type CreateRequestIssue, type FieldErrors, type ShipmentDraft } from './shipment-form'
import { PartyQuickFill } from './PartyQuickFill'
import type { QuickPartyInfo } from './quick-party-info'
import './customer-api.css'
import './shipment-create.css'

const labels: Record<keyof ShipmentDraft, string> = {
  pickupAddress: 'Tên đường / tòa nhà lấy hàng', pickupLat: 'Vị trí lấy hàng', pickupLng: 'Vị trí lấy hàng',
  dropoffAddress: 'Tên đường / tòa nhà giao hàng', dropoffLat: 'Vị trí giao hàng', dropoffLng: 'Vị trí giao hàng',
  pickupArea: 'Khu vực lấy hàng', pickupDetails: 'Số nhà / chỉ dẫn lấy hàng cho tài xế',
  dropoffArea: 'Khu vực giao hàng', dropoffDetails: 'Số nhà / chỉ dẫn giao hàng cho tài xế',
  recipientName: 'Họ tên người nhận', recipientPhone: 'Số điện thoại người nhận',
  senderName: 'Họ tên người gửi / Cửa hàng', senderPhone: 'Số điện thoại người gửi / Cửa hàng',
  packageDescription: 'Mô tả bưu kiện', packageWeightKg: 'Khối lượng (kg)', notes: 'Ghi chú',
  expectedDeliveryAt: 'Hạn giao dự kiến',
  packageLengthCm: 'Chiều dài (cm)', packageWidthCm: 'Chiều rộng (cm)', packageHeightCm: 'Chiều cao (cm)',
}

const hints: Partial<Record<keyof ShipmentDraft, string>> = {
  packageWeightKg: 'Nhập cân nặng thực của kiện hàng, đơn vị kg.',
  packageDescription: 'Tối đa 500 ký tự.', notes: 'Tối đa 500 ký tự.',
}

function startIntent(payload: CreateIntent['payload']): CreateIntent {
  return { key: crypto.randomUUID(), payload, startedAt: Date.now() }
}
const quoteStillValid = (expiresAt: string, now = Date.now()) => Date.parse(expiresAt) > now

const fieldId = (name: keyof ShipmentDraft) => 'shipment-' + (/^(pickup|dropoff)/.test(name) ? name.startsWith('pickup') ? 'pickupLocation' : 'dropoffLocation' : name)

export function CustomerCreatePage() {
  const { user } = useAuth()
  return <ShipmentCreateForm key={user?.id ?? 'signed-out'} senderName={user?.displayName ?? ''} userId={user?.id} />
}

function ShipmentCreateForm({ senderName, userId }: { senderName: string; userId?: string }) {
  const [defaultAddressError, setDefaultAddressError] = useState(false)
  const [addressRevision, setAddressRevision] = useState(0)
  const pickupTouched = useRef(false)
  const initialDraft = () => ({ ...emptyShipmentDraft, senderName, packageWeightKg: '1',
    packageLengthCm: '1', packageWidthCm: '1', packageHeightCm: '1' })
  const [draft, setDraft] = useState<ShipmentDraft>(initialDraft)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [locked, setLocked] = useState(false)
  const [editing, setEditing] = useState<'pickup' | 'dropoff' | null>(null)
  const [divisions, setDivisions] = useState<Record<'pickup' | 'dropoff', AdministrativeSelection | null>>({ pickup: null, dropoff: null })
  const [intent, setIntent] = useState<CreateIntent | null>(null)
  const [created, setCreated] = useState<ShipmentResponse | null>(null)
  const quoteInput = validateShipmentDraft(draft, 0, true)
  const automaticQuote = useAutomaticShipmentQuote(Object.keys(quoteInput.errors).length ? undefined : JSON.stringify(quoteInput.payload),
    userId, locked || !!created || !!editing)
  const currentQuote = automaticQuote.quote
  const missingQuoteFields = [
    [!!(quoteInput.errors.senderName || quoteInput.errors.senderPhone), 'tên và SĐT bên gửi'],
    [!!(quoteInput.errors.pickupAddress || quoteInput.errors.pickupLat || quoteInput.errors.pickupLng), 'địa chỉ lấy hàng'],
    [!!(quoteInput.errors.recipientName || quoteInput.errors.recipientPhone), 'tên và SĐT bên nhận'],
    [!!(quoteInput.errors.dropoffAddress || quoteInput.errors.dropoffLat || quoteInput.errors.dropoffLng), 'địa chỉ giao hàng'],
    [!!(quoteInput.errors.packageWeightKg || quoteInput.errors.packageLengthCm || quoteInput.errors.packageWidthCm || quoteInput.errors.packageHeightCm), 'số đo kiện hàng'],
    [!!(quoteInput.errors.notes || quoteInput.errors.packageDescription), 'mô tả hoặc ghi chú'],
    [!!quoteInput.errors.expectedDeliveryAt, 'hạn giao dự kiến'],
  ].filter(([missing]) => missing).map(([, label]) => label as string)
  const [focusRequest, setFocusRequest] = useState<{ name: keyof ShipmentDraft } | null>(null)
  const [requestIssue, setRequestIssue] = useState<CreateRequestIssue | null>(null)
  const reviewed = useRef(new Set<keyof ShipmentDraft>())
  const sending = useRef(false)
  const currentRequest = useRef<AbortController | null>(null)
  const alive = useRef(true)
  const summary = useRef<HTMLDivElement>(null)
  const success = useRef<HTMLHeadingElement>(null)
  const defaults = initialDraft()
  const hasDraft = !created && (Object.keys(draft) as (keyof ShipmentDraft)[]).some(name => draft[name].trim() !== defaults[name].trim())

  useEffect(() => {
    if (!userId) return
    const controller = new AbortController()
    getCustomerDefaultAddress(controller.signal).then(value => {
      if (controller.signal.aborted) return
      setDefaultAddressError(false)
      if (!value?.point || pickupTouched.current) return
      setDraft(previous => previous.pickupAddress || previous.pickupLat || previous.pickupLng ? previous : ({ ...previous,
        pickupAddress: value.street, pickupArea: value.area, pickupDetails: value.details,
        pickupLat: String(value.point!.lat), pickupLng: String(value.point!.lng) }))
      setDivisions(previous => ({ ...previous, pickup: value.divisions }))
    }).catch(() => { if (!controller.signal.aborted) setDefaultAddressError(true) })
    return () => controller.abort()
  }, [userId, addressRevision])

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false; currentRequest.current?.abort() }
  }, [])
  useEffect(() => { if (error) summary.current?.focus() }, [error])
  useEffect(() => { if (focusRequest) document.getElementById(fieldId(focusRequest.name))?.focus() }, [focusRequest])
  useEffect(() => { if (created) success.current?.focus() }, [created])
  useEffect(() => {
    if (!hasDraft) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [hasDraft])

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending.current || created || editing) return
    let nextIntent = intent
    if (locked && intent) {
      if (!canRetryIntent(intent.startedAt)) {
        setError('Yêu cầu đã quá 24 giờ hoặc đồng hồ đã thay đổi. Đối chiếu danh sách đơn với nhóm hỗ trợ trước khi tạo lại.')
        return
      }
    } else {
      const result = validateShipmentDraft(draft, undefined, true)
      for (const name of Object.keys(draft) as (keyof ShipmentDraft)[]) reviewed.current.add(name)
      setErrors(result.errors)
      const first = (Object.keys(result.errors) as (keyof ShipmentDraft)[])[0]
      if (first) { setError(null); setFocusRequest({ name: first }); return }
      if (intent && JSON.stringify(intent.payload) === JSON.stringify(result.payload) && !canRetryIntent(intent.startedAt)) {
        setError('Yêu cầu đã quá 24 giờ hoặc đồng hồ đã thay đổi. Đối chiếu danh sách đơn với nhóm hỗ trợ trước khi tạo lại.')
        return
      }
      if (!intent || JSON.stringify(intent.payload) !== JSON.stringify(result.payload)) {
        nextIntent = startIntent(result.payload)
      }
    }
    if (!nextIntent) return
    if (!locked && (!currentQuote || !quoteStillValid(currentQuote.expiresAt))) {
      if (!automaticQuote.loading) automaticQuote.refresh()
      return
    }
    if (!locked && currentQuote) nextIntent = { ...nextIntent, quoteId: currentQuote.id }
    if (!nextIntent.quoteId) return
    sending.current = true
    setBusy(true); setLocked(true); setError(null); setIntent(nextIntent); setRequestIssue(null)
    const controller = new AbortController()
    currentRequest.current = controller
    try {
      const shipment = await createShipment({ quoteId: nextIntent.quoteId }, nextIntent.key, controller.signal)
      if (alive.current) { setCreated(shipment); setErrors({}) }
    } catch (cause) {
      if (!alive.current) return
      setError(cause instanceof ApiError && cause.status === 404
        ? 'Dịch vụ tạo đơn đang tạm gián đoạn. Vui lòng thử lại sau.'
        : shipmentErrorMessage(cause))
      setRequestIssue(classifyCreateFailure(cause))
      if (cause instanceof ApiError && cause.code === 'QUOTE_EXPIRED') { setLocked(false); automaticQuote.refresh() }
      if (cause instanceof ApiError && cause.status === 404) setLocked(false)
      if (cause instanceof ApiError && cause.status === 400) {
        automaticQuote.refresh()
        setLocked(false)
        const fields: Record<string, keyof ShipmentDraft> = {
          pickupAddress: 'pickupAddress', 'pickupLocation.lat': 'pickupLat', 'pickupLocation.lng': 'pickupLng',
          dropoffAddress: 'dropoffAddress', 'dropoffLocation.lat': 'dropoffLat', 'dropoffLocation.lng': 'dropoffLng',
          recipientName: 'recipientName', recipientPhone: 'recipientPhone', notes: 'notes',
          packageDescription: 'packageDescription', packageWeightKg: 'packageWeightKg', expectedDeliveryAt: 'expectedDeliveryAt',
        }
        const validation: FieldErrors = {}
        for (const issue of cause.errors) {
          const field = fields[issue.field]
          if (field) validation[field] = 'Máy chủ từ chối giá trị này. Kiểm tra và nhập lại.'
        }
        setErrors(validation)
        const first = (Object.keys(validation) as (keyof ShipmentDraft)[])[0]
        if (first) setFocusRequest({ name: first })
      }
    } finally {
      sending.current = false
      if (alive.current) setBusy(false)
    }
  }

  function reviewField(name: keyof ShipmentDraft, value: string) {
    const message = validateShipmentDraft({ ...draft, [name]: value }, undefined, true).errors[name]
    setErrors(previous => {
      const next = { ...previous }
      if (message) next[name] = message
      else delete next[name]
      return next
    })
  }

  function field(name: keyof ShipmentDraft, required = false, placeholder?: string, label = labels[name]) {
    const numeric = /Lat$|Lng$|Cm$/.test(name) || name === 'packageWeightKg'
    const id = 'shipment-' + name
    const multiline = name === 'notes' || name === 'packageDescription'
    const controlProps = {
      id, name, value: draft[name], required, disabled: locked || busy, placeholder,
      autoComplete: name === 'recipientName' ? 'section-recipient name' : name === 'recipientPhone' ? 'section-recipient tel' : name === 'senderName' ? 'section-sender name' : name === 'senderPhone' ? 'section-sender tel' : 'off',
      'aria-invalid': !!errors[name],
      'aria-describedby': [name.endsWith('Cm') ? 'shipment-dimension-unit' : '', hints[name] ? id + '-hint' : '', errors[name] ? id + '-error' : ''].filter(Boolean).join(' ') || undefined,
      onBlur: (event: FocusEvent<HTMLInputElement | HTMLTextAreaElement>) => { reviewed.current.add(name); reviewField(name, event.currentTarget.value) },
      onChange: (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
        const value = event.target.value
        setDraft(previous => ({ ...previous, [name]: value }))
        if (reviewed.current.has(name)) reviewField(name, value)
      },
    }
    return <div className={'form-group' + (name.endsWith('Address') ? ' full-width' : '')} key={name}>
      <label htmlFor={id}>{label}{required ? <span className="shipment-required"> *</span> : ' (không bắt buộc)'}</label>
      {multiline ? <textarea {...controlProps} rows={2} maxLength={500} /> : <input {...controlProps}
        type={name === 'expectedDeliveryAt' ? 'datetime-local' : name.endsWith('Phone') ? 'tel' : numeric ? 'number' : 'text'}
        step={numeric ? 'any' : undefined} inputMode={numeric ? 'decimal' : undefined} />}
      {hints[name] && <span id={id + '-hint'} className="customer-field-hint">{hints[name]}</span>}
      {errors[name] && <span id={id + '-error'} className="customer-field-error" role="alert">{errors[name]}</span>}
    </div>
  }

  function addressValue(kind: 'pickup' | 'dropoff'): ShipmentAddressValue {
    return { street: draft[`${kind}Address`], area: draft[`${kind}Area`], details: draft[`${kind}Details`], divisions: divisions[kind],
      point: draft[`${kind}Lat`] && draft[`${kind}Lng`] ? { lat: Number(draft[`${kind}Lat`]), lng: Number(draft[`${kind}Lng`]) } : null }
  }

  function addressField(kind: 'pickup' | 'dropoff') {
    const value = addressValue(kind)
    const id = 'shipment-' + kind + 'Location'
    const message = (Object.keys(errors) as (keyof ShipmentDraft)[]).filter(name => name.startsWith(kind)).map(name => errors[name])[0]
    const text = [value.details, value.street, value.area].filter(Boolean).join(', ')
    return <div className="form-group shipment-address-field">
      <label id={id + '-label'} htmlFor={id}>{kind === 'pickup' ? 'Địa chỉ gửi / cửa hàng' : 'Địa chỉ người nhận'}<span className="shipment-required"> *</span></label>
      <button type="button" id={id} className={'shipment-address-trigger' + (text ? ' has-address' : '')}
        disabled={locked || busy} aria-haspopup="dialog" aria-invalid={!!message} title={text || undefined}
        aria-labelledby={id + '-label ' + id + '-value'} aria-describedby={message ? id + '-error' : id + '-hint'} onClick={() => { if (kind === 'pickup') pickupTouched.current = true; setEditing(kind) }}>
        <CustomerHomeIcon name="pin" /><span id={id + '-value'}>{text || 'Nhập địa chỉ ' + (kind === 'pickup' ? 'gửi hàng' : 'người nhận')}</span><CustomerHomeIcon name="chevron" />
      </button>
      <span className="customer-field-hint" id={id + '-hint'}>{value.point ? 'Đã lưu địa chỉ và điểm trên bản đồ. Bấm để chỉnh sửa.' : 'Chọn quận/huyện, phường/xã tại Hà Nội và xác nhận vị trí.'}</span>
      {message && <span id={id + '-error'} className="customer-field-error" role="alert">{message}</span>}
    </div>
  }

  function applyQuickInfo(kind: 'pickup' | 'dropoff', info: QuickPartyInfo) {
    if (locked || busy) return
    if (kind === 'pickup') pickupTouched.current = true
    const party = kind === 'pickup' ? 'sender' : 'recipient'
    const addressChanged = draft[`${kind}Address`].trim() !== info.address
    setDraft(previous => ({ ...previous, [`${party}Name`]: info.name, [`${party}Phone`]: info.phone,
      [`${kind}Address`]: info.address, ...(info.details ? { [`${kind}Details`]: info.details } : {}),
      // Địa chỉ khác phải chọn lại vị trí; không gắn tọa độ cũ vào địa chỉ mới.
      ...(addressChanged ? { [`${kind}Lat`]: '', [`${kind}Lng`]: '', [`${kind}Area`]: '' } : {}) }))
    if (addressChanged) setDivisions(previous => ({ ...previous, [kind]: null }))
    setErrors(previous => Object.fromEntries(Object.entries(previous).filter(([field]) => !field.startsWith(kind) && !field.startsWith(party))))
    setEditing(kind)
  }

  function saveAddress(value: ShipmentAddressValue) {
    if (!editing || !value.point) return
    const kind = editing
    const updated = { ...draft, [`${kind}Address`]: value.street, [`${kind}Area`]: value.area, [`${kind}Details`]: value.details,
      [`${kind}Lat`]: String(value.point.lat), [`${kind}Lng`]: String(value.point.lng) }
    setDraft(updated)
    setDivisions(previous => ({ ...previous, [kind]: value.divisions }))
    const validation = validateShipmentDraft(updated).errors
    setErrors(previous => {
      const next = { ...previous }
      for (const name of Object.keys(updated) as (keyof ShipmentDraft)[]) {
        if (!name.startsWith(kind)) continue
        delete next[name]
        if (validation[name]) next[name] = validation[name]
      }
      return next
    })
    setEditing(null)
  }

  return <div className="page-container customer-api-page shipment-create-page">
    {defaultAddressError && <p role="status">Chưa tải được địa chỉ mặc định. Bạn có thể nhập địa chỉ lấy hàng hoặc <button type="button" className="btn btn-outline" onClick={() => setAddressRevision(value => value + 1)}>Thử tải lại</button>.</p>}
    <div className="page-header">
      <div className="shipment-page-heading"><h1 className="page-title shipment-page-title">Tạo đơn giao hàng</h1>
        <p>Các mục <span className="shipment-required">*</span> là bắt buộc</p></div>
      <Link to="/customer/shipments" className="btn btn-secondary">Danh sách đơn</Link>
    </div>
    {created ? <section className="customer-result">
      <span className="customer-section-kicker">Yêu cầu đã được xác nhận</span>
      <h2 ref={success} tabIndex={-1}>Đã tạo đơn thành công</h2>
      <p>Mã vận đơn</p><strong className="customer-tracking-number">{created.trackingNumber}</strong>
      <p>Xem chi tiết để lấy trạng thái mới nhất từ hệ thống.</p>
      <div className="form-actions">
        <Link className="btn btn-primary" to={'/customer/shipments/' + created.id}>Xem đơn vừa tạo</Link>
        <button type="button" className="btn btn-outline" onClick={() => {
          setCreated(null); automaticQuote.refresh(); setIntent(null); setLocked(false); setDraft(initialDraft()); setError(null); setErrors({}); reviewed.current.clear(); setFocusRequest(null); setRequestIssue(null); setDivisions({ pickup: null, dropoff: null }); pickupTouched.current = false; setAddressRevision(value => value + 1)
        }}>Tạo đơn khác</button>
      </div>
    </section> : <form onSubmit={submit} className="shipment-create-card shipment-create-workspace" noValidate aria-busy={busy}>
      <div className="shipment-form-main">
      {error && <div className="customer-error" role="alert" tabIndex={-1} ref={summary}>
        <h2>{error}</h2>
        {error && requestIssue === 'uncertain' && <p>Chưa xác định được kết quả. Nếu thử lại, hệ thống giữ nguyên mã yêu cầu và thông tin đã gửi; không tạo đơn khác trước khi đối chiếu.</p>}
        {error && requestIssue === 'rejected' && <p>Yêu cầu bị từ chối. Kiểm tra thông tin hoặc liên hệ quản trị viên theo thông báo trên.</p>}
        {error && requestIssue === 'unavailable' && <p>Đơn chưa được tạo. Thông tin đã nhập vẫn được giữ lại. Dịch vụ tạo đơn đang tạm gián đoạn; vui lòng thử lại sau.</p>}
        {requestIssue === 'auth' && <Link to="/login">Kiểm tra phiên đăng nhập</Link>}
      </div>}
      <div className="shipment-party-card shipment-parties">
      <fieldset className="form-card form-section shipment-party-section shipment-contact-card" data-party="pickup"><legend>Bên gửi</legend><PartyQuickFill kind="pickup" compact disabled={locked || busy} onApply={info => applyQuickInfo('pickup', info)} /><div className="shipment-party-grid">
        <div className="shipment-recipient-fields">{field('senderName', true, 'Tên người gửi / Cửa hàng', 'Họ tên / Cửa hàng')}{field('senderPhone', true, '09xx xxx xxx', 'Số điện thoại')}</div>
        {addressField('pickup')}
      </div></fieldset>
      <fieldset className="form-card form-section shipment-party-section shipment-contact-card" data-party="dropoff"><legend>Bên nhận</legend><PartyQuickFill kind="dropoff" compact disabled={locked || busy} onApply={info => applyQuickInfo('dropoff', info)} /><div className="shipment-party-grid">
        <div className="shipment-recipient-fields">{field('recipientName', true, 'Tên người nhận')}{field('recipientPhone', true, '09xx xxx xxx', 'Số điện thoại')}</div>
        {addressField('dropoff')}
      </div></fieldset>
      </div>
      <div className="form-card shipment-extra-card">
      <fieldset className="form-section"><legend>Thông tin kiện hàng</legend><div className="form-grid">
        <div className="shipment-package-row">
        <div className="shipment-measurements">
          <div className="shipment-dimension-fields" role="group" aria-label="Kích thước kiện hàng, đơn vị cm">
            {field('packageLengthCm', true, undefined, 'Dài')}<span className="shipment-dimension-times" aria-hidden="true">×</span>
            {field('packageWidthCm', true, undefined, 'Rộng')}<span className="shipment-dimension-times" aria-hidden="true">×</span>
            {field('packageHeightCm', true, undefined, 'Cao')}
            <span className="shipment-dimension-unit" id="shipment-dimension-unit">cm</span>
          </div>
          {field('packageWeightKg', true)}
        </div>
        {field('expectedDeliveryAt')}
        </div>
        {field('packageDescription', false, 'VD: Quần áo, sách, mỹ phẩm…')}{field('notes', false, 'VD: Gọi trước khi đến, giao tại lễ tân…', 'Ghi chú tài xế')}
      </div><p className="customer-helper">Chọn hạn giao theo giờ trên thiết bị. Thời gian giao thực tế có thể thay đổi theo hành trình.</p></fieldset>
      </div>
      </div>
      <aside className="shipment-submit-panel" aria-label="Thao tác tạo đơn">
      <div className="shipment-submit-footer">
      <ShipmentQuoteReceipt quote={currentQuote} draft={draft} missingFields={missingQuoteFields} loading={automaticQuote.loading} error={automaticQuote.error} onRetry={automaticQuote.refresh} />
      {locked && <p className="customer-pending-note" role="status">Thông tin đã khóa cho lần gửi này. Giữ trang để thử lại cùng yêu cầu; không tạo đơn khác trước khi đối chiếu nếu kết quả chưa xác định.</p>}
      <div className="form-actions">
        <button type="submit" disabled={busy || (!locked && (!currentQuote || automaticQuote.loading || !!editing))} aria-busy={busy} aria-describedby={busy ? 'shipment-sending' : undefined} className="btn btn-primary ui-submit">
          {busy && <span className="ui-button-spinner" aria-hidden="true" />}{busy ? 'Đang gửi đơn…' : locked ? 'Thử lại cùng yêu cầu' : 'Xác nhận và gửi đơn'}</button>
        {!locked && <Link to="/customer/shipments" className="btn btn-outline">Để sau</Link>}
      </div>
      {busy && <p className="ui-disabled-reason" id="shipment-sending" role="status">Đang gửi thông tin đến máy chủ. Vui lòng chờ kết quả trước khi gửi lại.</p>}
      <p className="customer-helper" id="shipment-sender-notice">Thông tin bên gửi chỉ lưu tạm; rời trang sẽ mất bản nháp.</p>
      </div>
      </aside>
    </form>}
    {editing && <ShipmentAddressModal kind={editing} value={addressValue(editing)} onSave={saveAddress} onClose={() => setEditing(null)} />}
  </div>
}
