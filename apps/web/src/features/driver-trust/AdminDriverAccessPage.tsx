import { useEffect, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { getDriverAccess, getHandoverDrivers, retryDriverAccessSync, setDriverAccess, transferDriverShipment, type DriverAccess } from '../../api/endpoints/driver-trust'
import { formatDateTime } from '../../utils'
import { useAuth } from '../auth/useAuth'
import { TrustDialog } from './TrustDialog'
import { driverTrustError, useDriverTrustConfig } from './useDriverTrust'
import './driver-trust.css'

type Action = { type: 'access'; suspended: boolean } | { type: 'handover'; shipmentId: string; trackingNumber: string }
export function AdminDriverAccessPage() {
  const { id = '' } = useParams(), { user } = useAuth(), [search] = useSearchParams()
  const reportId = search.get('reportId') ?? undefined
  return <DriverAccessWorkspace key={`${user?.id}:${id}:${reportId}`} id={id} reportId={reportId} />
}
function DriverAccessWorkspace({ id, reportId }: { id: string; reportId?: string }) {
  const config = useDriverTrustConfig()
  const [data, setData] = useState<DriverAccess | null>(null), [error, setError] = useState(''), [notice, setNotice] = useState('')
  const [revision, setRevision] = useState(0), [action, setAction] = useState<Action | null>(null), [syncing, setSyncing] = useState(false)
  const request = useRef<AbortController | null>(null), active = useRef(true)
  useEffect(() => { active.current = true; return () => { active.current = false; request.current?.abort() } }, [])
  useEffect(() => {
    if (!config.enabled) return
    const controller = new AbortController(); request.current = controller
    void getDriverAccess(id, controller.signal).then(value => { if (!controller.signal.aborted) { setData(value); setError('') } })
      .catch(cause => { if (!controller.signal.aborted) setError(driverTrustError(cause)) })
    return () => controller.abort()
  }, [id, config.enabled, revision])
  function saved(value: DriverAccess) {
    setData(value); setAction(null); setError('')
    setNotice(!value.access.firebaseSynced ? value.access.desiredSuspended
      ? 'Đã chặn tài khoản trong ParcelFlow. Cần đồng bộ khóa đăng nhập bên dưới.'
      : 'Đã ghi yêu cầu mở khóa. Tài khoản vẫn bị chặn đến khi đồng bộ thành công.'
      : value.access.suspended ? 'Đã khóa tài khoản tài xế.' : 'Đã mở khóa. Tài xế cần đăng nhập lại.')
  }
  async function retrySync() {
    if (syncing) return
    const controller = new AbortController(); request.current = controller; setSyncing(true); setError('')
    try { const value = await retryDriverAccessSync(id, controller.signal); if (!controller.signal.aborted) saved(value) }
    catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { if (!controller.signal.aborted) setSyncing(false) }
  }
  return <div className="admin-page admin-api-page">
    <Link className="btn btn-outline" to="/admin/drivers">Danh sách tài xế</Link>
    <header className="page-header"><div><h1 className="page-title">Quản lý tài khoản tài xế</h1><p className="page-subtitle">Khóa hoặc mở khóa sau xác minh, kiểm tra các đơn đang giữ.</p></div></header>
    {(config.error || error) && <div className="trust-panel"><p role="alert">{config.error || error}</p><button type="button" className="btn btn-outline" onClick={() => { config.retry(); setRevision(v => v + 1) }}>Tải lại thông tin tài xế</button></div>}
    {config.enabled === false && <p>Quy trình quản lý khóa tài xế chưa được bật trên hệ thống.</p>}
    {!data && !error && !config.error && config.enabled !== false && <p role="status">Đang tải thông tin tài xế…</p>}
    {notice && <p role="status">{notice}</p>}
    {data && <>
      <section className="trust-panel"><h2>{data.driver.name}</h2><p>{data.driver.email}{data.driver.phone ? ' · ' + data.driver.phone : ''}</p>
        <p><span className="trust-status">{data.access.suspended ? 'Đang bị khóa' : 'Đang hoạt động'}</span></p>
        {data.access.reason && <p>Lý do ghi nhận: {data.access.reason}</p>}
        {!data.access.firebaseSynced && <><p role="status">Chưa đồng bộ xong trạng thái đăng nhập. Tài khoản vẫn bị chặn thao tác trong ParcelFlow.</p>
          <button type="button" className="btn btn-outline" disabled={syncing} onClick={() => void retrySync()}>{syncing ? 'Đang đồng bộ…' : 'Thử đồng bộ trạng thái đăng nhập'}</button></>}
        <div className="trust-actions">
          {(!data.access.suspended || !data.access.desiredSuspended) && <button type="button" className="btn btn-primary" onClick={() => setAction({ type: 'access', suspended: true })}>Khóa tài khoản</button>}
          {data.access.suspended && <button type="button" className="btn btn-outline" onClick={() => setAction({ type: 'access', suspended: false })}>Mở khóa tài khoản</button>}
          <Link className="btn btn-outline" to="/admin/driver-trust">Duyệt ảnh và xem báo cáo</Link>
        </div>
      </section>
      <section className="trust-panel"><h2>Đơn đang giữ: {data.activeShipmentCount}</h2>
        <p>Khóa tài khoản không tự hủy đơn hoặc đưa đơn đã lấy về trạng thái ban đầu. Kiểm tra và tổ chức bàn giao các kiện hàng đang giữ.</p>
        {!data.activeShipments.length && <p>Không có đơn đang nhận hoặc giao.</p>}
        {data.activeShipmentCount > data.activeShipments.length && <p>Đang hiển thị {data.activeShipments.length}/{data.activeShipmentCount} đơn. Danh sách sẽ tải tiếp các đơn còn lại sau mỗi lần bàn giao.</p>}
        <div className="trust-list">{data.activeShipments.map(order => <article key={order.id} className="trust-list-item"><strong>{order.trackingNumber}</strong>
          <p>{order.status === 'PICKED_UP' ? 'Đã lấy hàng, đang giữ kiện hàng' : 'Đã được phân công, chưa lấy hàng'}</p>
          <div className="trust-actions"><Link className="btn btn-outline" to={'/admin/shipments/' + order.id}>Xem đơn và minh chứng</Link>
            <button type="button" className="btn btn-outline" disabled={!data.access.suspended} onClick={() => setAction({ type: 'handover', shipmentId: order.id, trackingNumber: order.trackingNumber })}>Bàn giao tài xế khác</button></div></article>)}</div>
      </section>
      <section className="trust-panel"><h2>Lịch sử khóa và mở khóa gần nhất</h2>{!data.history.length && <p>Chưa có thay đổi trạng thái tài khoản.</p>}
        {data.history.map(row => <article key={row.id} className="trust-list-item"><strong>{row.suspended ? 'Yêu cầu khóa' : 'Yêu cầu mở khóa'}</strong><p>{row.reason}</p><p className="trust-meta">{row.adminName} · {formatDateTime(row.createdAt)}</p></article>)}
      </section>
      {action && <DriverActionDialog key={action.type + (action.type === 'access' ? String(action.suspended) : action.shipmentId)} driverId={id} data={data} reportId={reportId} action={action}
        onClose={() => setAction(null)} onSaved={value => { if (active.current) saved(value) }} />}
    </>}
  </div>
}
function DriverActionDialog({ driverId, data, reportId, action, onClose, onSaved }: { driverId: string; data: DriverAccess; reportId?: string; action: Action; onClose: () => void; onSaved: (value: DriverAccess) => void }) {
  const [reason, setReason] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const [drivers, setDrivers] = useState<{ id: string; name: string }[]>([]), [cursor, setCursor] = useState<string | null>(null), [loading, setLoading] = useState(action.type === 'handover')
  const [target, setTarget] = useState('')
  const read = useRef<AbortController | null>(null), write = useRef<AbortController | null>(null), sending = useRef(false)
  useEffect(() => {
    if (action.type !== 'handover') return
    const controller = new AbortController(); read.current = controller
    void getHandoverDrivers(undefined, controller.signal).then(value => { if (!controller.signal.aborted) { setDrivers(value.data.filter(row => row.id !== driverId)); setCursor(value.nextCursor); setLoading(false) } })
      .catch(cause => { if (!controller.signal.aborted) { setError(driverTrustError(cause)); setLoading(false) } })
    return () => controller.abort()
  }, [action.type, driverId])
  useEffect(() => () => { read.current?.abort(); write.current?.abort() }, [])
  async function more() {
    if (!cursor || loading) return
    const controller = new AbortController(); read.current = controller; setLoading(true)
    try { const value = await getHandoverDrivers(cursor, controller.signal); if (!controller.signal.aborted) { setDrivers(previous => [...new Map([...previous, ...value.data.filter(row => row.id !== driverId)].map(row => [row.id, row])).values()]); setCursor(value.nextCursor) } }
    catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { if (!controller.signal.aborted) setLoading(false) }
  }
  async function submit() {
    if (sending.current) return
    if (Array.from(reason.trim()).length < 5 || action.type === 'handover' && !target) { setError('Nhập lý do từ 5 đến 1000 ký tự và chọn tài xế nhận bàn giao nếu cần.'); return }
    const controller = new AbortController(); write.current = controller; sending.current = true; setBusy(true); setError('')
    try {
      if (action.type === 'access') {
        const result = await setDriverAccess(driverId, action.suspended, reason.trim(), reportId, controller.signal)
        if (!controller.signal.aborted) onSaved(result)
      } else {
        await transferDriverShipment(driverId, action.shipmentId, target, reason.trim(), controller.signal)
        const result = await getDriverAccess(driverId, controller.signal)
        if (!controller.signal.aborted) onSaved(result)
      }
    } catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { sending.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  const title = action.type === 'access' ? (action.suspended ? 'Khóa tài khoản ' : 'Mở khóa tài khoản ') + data.driver.name : 'Bàn giao đơn ' + action.trackingNumber
  return <TrustDialog title={title} busy={busy} onClose={onClose}>
    <p>{action.type === 'access' && action.suspended ? `Tài xế sẽ không thể tiếp tục thao tác sau khi bị khóa. Hiện có ${data.activeShipmentCount} đơn cần được kiểm tra và tổ chức bàn giao.`
      : action.type === 'access' ? 'Mở khóa sau khi đã xác minh và giải quyết sự việc. Tài xế cần đăng nhập lại để sử dụng.'
        : 'Xác nhận đã tổ chức bàn giao kiện hàng. Đơn đang giao giữ nguyên trạng thái; tài xế mới phải chụp ảnh xác nhận nhận bàn giao.'}</p>
    <form onSubmit={event => { event.preventDefault(); void submit() }}>
      {action.type === 'handover' && <><label htmlFor="handover-driver">Tài xế nhận bàn giao</label><select id="handover-driver" required disabled={busy || loading} value={target} onChange={event => setTarget(event.target.value)}>
        <option value="">Chọn tài xế đã có ảnh được duyệt</option>{drivers.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}</select>
        {loading && <p role="status">Đang tải tài xế…</p>}{!loading && !drivers.length && <p>Chưa có tài xế đủ điều kiện. Kiểm tra ảnh được duyệt và trạng thái tài khoản.</p>}
        {cursor && <button type="button" className="btn btn-outline" disabled={busy || loading} onClick={() => void more()}>Tải thêm tài xế</button>}</>}
      <label htmlFor="driver-access-reason">Lý do và kết quả xác minh</label><textarea id="driver-access-reason" required minLength={5} maxLength={1000} rows={4} value={reason} readOnly={busy} onChange={event => setReason(event.target.value)} />
      {error && <p role="alert">{error}</p>}
      <div className="trust-actions"><button type="submit" className="btn btn-primary" disabled={busy || loading}>{busy ? 'Đang xử lý…' : action.type === 'handover' ? 'Xác nhận bàn giao' : action.suspended ? 'Xác nhận khóa tài khoản' : 'Xác nhận mở khóa'}</button></div>
    </form>
  </TrustDialog>
}
