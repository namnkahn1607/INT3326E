import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { Icon } from '../../components/ui/Icon'
import { DeliveryRider } from './DeliveryRider'
import { useAuth } from './useAuth'
import { ROLE_HOME } from './session'
import { useLoginTheme } from './login-theme'
import { registerCustomer, registrationError, registrationErrors, type RegistrationFields } from './customer-registration'
import './auth.css'
import './login-experience.css'
import './registration.css'

const initial: RegistrationFields = { name: '', phone: '', email: '', password: '', confirmation: '' }
const labels: Record<keyof RegistrationFields, string> = {
  name: 'Họ và tên', phone: 'Số điện thoại', email: 'Email', password: 'Mật khẩu', confirmation: 'Nhập lại mật khẩu',
}
const keys = Object.keys(initial) as (keyof RegistrationFields)[]

export function RegisterPage() {
  const { user, loading, logout } = useAuth()
  const { theme, toggleTheme } = useLoginTheme()
  const navigate = useNavigate()
  const [fields, setFields] = useState(initial)
  const [errors, setErrors] = useState<ReturnType<typeof registrationErrors>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState(false)
  const [attempted, setAttempted] = useState(false)
  const sending = useRef(false), alive = useRef(true)
  const reviewed = useRef(new Set<keyof RegistrationFields>())
  const alert = useRef<HTMLParagraphElement>(null)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (error) alert.current?.focus() }, [error])

  if (user && !loading && !attempted) return <Navigate to={ROLE_HOME[user.role]} replace />

  function change(key: keyof RegistrationFields, value: string) {
    const next = { ...fields, [key]: value }; setFields(next)
    const checked = registrationErrors(next)
    setErrors(current => ({ ...current, ...(reviewed.current.has(key) ? { [key]: checked[key] } : {}),
      ...(key === 'password' && reviewed.current.has('confirmation') ? { confirmation: checked.confirmation } : {}) }))
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (sending.current || loading) return
    keys.forEach(key => reviewed.current.add(key))
    const next = registrationErrors(fields); setErrors(next); setError('')
    const first = keys.find(key => next[key])
    if (first) { event.currentTarget.querySelector<HTMLInputElement>('#register-' + first)?.focus(); return }
    sending.current = true; setAttempted(true); setBusy(true)
    try {
      await registerCustomer(fields)
      await logout()
      if (alive.current) navigate('/login', { replace: true, state: { registrationCompleted: true } })
    } catch (failure) { if (alive.current) setError(registrationError(failure)) }
    finally { sending.current = false; if (alive.current) setBusy(false) }
  }
  return <main className="auth-page auth-login auth-register pf-dark" data-theme={theme}>
    <div className="auth-login-shell">
      <section className="auth-story" aria-label="ParcelFlow — Giao nhận bưu kiện">
        <div className="auth-brand" translate="no"><Icon name="box" /><span className="auth-wordmark">ParcelFlow<i>.</i></span></div>
        <div className="auth-story-copy"><h2>Bắt đầu hành trình<br /><span>giao nhận của bạn.</span></h2>
          <p>Tạo đơn, theo dõi bưu kiện và nhận cập nhật trong một tài khoản.</p></div>
        <div className="auth-story-art"><DeliveryRider scenery /></div>
      </section>
      <section className="auth-card auth-login-card" aria-labelledby="register-title">
        <div className="registration-heading"><h1 id="register-title">Tạo tài khoản</h1>
          <button type="button" className="registration-theme" onClick={toggleTheme} aria-pressed={theme === 'light'}
            aria-label={theme === 'dark' ? 'Chuyển sang giao diện sáng' : 'Chuyển sang giao diện tối'}><Icon name="sun" /></button></div>
        <p className="auth-description">Dành cho khách hàng gửi bưu kiện.</p>
        <form noValidate onSubmit={submit} aria-busy={busy}>
          {keys.map(key => <div className="auth-field" key={key}>
            <label htmlFor={'register-' + key}>{labels[key]}</label>
            <input id={'register-' + key} name={key} required value={fields[key]} readOnly={busy || loading}
              type={key === 'password' || key === 'confirmation' ? visible ? 'text' : 'password' : key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
              autoComplete={key === 'name' ? 'name' : key === 'phone' ? 'tel' : key === 'email' ? 'email' : 'new-password'}
              autoCapitalize={key === 'email' ? 'none' : undefined} spellCheck={key === 'name'}
              maxLength={key === 'name' ? 100 : key === 'phone' ? 16 : key === 'email' ? 254 : 4096}
              aria-invalid={!!errors[key]} aria-describedby={errors[key] ? 'register-' + key + '-error' : key === 'password' ? 'register-password-hint' : undefined}
              onChange={event => change(key, event.target.value)}
              onBlur={() => { reviewed.current.add(key); setErrors(current => ({ ...current, [key]: registrationErrors(fields)[key] })) }} />
            {key === 'password' && <small id="register-password-hint">Ít nhất 8 ký tự.</small>}
            {errors[key] && <span className="auth-field-error" id={'register-' + key + '-error'}>{errors[key]}</span>}
          </div>)}
          <label className="registration-show-password"><input type="checkbox" checked={visible} onChange={event => setVisible(event.target.checked)} />Hiện mật khẩu</label>
          {error && <p role="alert" tabIndex={-1} ref={alert}>{error}</p>}
          <button className="auth-submit" type="submit" disabled={busy || loading}>
            {busy ? <><span className="auth-spinner" aria-hidden="true" />Đang tạo tài khoản…</> : 'Đăng ký'}</button>
          <span className="registration-progress" role="status">{busy ? 'Đang hoàn tất tài khoản. Vui lòng đợi.' : ''}</span>
        </form>
        <p className="auth-help">Đã có tài khoản? {busy ? 'Vui lòng đợi đăng ký hoàn tất.' : <Link to="/login">Đăng nhập</Link>}</p>
      </section>
    </div>
  </main>
}
