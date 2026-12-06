import { useEffect, useState, type ReactNode } from 'react'
import { useLocation } from 'react-router'
import { AuthLoading } from './AuthLoading'
import { useAuth } from './useAuth'
import './auth.css'

export function StartupExperience({ children }: { children: ReactNode }) {
  const { loading } = useAuth()
  const location = useLocation()
  const [initializing, setInitializing] = useState(loading)
  useEffect(() => {
    if (loading || !initializing) return
    let active = true
    queueMicrotask(() => { if (active) setInitializing(false) })
    return () => { active = false }
  }, [initializing, loading])
  const checking = initializing && loading
  return <div className={'app-experience' + (location.pathname.startsWith('/driver') ? '' : ' pf-dark')}
    data-theme={['/login', '/register'].includes(location.pathname) || checking ? 'light' : undefined}
    data-stage={checking ? 'checking' : 'ready'}>
    {checking ? <AuthLoading /> : <div className={location.state?.authArrival ? 'auth-arrival' : undefined}>{children}</div>}
  </div>
}
