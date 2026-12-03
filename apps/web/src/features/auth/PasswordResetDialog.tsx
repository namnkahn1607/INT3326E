import { useEffect, useRef, useState, type FormEvent } from 'react'

export function PasswordResetDialog({ initialEmail, onClose, onSend }: {
  initialEmail: string; onClose: () => void; onSend: (email: string) => void | Promise<void>
}) {
  const dialog = useRef<HTMLDialogElement>(null), sending = useRef(false), alive = useRef(true)
  const [email, setEmail] = useState(initialEmail), [busy, setBusy] = useState(false), [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    alive.current = true
    const previous = document.activeElement as HTMLElement | null, element = dialog.current!
    element.showModal()
    return () => { alive.current = false; element.close(); previous?.focus() }
  }, [])
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current) return
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) { setError('Vui lòng nhập email hợp lệ.'); document.getElementById('reset-email')?.focus(); return }
    sending.current = true; setBusy(true); setError(null)
    try { await onSend(email.trim()); if (alive.current) setSent(true) }
    catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : 'Chưa gửi được email. Vui lòng thử lại.') }
    finally { sending.current = false; if (alive.current) setBusy(false) }
  }
  return <dialog ref={dialog} className="delivery-auth-reset" aria-labelledby="reset-title"
    onCancel={event => { event.preventDefault(); if (!sending.current) onClose() }}>
    <h2 id="reset-title">Quên mật khẩu?</h2>
    {sent ? <><p role="status">Nếu email này có tài khoản phù hợp, bạn sẽ nhận được hướng dẫn đặt lại mật khẩu. Hãy kiểm tra cả thư rác.</p>
      <button type="button" className="delivery-auth-submit" onClick={onClose}>Quay lại đăng nhập</button></>
      : <form onSubmit={event => void submit(event)} noValidate aria-busy={busy}><p>Nhập email đã đăng ký để nhận hướng dẫn đặt lại mật khẩu.</p>
        <div className="delivery-auth-field"><label htmlFor="reset-email">Email</label><div className="delivery-auth-input"><input id="reset-email" type="email"
          value={email} autoComplete="email" inputMode="email" required readOnly={busy} aria-invalid={!!error} aria-describedby={error ? 'reset-error' : undefined}
          onChange={event => { setEmail(event.target.value); setError(null) }} /></div></div>
        {error && <p role="alert" className="delivery-auth-field-error" id="reset-error">{error}</p>}
        <button type="submit" className="delivery-auth-submit" disabled={busy}>{busy ? 'Đang gửi…' : 'Gửi hướng dẫn'}</button>
        <button type="button" className="delivery-auth-link" disabled={busy} onClick={onClose}>Hủy</button></form>}
  </dialog>
}
