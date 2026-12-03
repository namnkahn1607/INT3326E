import { useRef, useState } from 'react'
import { useNavigate } from 'react-router'
import { Icon } from '../../components/ui/Icon'
import { useAuth } from './useAuth'

export function SessionControls({ iconOnly = false }: { iconOnly?: boolean }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [error, setError] = useState(false)
  const [busy, setBusy] = useState(false)
  const sending = useRef(false)
  const label = busy ? 'Đang đăng xuất…' : 'Đăng xuất'
  return <div className="auth-session">
    <span>{user?.displayName}</span>
    <button type="button" disabled={busy} aria-busy={busy}
      aria-label={iconOnly ? label : undefined} title={iconOnly ? label : undefined} onClick={async () => {
      if (sending.current) return
      sending.current = true; setBusy(true); setError(false)
      try { await logout(); navigate('/login', { replace: true }) }
      catch { setError(true) }
      finally { sending.current = false; setBusy(false) }
    }}>{iconOnly ? <Icon name="logout" /> : label}</button>
    {error && <span role="alert">Không đăng xuất được. Hãy thử lại.</span>}
  </div>
}
