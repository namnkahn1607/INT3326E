import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { DeliveryAuthLayout } from './DeliveryAuthLayout'
import { AuthInputIcon, PasswordVisibility } from './AuthInputIcon'
import { LoginSocialIcon } from './LoginSocialIcon'
import { PasswordResetDialog } from './PasswordResetDialog'

export interface LoginCredentials { email: string; password: string; remember: boolean }
export interface LoginScreenProps {
  onLogin: (credentials: LoginCredentials) => void | Promise<void>
  onGoogleLogin: (remember: boolean) => void | Promise<void>
  onFacebookLogin: (remember: boolean) => void | Promise<void>
  onForgotPassword: (email: string) => void | Promise<void>
  onNavigateRegister: () => void
  onRetry?: () => void | Promise<void>
  isLoading?: boolean
  error?: string | null
  progress?: string
  registrationCompleted?: boolean
}
const loginEmailError = (value: string) => !value.trim() ? 'Vui lòng nhập email.'
  : !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim()) ? 'Vui lòng nhập email hợp lệ.' : undefined
const passwordError = (value: string) => !value ? 'Vui lòng nhập mật khẩu.' : value.length < 6 ? 'Mật khẩu cần ít nhất 6 ký tự.' : undefined

export function LoginScreen({ onLogin, onGoogleLogin, onFacebookLogin, onForgotPassword, onNavigateRegister,
  onRetry, isLoading = false, error, progress = 'Đang đăng nhập…', registrationCompleted = false }: LoginScreenProps) {
  const [email, setEmail] = useState(''), [password, setPassword] = useState(''), [remember, setRemember] = useState(false)
  const [visible, setVisible] = useState(false), [pending, setPending] = useState(false), [resetOpen, setResetOpen] = useState(false)
  const [failure, setFailure] = useState<string | null>(null), [fields, setFields] = useState<{ email?: string; password?: string }>({})
  const reviewed = useRef(new Set<'email' | 'password'>()), sending = useRef(false), alive = useRef(true)
  const alert = useRef<HTMLParagraphElement>(null), form = useRef<HTMLFormElement>(null), passwordInput = useRef<HTMLInputElement>(null)
  const busy = isLoading || pending
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => { if (failure || error) alert.current?.focus() }, [failure, error])
  async function action(callback: () => void | Promise<void>) {
    if (sending.current || busy || resetOpen) return
    sending.current = true; setPending(true); setFailure(null)
    try { await callback() }
    catch (cause) { if (alive.current) setFailure(cause instanceof Error ? cause.message : 'Chưa thể đăng nhập. Vui lòng thử lại.') }
    finally { sending.current = false; if (alive.current) setPending(false) }
  }
  function submit(event: FormEvent) {
    event.preventDefault()
    if (busy || sending.current || resetOpen) return
    reviewed.current.add('email'); reviewed.current.add('password')
    const next = { email: loginEmailError(email), password: passwordError(password) }; setFields(next); setFailure(null)
    if (next.email || next.password) { document.getElementById(next.email ? 'auth-email' : 'auth-password')?.focus(); return }
    void action(() => onLogin({ email: email.trim(), password, remember }))
  }
  function enter(event: KeyboardEvent<HTMLInputElement>, account = false) {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return
    event.preventDefault()
    if (account && window.matchMedia?.('(pointer: coarse)').matches) passwordInput.current?.focus()
    else form.current?.requestSubmit()
  }
  return <DeliveryAuthLayout>
    <header className="delivery-auth-heading"><h1 id="auth-title">Đăng nhập</h1>
      <p>Xin chào mừng đến với dịch vụ giao hàng trực tuyến</p></header>
    {registrationCompleted && <p role="status" className="delivery-auth-notice registration-success">Đã tạo tài khoản. Bạn có thể đăng nhập ngay.</p>}
    <form ref={form} className="delivery-auth-form" onSubmit={submit} noValidate aria-busy={busy}>
      <div className="delivery-auth-field"><label htmlFor="auth-email">Email</label><div className="delivery-auth-input">
        <AuthInputIcon name="mail" /><input id="auth-email" name="email" type="email" autoComplete="username" inputMode="email" enterKeyHint="next"
          spellCheck={false} autoCapitalize="none" required placeholder="Vui lòng nhập email của bạn" value={email} readOnly={busy}
          aria-invalid={!!fields.email} aria-describedby={fields.email ? 'auth-email-error' : undefined} onKeyDown={event => enter(event, true)}
          onBlur={() => { reviewed.current.add('email'); setFields(previous => ({ ...previous, email: loginEmailError(email) })) }}
          onChange={event => { setEmail(event.target.value); if (reviewed.current.has('email')) setFields(previous => ({ ...previous, email: loginEmailError(event.target.value) })) }} /></div>
        {fields.email && <p className="delivery-auth-field-error" id="auth-email-error" role="alert">{fields.email}</p>}</div>
      <div className="delivery-auth-field"><label htmlFor="auth-password">Mật khẩu</label><div className="delivery-auth-input">
        <AuthInputIcon name="lock" /><input ref={passwordInput} id="auth-password" name="password" type={visible ? 'text' : 'password'}
          autoComplete="current-password" enterKeyHint="done" required minLength={6} placeholder="Nhập mật khẩu của bạn" value={password} readOnly={busy}
          aria-invalid={!!fields.password} aria-describedby={fields.password ? 'auth-password-error' : undefined} onKeyDown={event => enter(event)}
          onBlur={() => { reviewed.current.add('password'); setFields(previous => ({ ...previous, password: passwordError(password) })) }}
          onChange={event => { setPassword(event.target.value); if (reviewed.current.has('password')) setFields(previous => ({ ...previous, password: passwordError(event.target.value) })) }} />
        <PasswordVisibility visible={visible} onToggle={() => setVisible(value => !value)} controls="auth-password" disabled={busy} /></div>
        {fields.password && <p className="delivery-auth-field-error" id="auth-password-error" role="alert">{fields.password}</p>}</div>
      <div className="delivery-auth-options"><label className="delivery-auth-check"><input type="checkbox" checked={remember} disabled={busy}
        onChange={event => setRemember(event.target.checked)} /><span>Ghi nhớ đăng nhập</span></label>
        <button type="button" className="delivery-auth-link" disabled={busy} onClick={() => setResetOpen(true)}>Quên mật khẩu?</button></div>
      <button className="delivery-auth-submit auth-submit" type="submit" disabled={busy}>
        {busy && <span className="delivery-auth-spinner auth-spinner" aria-hidden="true" />}{busy ? progress : 'Đăng nhập'}</button>
      {busy && <p className="delivery-auth-progress" role="status">Vui lòng đợi trong khi xác minh tài khoản.</p>}
    </form>
    {(failure || error) && <p ref={alert} className="delivery-auth-error" role="alert" tabIndex={-1}>{failure || error}</p>}
    {onRetry && <button className="delivery-auth-link auth-retry" type="button" disabled={busy} onClick={() => void action(onRetry)}>Kiểm tra lại quyền</button>}
    <div className="delivery-auth-divider"><span>hoặc đăng nhập với</span></div>
    <div className="delivery-auth-social"><button type="button" disabled={busy} onClick={() => void action(() => onGoogleLogin(remember))}>
      <LoginSocialIcon provider="google" />Google</button><button type="button" disabled={busy} onClick={() => void action(() => onFacebookLogin(remember))}>
      <LoginSocialIcon provider="facebook" />Facebook</button></div>
    <p className="delivery-auth-footer">Bạn chưa có tài khoản? <a href="/register" onClick={event => {
      if (event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); if (!busy) onNavigateRegister() }
    }} aria-disabled={busy}>Đăng ký ngay</a></p>
    {resetOpen && <PasswordResetDialog initialEmail={email} onClose={() => setResetOpen(false)} onSend={onForgotPassword} />}
  </DeliveryAuthLayout>
}
