import { useCallback, useEffect, useRef, useState } from 'react'
import { getAvatarReview, getTrustAvatarImage, submitDriverAvatar, type AvatarReview } from '../../api/endpoints/driver-trust'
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
  return <section className="trust-panel" aria-label="Duyệt ảnh đại diện" aria-busy={busy}>
    <h3>Ảnh đại diện</h3>
    {!state ? <p role="status">Đang tải trạng thái duyệt ảnh…</p> : <>
      <p>{state.approved ? 'Ảnh hiện tại đã được quản trị viên duyệt.' : 'Chưa có ảnh đại diện được duyệt. Gửi ảnh rõ mặt để quản trị viên xem xét.'}</p>
      {state.pending && <><span className="trust-status">Ảnh mới đang chờ duyệt</span><TrustImage id={state.pending.id} avatar label="Ảnh mới gửi duyệt" />
        <p className="trust-meta">Ảnh đã duyệt trước đó vẫn được giữ trong lúc chờ.</p></>}
      {!state.pending && state.latest?.status === 'REJECTED' && <p role="status">Ảnh mới chưa được duyệt: {state.latest.reason}</p>}
    </>}
    <input ref={picker} type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={busy}
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ''; void submit(file) }} />
    <div className="trust-actions"><button type="button" className="btn btn-outline" disabled={busy || !state} onClick={() => picker.current?.click()}>{busy ? 'Đang gửi ảnh…' : state?.pending ? 'Gửi ảnh khác thay ảnh chờ duyệt' : 'Gửi ảnh đại diện mới để duyệt'}</button></div>
    {error && <><p role="alert">{error}</p><button type="button" className="btn btn-outline" disabled={busy} onClick={() => void load()}>Tải lại trạng thái ảnh</button></>}
  </section>
}
