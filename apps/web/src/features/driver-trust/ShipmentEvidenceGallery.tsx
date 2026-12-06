import { useEffect, useRef, useState } from 'react'
import { createDriverReport, getShipmentEvidence, type DriverReference, type DriverReport, type EvidencePhoto, type ShipmentEvidence } from '../../api/endpoints/driver-trust'
import { formatDateTime } from '../../utils'
import { useAuth } from '../auth/useAuth'
import { evidenceLabels, reportStateLabels } from './labels'
import { TrustImage } from './TrustImage'
import { driverTrustError, useShipmentEvidence } from './useDriverTrust'

function ReportForm({ shipmentId, referenceId, report, onSaved }: { shipmentId: string; referenceId: string; report?: DriverReport; onSaved: () => void }) {
  const [open, setOpen] = useState(false), [description, setDescription] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const request = useRef<AbortController | null>(null), sending = useRef(false)
  useEffect(() => () => request.current?.abort(), [])
  const pending = report && ['OPEN', 'IN_REVIEW'].includes(report.state)
  async function send() {
    if (sending.current) return
    if (Array.from(description.trim()).length < 10) { setError('Mô tả sự việc từ 10 đến 1000 ký tự.'); return }
    const controller = new AbortController(); request.current = controller; sending.current = true; setBusy(true); setError('')
    try {
      await createDriverReport(shipmentId, referenceId, description.trim(), controller.signal)
      if (!controller.signal.aborted) { setOpen(false); setDescription(''); onSaved() }
    } catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { sending.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  return <div>
    {report && <div><p><span className="trust-status">{reportStateLabels[report.state]}</span> · {formatDateTime(report.updatedAt)}</p>
      {report.resolution && <p>Phản hồi: {report.resolution}</p>}</div>}
    {!pending && !open && <button type="button" className="btn btn-outline" onClick={() => setOpen(true)}>Báo cáo tài xế không giống ảnh</button>}
    {pending && <p className="trust-meta">Quản trị viên đã nhận báo cáo của bạn và sẽ đối chiếu, liên hệ xác minh.</p>}
    {open && <form onSubmit={event => { event.preventDefault(); void send() }} aria-busy={busy}>
      <label htmlFor={'driver-report-' + referenceId}>Mô tả sự việc</label>
      <textarea id={'driver-report-' + referenceId} rows={3} required minLength={10} maxLength={1000} value={description}
        readOnly={busy} onChange={event => setDescription(event.target.value)} aria-describedby={'driver-report-help-' + referenceId} />
      <p id={'driver-report-help-' + referenceId} className="trust-meta">Nêu điểm khác biệt bạn quan sát được. Quản trị viên sẽ xem xét cùng ảnh minh chứng của đơn này.</p>
      {error && <p role="alert">{error}</p>}
      <div className="trust-actions"><button type="submit" className="btn btn-primary" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi báo cáo'}</button>
        <button type="button" className="btn btn-outline" disabled={busy} onClick={() => setOpen(false)}>Hủy</button></div>
    </form>}
  </div>
}
export function EvidenceReference({ shipmentId, reference, evidence, report, canReport = false, onReportSaved = () => {} }: {
  shipmentId: string; reference: DriverReference; evidence: EvidencePhoto[]; report?: DriverReport; canReport?: boolean; onReportSaved?: () => void
}) {
  const photos = evidence.filter(item => item.referenceId === reference.id && item.sealedAt)
  return <section className="trust-reference" aria-label={'Minh chứng của ' + reference.driverName}>
    <h3>{reference.driverName}</h3><p className="trust-meta">Ghi nhận lúc {formatDateTime(reference.createdAt)}</p>
    {reference.legacy && <p className="trust-meta">Đơn được phân công trước khi áp dụng quy trình ảnh. Hệ thống giữ các ảnh đã ghi nhận, không bổ sung ảnh cho bước đã qua.</p>}
    <div className="trust-photo-grid">
      <TrustImage id={reference.avatarSubmissionId} avatar label="Ảnh đại diện đã duyệt dùng cho lần phân công này" />
      {photos.map(photo => <TrustImage key={photo.id} id={photo.id} shipmentId={shipmentId} label={evidenceLabels[photo.kind]} />)}
    </div>
    {!photos.length && <p>Chưa có ảnh lấy hoặc giao hàng được xác nhận.</p>}
    {canReport && photos.some(photo => photo.kind === 'PICKUP_SELFIE') && <ReportForm shipmentId={shipmentId} referenceId={reference.id} report={report} onSaved={onReportSaved} />}
  </section>
}
export function ShipmentEvidenceGallery({ shipmentId, status }: { shipmentId: string; status: string }) {
  const { user } = useAuth()
  return <Gallery key={(user?.id ?? '') + ':' + shipmentId} shipmentId={shipmentId} status={status} canReport={user?.role === 'CUSTOMER'} />
}
function Gallery({ shipmentId, status, canReport }: { shipmentId: string; status: string; canReport: boolean }) {
  const proof = useShipmentEvidence(shipmentId, status)
  const [open, setOpen] = useState(false), [loadingMore, setLoadingMore] = useState(false), [error, setError] = useState('')
  const [extra, setExtra] = useState<{ source: ShipmentEvidence | null; pages: ShipmentEvidence[] }>({ source: null, pages: [] })
  const request = useRef<AbortController | null>(null)
  useEffect(() => () => request.current?.abort(), [])
  if (proof.enabled === false) return null
  const pages = proof.data ? [proof.data, ...(extra.source === proof.data ? extra.pages : [])] : []
  const cursor = pages.at(-1)?.nextCursor
  async function loadMore() {
    if (!cursor || !proof.data || loadingMore) return
    const source = proof.data, controller = new AbortController(); request.current?.abort(); request.current = controller
    setLoadingMore(true); setError('')
    try {
      const next = await getShipmentEvidence(shipmentId, controller.signal, cursor)
      if (!controller.signal.aborted) setExtra(previous => ({ source, pages: [...(previous.source === source ? previous.pages : []), next] }))
    } catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { if (!controller.signal.aborted) setLoadingMore(false) }
  }
  const references = [...new Map(pages.flatMap(page => page.references).map(row => [row.id, row])).values()]
  const evidence = [...new Map(pages.flatMap(page => page.evidence).map(row => [row.id, row])).values()]
  const reports = pages.flatMap(page => page.reports)
  return <details className="trust-panel" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>Ảnh minh chứng và tài xế</summary>
    {open && <>
      {proof.error ? <p role="alert">{proof.error}</p> : !proof.data ? <p role="status">Đang tải minh chứng…</p> : <>
        {!references.length && <p>Chưa có thông tin tài xế được ghi nhận.</p>}
        {references.map(reference => <EvidenceReference key={reference.id} shipmentId={shipmentId} reference={reference} evidence={evidence}
          report={reports.find(item => item.referenceId === reference.id)} canReport={canReport} onReportSaved={proof.refresh} />)}
      </>}
      {error && <p role="alert">{error}</p>}
      <div className="trust-actions"><button type="button" className="btn btn-outline" onClick={proof.refresh}>Tải lại minh chứng</button>
        {cursor && <button type="button" className="btn btn-outline" disabled={loadingMore} onClick={() => void loadMore()}>{loadingMore ? 'Đang tải…' : 'Xem các lần phân công trước'}</button>}</div>
    </>}
  </details>
}
