export function AuthInputIcon({ name }: { name: 'mail' | 'lock' | 'user' | 'phone' }) {
  return <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === 'mail' ? <><rect x="3" y="5" width="18" height="14" rx="3" /><path d="m4 7 8 6 8-6" /></>
      : name === 'lock' ? <><rect x="5" y="10" width="14" height="11" rx="3" /><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3" /></>
      : name === 'user' ? <><circle cx="12" cy="7" r="4" /><path d="M4 21v-2a8 8 0 0 1 16 0v2" /></>
      : <><path d="M6 3h4l2 5-3 2a15 15 0 0 0 5 5l2-3 5 2v4a3 3 0 0 1-3 3C9 21 3 15 3 6a3 3 0 0 1 3-3Z" /></>}
  </svg>
}
export function PasswordVisibility({ visible, onToggle, controls, label = 'mật khẩu', disabled = false }: {
  visible: boolean; onToggle: () => void; controls: string; label?: string; disabled?: boolean
}) {
  return <button type="button" className="delivery-auth-eye" aria-label={(visible ? 'Ẩn ' : 'Hiện ') + label}
    aria-pressed={visible} aria-controls={controls} onClick={onToggle} disabled={disabled}>
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" aria-hidden="true">
      <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" />{!visible && <path d="m3 3 18 18" />}
    </svg></button>
}
