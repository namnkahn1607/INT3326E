import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { DeliveryAuthLayout } from './DeliveryAuthLayout'
import { AuthInputIcon, PasswordVisibility } from './AuthInputIcon'
import { useAuth } from './useAuth'
import { ROLE_HOME } from './session'
import { registerCustomer, registrationError, registrationErrors, type RegistrationFields } from './customer-registration'

const initial: RegistrationFields = { name: '', email: '', phone: '', password: '', confirmation: '' }
const labels: Record<keyof RegistrationFields, string> = {
  name: 'Họ và tên', phone: 'Số điện thoại', email: 'Email', password: 'Mật khẩu', confirmation: 'Nhập lại mật khẩu',
}
const keys = Object.keys(initial) as (keyof RegistrationFields)[]
const placeholders: Record<keyof RegistrationFields, string> = { name: 'Vui lòng nhập họ và tên', email: 'Email của bạn',
  phone: 'Số điện thoại', password: 'Nhập mật khẩu', confirmation: 'Nhập lại mật khẩu' }

export function RegisterPage() {
  const { user, loading, logout } = useAuth()
  const navigate = useNavigate()
  const [fields, setFields] = useState(initial)
  const [errors, setErrors] = useState<ReturnType<typeof registrationErrors>>({})
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [visible, setVisible] = useState({ password: false, confirmation: false })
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
  return <DeliveryAuthLayout registration>
        <header className="delivery-auth-heading"><h1 id="auth-title">Đăng ký</h1>
          <p>Xin chào mừng đến với dịch vụ giao hàng trực tuyến</p></header>
        <form className="delivery-auth-form" noValidate onSubmit={submit} aria-busy={busy || loading}>
          <div className="delivery-auth-register-grid">{keys.map(key => <div className="delivery-auth-field" key={key}>
            <label htmlFor={'register-' + key}>{labels[key]}</label><div className="delivery-auth-input">
            <AuthInputIcon name={key === 'name' ? 'user' : key === 'email' ? 'mail' : key === 'phone' ? 'phone' : 'lock'} />
            <input id={'register-' + key} name={key} required value={fields[key]} readOnly={busy || loading} placeholder={placeholders[key]}
              type={key === 'password' || key === 'confirmation' ? visible[key] ? 'text' : 'password' : key === 'email' ? 'email' : key === 'phone' ? 'tel' : 'text'}
              autoComplete={key === 'name' ? 'name' : key === 'phone' ? 'tel' : key === 'email' ? 'email' : 'new-password'}
              autoCapitalize={key === 'email' ? 'none' : undefined} spellCheck={key === 'name'}
              maxLength={key === 'name' ? 100 : key === 'phone' ? 16 : key === 'email' ? 254 : 4096}
              aria-invalid={!!errors[key]} aria-describedby={errors[key] ? 'register-' + key + '-error' : key === 'password' ? 'register-password-hint' : undefined}
              onChange={event => change(key, event.target.value)}
              onBlur={() => { reviewed.current.add(key); setErrors(current => ({ ...current, [key]: registrationErrors(fields)[key] })) }} />
            {(key === 'password' || key === 'confirmation') && <PasswordVisibility visible={visible[key]} controls={'register-' + key}
              label={key === 'confirmation' ? 'mật khẩu nhập lại' : 'mật khẩu'} disabled={busy || loading}
              onToggle={() => setVisible(previous => ({ ...previous, [key]: !previous[key] }))} />}</div>
            {key === 'password' && <p className="delivery-auth-register-note" id="register-password-hint">Ít nhất 8 ký tự.</p>}
            {errors[key] && <p className="delivery-auth-field-error" id={'register-' + key + '-error'}>{errors[key]}</p>}
          </div>)}</div>
          {error && <p className="delivery-auth-error" role="alert" tabIndex={-1} ref={alert}>{error}</p>}
          <button className="delivery-auth-submit auth-submit" type="submit" disabled={busy || loading}>
            {busy ? <><span className="delivery-auth-spinner auth-spinner" aria-hidden="true" />Đang tạo tài khoản…</> : 'Đăng ký'}</button>
          {busy && <p className="delivery-auth-progress registration-progress" role="status">Đang hoàn tất tài khoản. Vui lòng đợi.</p>}
        </form>
        <p className="delivery-auth-footer">Bạn đã có tài khoản? {busy ? 'Vui lòng đợi đăng ký hoàn tất.' : <Link to="/login">Đăng nhập ngay</Link>}</p>
  </DeliveryAuthLayout>
}
