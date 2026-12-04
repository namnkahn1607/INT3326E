import { useCallback, useEffect, useRef, useState } from 'react'
import { getAvatarReview, getTrustAvatarImage, submitDriverAvatar, type AvatarReview } from '../../api/endpoints/driver-trust'
import { Icon } from '../../components/ui/Icon'
import { TrustImage } from './TrustImage'
import { driverTrustError } from './useDriverTrust'

export function DriverAvatarReviewSettings({ onApproved }: { onApproved: (image: Blob) => void }) {
  const [state, setState] = useState<AvatarReview | null>(null), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const picker = useRef<HTMLInputElement>(null), read = useRef<AbortController | null>(null), write = useRef<AbortController | null>(null)
  const currentApproved = useRef<string | null>(null), callback = useRef(onApproved), sending = useRef(false)
  useEffect(() => { callback.current = onApproved }, [onApproved])
  const load = useCallback(() => {
    read.current?.abort(); const controller = new AbortController(); read.current = controller
    return getAvatarReview(controller.signal).then(async result => {
      if (controller.signal.aborted) return
      setState(result); setError('')
      if (result.approved && result.approved.id !== currentApproved.current) {
        const image = await getTrustAvatarImage(result.approved.id, controller.signal)
        if (!controller.signal.aborted) { currentApproved.current = result.approved.id; callback.current(image) }
      }
    }).catch(cause => { if (!controller.signal.aborted) setError(driverTrustError(cause)) })
  }, [])
  useEffect(() => {
    void load()
    const timer = window.setInterval(() => { if (navigator.onLine !== false && document.visibilityState !== 'hidden' && !sending.current) void load() }, 15_000)
    return () => { window.clearInterval(timer); read.current?.abort(); write.current?.abort() }
  }, [load])
  async function submit(file?: File) {
    if (!file || sending.current) return
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || !file.size || file.size > 2 * 1024 * 1024) {
      setError('Chọn ảnh JPG, PNG hoặc WebP, dung lượng tối đa 2 MB.'); return
    }
    read.current?.abort(); const controller = new AbortController(); write.current = controller
    sending.current = true; setBusy(true); setError('')
    try {
      const pending = await submitDriverAvatar(file, controller.signal)
      if (!controller.signal.aborted) setState(previous => ({ approved: previous?.approved ?? null, pending, latest: pending }))
    } catch (cause) { if (!controller.signal.aborted) setError(driverTrustError(cause)) }
    finally { sending.current = false; if (!controller.signal.aborted) setBusy(false) }
  }
  const badge = !state ? null
    : state.pending ? { tone: 'pending', label: 'Đang chờ duyệt' }
      : state.approved ? { tone: 'approved', label: 'Đã duyệt' }
        : state.latest?.status === 'REJECTED' ? { tone: 'rejected', label: 'Chưa được duyệt' }
          : { tone: 'empty', label: 'Chờ gửi ảnh' }

  return <section className="trust-panel trust-avatar-panel" aria-label="Duyệt ảnh đại diện" aria-busy={busy}>
    <div className="trust-avatar-head">
      <div className="trust-avatar-title">
        <Icon name="shield" className="trust-avatar-shield" />
        <h3>Duyệt ảnh đại diện</h3>
      </div>
      {badge && <span className="trust-status" data-tone={badge.tone}>{badge.label}</span>}
    </div>
    {!state ? <p className="trust-meta" role="status">Đang tải trạng thái duyệt ảnh…</p> : <>
      <p className="trust-meta">{state.approved ? 'Ảnh hiện tại đã được quản trị viên duyệt.' : 'Chưa có ảnh đại diện được duyệt. Gửi ảnh rõ mặt để quản trị viên xem xét trước khi hiển thị cho khách hàng.'}</p>
      {state.pending && <div className="trust-pending-box">
        <span className="trust-status" data-tone="pending">Ảnh mới đang chờ duyệt</span>
        <TrustImage id={state.pending.id} avatar label="Ảnh mới gửi duyệt" />
        <p className="trust-meta">Ảnh đã duyệt trước đó vẫn được giữ trong lúc chờ.</p>
      </div>}
      {!state.pending && state.latest?.status === 'REJECTED' && <p className="trust-rejected-note" role="status">Ảnh mới chưa được duyệt: {state.latest.reason}</p>}
    </>}
    <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy}
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void submit(file) }} />
    <div className="trust-actions">
      <button type="button" className="btn btn-outline" disabled={busy || !state} onClick={() => picker.current?.click()}>
        <Icon name="camera" />
        {busy ? 'Đang gửi ảnh…' : state?.pending ? 'Gửi ảnh khác thay ảnh chờ duyệt' : 'Gửi ảnh đại diện mới để duyệt'}
      </button>
      <span className="trust-upload-hint">JPG, PNG hoặc WebP · tối đa 2 MB</span>
    </div>
    {error && <div className="trust-avatar-error">
      <p role="alert">{error}</p>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void load()}>Tải lại trạng thái ảnh</button>
    </div>}
  </section>
}
