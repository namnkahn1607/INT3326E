import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { navigateAfterLogin } from './auth-navigation'
import { useReducedMotion } from './motion'
import { ROLE_HOME } from './session'
import { useAuth } from './useAuth'
import { LoginScreen, type LoginCredentials } from './LoginScreen'
import { loginError, loginWithProvider, requestPasswordReset, setLoginPersistence } from './login-methods'

export function LoginPage() {
  const { user, loading, error: sessionError, login, refresh } = useAuth()
  const navigate = useNavigate(), location = useLocation(), reduced = useReducedMotion()
  const [phase, setPhase] = useState<'idle' | 'signing' | 'verifying' | 'refreshing'>('idle')
  const attempted = useRef(false), navigated = useRef(false), alive = useRef(true), submitting = useRef(false)
  const busy = loading || phase === 'signing' || phase === 'refreshing' || (phase === 'verifying' && !sessionError && !user)
  useEffect(() => { alive.current = true; return () => { alive.current = false } }, [])
  useEffect(() => {
    if (!user || loading) return
    let active = true
    const home = ROLE_HOME[user.role], from: unknown = location.state?.from
    const target = typeof from === 'string' && (from === home || from.startsWith(home + '/')) ? from : home
    // Only the backend-verified profile can choose a destination, including after a social sign-in.
    queueMicrotask(() => {
      if (!active || navigated.current) return
      navigated.current = true
      navigateAfterLogin(fallback => navigate(target, { replace: true, state: { authArrival: fallback } }), attempted.current && !reduced)
    })
    return () => { active = false }
  }, [user, loading, location.state, navigate, reduced])
  async function authenticate(action: () => Promise<void>, refreshing = false) {
    if (submitting.current || busy || user) return
    submitting.current = true; attempted.current = true; setPhase(refreshing ? 'refreshing' : 'signing')
    try { await action(); if (alive.current) setPhase('verifying') }
    catch (cause) { if (alive.current) setPhase('idle'); throw new Error(loginError(cause), { cause }) }
    finally { submitting.current = false }
  }
  async function onLogin({ email, password, remember }: LoginCredentials) {
    await authenticate(async () => { await setLoginPersistence(remember); await login(email, password) })
  }
  return <LoginScreen isLoading={busy || !!user} error={sessionError}
    progress={phase === 'signing' ? 'Đang đăng nhập…' : 'Đang xác nhận quyền…'}
    registrationCompleted={location.state?.registrationCompleted === true}
    onLogin={onLogin} onGoogleLogin={remember => authenticate(() => loginWithProvider('google', remember))}
    onFacebookLogin={remember => authenticate(() => loginWithProvider('facebook', remember))}
    onForgotPassword={async email => { try { await requestPasswordReset(email) } catch (cause) { throw new Error(loginError(cause), { cause }) } }}
    onNavigateRegister={() => navigate('/register')} onRetry={sessionError ? () => authenticate(refresh, true) : undefined} />
}
