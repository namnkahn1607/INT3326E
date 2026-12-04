import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router'
import { getAvatarReview, getAvatarSubmissions, getDriverReportDetail, getDriverReports, reviewDriverAvatar, updateDriverReport,
  type AvatarReview, type AvatarReviewStatus, type AvatarSubmission, type DriverReport, type DriverReportState, type ReportDetail, type TrustPage } from '../../api/endpoints/driver-trust'
import { formatDateTime } from '../../utils'
import { useAuth } from '../auth/useAuth'
import { EvidenceReference } from './ShipmentEvidenceGallery'
import { reportStateLabels } from './labels'
import { TrustDialog } from './TrustDialog'
import { TrustImage } from './TrustImage'
import { driverTrustError, useDriverTrustConfig } from './useDriverTrust'
import './driver-trust.css'

function useQueue<T>(load: (cursor: string | undefined, signal: AbortSignal) => Promise<TrustPage<T>>) {
  const [cursor, setCursor] = useState<string>(), [revision, setRevision] = useState(0)
  const [state, setState] = useState<{ key: string; data: TrustPage<T> | null; error: string }>({ key: '', data: null, error: '' })
  const key = `${cursor ?? ''}:${revision}`
  useEffect(() => {
    const controller = new AbortController()
    void load(cursor, controller.signal).then(data => { if (!controller.signal.aborted) setState({ key, data, error: '' }) })
      .catch(cause => { if (!controller.signal.aborted) setState({ key, data: null, error: driverTrustError(cause) }) })
    return () => controller.abort()
  }, [load, cursor, key])
  const current = state.key === key ? state : { data: null, error: '' }
  return { ...current, loading: !current.data && !current.error,
    refresh: () => { setCursor(undefined); setRevision(v => v + 1) },
    next: () => { if (current.data?.nextCursor) setCursor(current.data.nextCursor) }, first: () => setCursor(undefined), isFirst: !cursor }
}
export function AdminDriverTrustPage() {
  const { user } = useAuth()
  return <AdminTrustWorkspace key={user?.id ?? ''} />
}
function AdminTrustWorkspace() {
  const config = useDriverTrustConfig(), [tab, setTab] = useState<'photos' | 'reports'>('photos')
  return <div className="admin-page admin-api-page">
    <header className="page-header"><div><h1 className="page-title">Duyệt ảnh và báo cáo</h1><p className="page-subtitle">Xem ảnh tài xế, đối chiếu minh chứng và xử lý phản ánh.</p></div></header>
    {config.error ? <section className="trust-panel"><p role="alert">{config.error}</p><button className="btn btn-outline" onClick={config.retry}>Thử lại</button></section>
      : config.enabled === null ? <p role="status">Đang kiểm tra tính năng…</p> : !config.enabled ? <p>Quy trình duyệt ảnh chưa được bật trên hệ thống.</p> : <>
        <div className="trust-tabs" role="group" aria-label="Nội dung xử lý"><button type="button" className="btn btn-outline" aria-pressed={tab === 'photos'} onClick={() => setTab('photos')}>Ảnh chờ duyệt</button>
          <button type="button" className="btn btn-outline" aria-pressed={tab === 'reports'} onClick={() => setTab('reports')}>Báo cáo tài xế</button></div>
        {tab === 'photos' ? <AvatarQueue /> : <ReportQueue />}
      </>}
  </div>
}
function QueuePager({ queue }: { queue: { next: () => void; first: () => void; isFirst: boolean; loading: boolean; data: { nextCursor: string | null } | null } }) {
  return <div className="trust-actions"><button type="button" className="btn btn-outline" disabled={queue.loading || queue.isFirst} onClick={queue.first}>Về trang đầu</button>
    <button type="button" className="btn btn-outline" disabled={queue.loading || !queue.data?.nextCursor} onClick={queue.next}>Trang tiếp</button></div>
}
const avatarLabels: Record<AvatarReviewStatus, string> = { PENDING: 'Chờ duyệt', APPROVED: 'Đã duyệt', REJECTED: 'Đã từ chối', SUPERSEDED: 'Đã được thay thế' }
function AvatarQueue() {
  const [status, setStatus] = useState<AvatarReviewStatus>('PENDING')
  return <section className="trust-panel"><label htmlFor="avatar-review-filter">Trạng thái ảnh</label>
    <select id="avatar-review-filter" value={status} onChange={event => setStatus(event.target.value as AvatarReviewStatus)}>{Object.entries(avatarLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
    <AvatarQueueRows key={status} status={status} /></section>
}
function AvatarQueueRows({ status }: { status: AvatarReviewStatus }) {
  const load = useCallback((cursor: string | undefined, signal: AbortSignal) => getAvatarSubmissions(status, cursor, signal), [status])
  const queue = useQueue(load), [selected, setSelected] = useState<AvatarSubmission | null>(null)
  return <>
    <div className="trust-actions"><button type="button" className="btn btn-outline" disabled={queue.loading} onClick={queue.refresh}>Làm mới danh sách ảnh</button></div>
    {queue.loading && <p role="status">Đang tải ảnh cần xử lý…</p>}{queue.error && <p role="alert">{queue.error}</p>}
    {!queue.loading && !queue.error && !queue.data?.data.length && <p>Không có ảnh trong nhóm này.</p>}
    <div className="trust-list">{queue.data?.data.map(row => <article key={row.id} className="trust-list-item">
      <strong>{row.driverName ?? 'Tài xế'}</strong><p>{avatarLabels[row.status]} · {formatDateTime(row.createdAt)}</p>
      <div className="trust-actions"><button type="button" className="btn btn-outline" onClick={() => setSelected(row)}>Xem ảnh{row.status === 'PENDING' ? ' và duyệt' : ''}</button>
        <Link className="btn btn-outline" to={'/admin/drivers/' + row.driverId + '/trust'}>Quản lý tài xế</Link></div>
    </article>)}</div>
    <QueuePager queue={queue} />
    {selected && <AvatarReviewDialog key={selected.id} photo={selected} onClose={() => setSelected(null)} onSaved={() => { setSelected(null); queue.refresh() }} />}
  </>
}
function AvatarReviewDialog({ photo, onClose, onSaved }: { photo: AvatarSubmission; onClose: () => void; onSaved: () => void }) {
  const [previous, setPrevious] = useState<AvatarReview | null>(null), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null), sending = useRef(false)
  useEffect(() => {
    const controller = new AbortController(); request.current = controller
    void getAvatarReview(controller.signal, photo.driverId).then(value => { if (!controller.signal.aborted) setPrevious(value) })
      .catch(cause => { if (!controller.signal.aborted) setError(driverTrustError(cause)) })
    return () => request.current?.abort()
  }, [photo.driverId])
  async function decide(decision: 'APPROVED' | 'REJECTED') {
    if (sending.current) return
    if (decision === 'REJECTED' && Array.from(reason.trim()).length < 5) { setError('Nhập lý do từ chối từ 5 đến 1000 ký tự.'); return }
    const controller = new AbortController(); request.current?.abort(); request.current = controller; sending.current = true; setBusy(true); setError('')
    try { await reviewDriverAvatar(photo.id, decision, reason, controller.signal); if (!controller.signal.aborted) onSaved() }
    catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { sending.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  return <TrustDialog title={'Ảnh của ' + (photo.driverName ?? 'tài xế')} busy={busy} onClose={onClose}>
    <div className="trust-review-grid"><div>{!previous ? <p>Đang tải ảnh hiện tại…</p> : previous.approved ? <TrustImage avatar id={previous.approved.id} label="Ảnh hiện đang được duyệt" /> : <p>Chưa có ảnh đã duyệt.</p>}</div>
      <TrustImage avatar id={photo.id} label={avatarLabels[photo.status]} /></div>
    {photo.status === 'PENDING' ? <><label htmlFor="avatar-review-reason">Lý do từ chối hoặc ghi chú duyệt</label><textarea id="avatar-review-reason" rows={3} maxLength={1000} readOnly={busy} value={reason} onChange={event => setReason(event.target.value)} />
      <div className="trust-actions"><button type="button" className="btn btn-primary" disabled={busy || !previous} onClick={() => void decide('APPROVED')}>{busy ? 'Đang lưu…' : 'Duyệt ảnh này'}</button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void decide('REJECTED')}>Từ chối ảnh</button></div></> : <p>{photo.reason}</p>}
    {error && <p role="alert">{error}</p>}
  </TrustDialog>
}
function ReportQueue() {
  const [state, setState] = useState<DriverReportState>('OPEN')
  return <section className="trust-panel"><label htmlFor="driver-report-filter">Trạng thái báo cáo</label><select id="driver-report-filter" value={state} onChange={event => setState(event.target.value as DriverReportState)}>
    {Object.entries(reportStateLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><ReportQueueRows key={state} state={state} /></section>
}
function ReportQueueRows({ state }: { state: DriverReportState }) {
  const load = useCallback((cursor: string | undefined, signal: AbortSignal) => getDriverReports(state, cursor, signal), [state])
  const queue = useQueue(load), [selected, setSelected] = useState<DriverReport | null>(null)
  return <>
    <div className="trust-actions"><button type="button" className="btn btn-outline" disabled={queue.loading} onClick={queue.refresh}>Làm mới báo cáo</button></div>
    {queue.loading && <p role="status">Đang tải báo cáo…</p>}{queue.error && <p role="alert">{queue.error}</p>}
    {!queue.loading && !queue.error && !queue.data?.data.length && <p>Không có báo cáo trong nhóm này.</p>}
    <div className="trust-list">{queue.data?.data.map(row => <article key={row.id} className="trust-list-item"><strong>{row.driverName} · {row.trackingNumber}</strong>
      <p>{row.description}</p><p className="trust-meta">{row.customerName} · {formatDateTime(row.createdAt)}</p>
      <button type="button" className="btn btn-outline" onClick={() => setSelected(row)}>Xem minh chứng và xác minh</button></article>)}</div>
    <QueuePager queue={queue} />
    {selected && <ReportReviewDialog key={selected.id} report={selected} onClose={() => setSelected(null)} onSaved={() => { setSelected(null); queue.refresh() }} />}
  </>
}
function ReportReviewDialog({ report, onClose, onSaved }: { report: DriverReport; onClose: () => void; onSaved: () => void }) {
  const [detail, setDetail] = useState<ReportDetail | null>(null), [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null), sending = useRef(false)
  useEffect(() => {
    const controller = new AbortController(); request.current = controller
    void getDriverReportDetail(report.id, controller.signal).then(value => { if (!controller.signal.aborted) setDetail(value) }).catch(cause => { if (!controller.signal.aborted) setError(driverTrustError(cause)) })
    return () => request.current?.abort()
  }, [report.id])
  async function update(state: Exclude<DriverReportState, 'OPEN'>) {
    if (sending.current) return
    if (Array.from(reason.trim()).length < 5) { setError('Nhập nội dung xác minh từ 5 đến 1000 ký tự.'); return }
    const controller = new AbortController(); request.current?.abort(); request.current = controller; sending.current = true; setBusy(true); setError('')
    try { await updateDriverReport(report.id, state, reason.trim(), controller.signal); if (!controller.signal.aborted) onSaved() }
    catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { sending.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  return <TrustDialog title={'Xác minh đơn ' + (report.trackingNumber ?? '')} busy={busy} onClose={onClose}>
    {!detail && !error && <p role="status">Đang tải hồ sơ báo cáo…</p>}
    {detail && <><p>{detail.report.description}</p><span className="trust-status">{reportStateLabels[detail.report.state]}</span>
      <EvidenceReference shipmentId={detail.report.shipmentId!} reference={detail.reference} evidence={detail.evidence} />
      <div className="trust-actions"><Link className="btn btn-outline" to={'/admin/shipments/' + detail.report.shipmentId}>Mở đơn hàng</Link>
        <Link className="btn btn-outline" to={'/admin/drivers/' + detail.reference.driverId + '/trust?reportId=' + detail.report.id}>Quản lý khóa tài xế sau xác minh</Link></div>
      {['OPEN', 'IN_REVIEW'].includes(detail.report.state) && <><label htmlFor="driver-report-resolution">Nội dung xác minh</label><textarea id="driver-report-resolution" rows={3} maxLength={1000} value={reason} readOnly={busy} onChange={event => setReason(event.target.value)} />
        <div className="trust-actions"><button type="button" className="btn btn-outline" disabled={busy} onClick={() => void update('IN_REVIEW')}>Đang xác minh</button>
          <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void update('RESOLVED')}>Xác nhận đã xử lý</button>
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void update('DISMISSED')}>Kết thúc, không xác nhận vi phạm</button></div></>}
      {!!detail.history.length && <details><summary>Lịch sử xử lý</summary>{detail.history.map(row => <p key={row.id}>{row.adminName} · {formatDateTime(row.createdAt)} · {row.reason}</p>)}</details>}
    </>}
    {error && <p role="alert">{error}</p>}
  </TrustDialog>
}
