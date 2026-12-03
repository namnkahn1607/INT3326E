import { useEffect, useRef, useState, type FormEvent } from 'react'
import { changeCustomerPassword } from './customer-security'

export function CustomerSecurityPanel({ canChangePassword, emailVerified }: { canChangePassword: boolean; emailVerified: boolean }) {
  const [values, setValues] = useState({ current: '', next: '', confirmation: '' })
  const [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null), [saved, setSaved] = useState(false)
  const sending = useRef(false), alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  async function submit(event: FormEvent) {
    event.preventDefault()
    if (sending.current || !canChangePassword) return
    if (values.next.length < 8) { setError('Mật khẩu mới cần ít nhất 8 ký tự.'); return }
    if (values.next !== values.confirmation) { setError('Mật khẩu xác nhận chưa khớp.'); return }
    sending.current = true; setBusy(true); setError(null); setSaved(false)
    try { await changeCustomerPassword(values.current, values.next); if (alive.current) { setSaved(true); setValues({ current: '', next: '', confirmation: '' }) } }
    catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : 'Chưa đổi được mật khẩu. Vui lòng thử lại.') }
    finally { sending.current = false; if (alive.current) setBusy(false) }
  }
  return <>
    <div className="profile-section-heading"><h2>Đổi mật khẩu & Bảo mật</h2><p>Quản lý mật khẩu và bảo vệ tài khoản của bạn.</p></div>
    <div className="profile-security-content"><p className="profile-security-note">Email {emailVerified ? 'đã được xác thực.' : 'chưa được xác thực.'}</p>
      {canChangePassword ? <form onSubmit={event => void submit(event)} aria-busy={busy} noValidate>
        {([['current', 'Mật khẩu hiện tại'], ['next', 'Mật khẩu mới'], ['confirmation', 'Xác nhận mật khẩu mới']] as const).map(([key, label]) =>
          <div className="profile-field" key={key}><label htmlFor={'security-' + key}>{label}</label>
            <input id={'security-' + key} type="password" required minLength={key === 'current' ? 1 : 8}
              autoComplete={key === 'current' ? 'current-password' : 'new-password'} value={values[key]} disabled={busy}
              onChange={event => { setValues(previous => ({ ...previous, [key]: event.target.value })); setSaved(false) }} /></div>)}
        <p className="profile-security-note">Mật khẩu mới cần ít nhất 8 ký tự. Hãy chọn mật khẩu riêng cho tài khoản này.</p>
        <div className="profile-save-row"><button className="btn btn-primary" disabled={busy || !values.current || !values.next || !values.confirmation} type="submit">
          {busy ? 'Đang cập nhật…' : 'Đổi mật khẩu'}</button></div>
      </form> : <p>Bạn đang sử dụng phương thức đăng nhập khác. Hãy quản lý mật khẩu tại dịch vụ đăng nhập của bạn.</p>}
      {error && <p className="profile-feedback is-error" role="alert">{error}</p>}
      {saved && <p className="profile-feedback" role="status">Đã đổi mật khẩu</p>}
    </div>
  </>
}
