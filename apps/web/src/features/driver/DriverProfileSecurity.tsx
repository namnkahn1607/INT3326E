import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Icon } from '../../components/ui/Icon'
import { changeDriverCredential } from './driver-profile-security'

const actions = [
  { kind: 'email', icon: 'mail', label: 'Đổi email', detail: 'Xác nhận qua địa chỉ email mới' },
  { kind: 'password', icon: 'lock', label: 'Đổi mật khẩu', detail: 'Yêu cầu mật khẩu hiện tại' },
] as const

type SecurityAction = typeof actions[number]

export function DriverProfileSecurity({ driverUid }: { driverUid: string }) {
  const heading = useId()
  const [action, setAction] = useState<SecurityAction | null>(null)
  const [notice, setNotice] = useState('')

  return <section className="driver-profile-security" aria-labelledby={heading}>
    <h3 id={heading}><Icon name="shield" /> Bảo mật tài khoản</h3>
    <div className="driver-security-actions">
      {actions.map(item => <button key={item.kind} type="button" className="driver-security-action" aria-haspopup="dialog"
        aria-labelledby={`${heading}-${item.kind}`} aria-describedby={`${heading}-${item.kind}-detail`}
        onClick={event => { event.currentTarget.focus(); setNotice(''); setAction(item) }}>
        <span className="driver-security-icon"><Icon name={item.icon} /></span>
        <span className="driver-security-label">
          <strong id={`${heading}-${item.kind}`}>{item.label}</strong>
          <span id={`${heading}-${item.kind}-detail`}>{item.detail}</span>
        </span>
        <Icon name="chevron" className="driver-security-chevron" />
      </button>)}
    </div>
    {notice && <p className="driver-security-notice" role="status"><Icon name="check" /> <span>{notice}</span></p>}
    {action && <CredentialDialog action={action} driverUid={driverUid} onClose={() => setAction(null)}
      onSuccess={message => { setNotice(message); setAction(null) }} />}
  </section>
}

function CredentialDialog({ action, driverUid, onClose, onSuccess }: {
  action: SecurityAction
  driverUid: string
  onClose: () => void
  onSuccess: (message: string) => void
}) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const password = useRef<HTMLInputElement>(null)
  const confirmation = useRef<HTMLInputElement>(null)
  const pending = useRef(false)
  const mounted = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const isEmail = action.kind === 'email'

  useEffect(() => {
    mounted.current = true
    const element = dialog.current!
    const trigger = document.activeElement
    element.showModal()
    password.current?.focus()
    return () => {
      mounted.current = false
      element.close()
      if (trigger instanceof HTMLElement) trigger.focus()
    }
  }, [])

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending.current) return
    const fields = new FormData(event.currentTarget)
    const current = String(fields.get('currentPassword') ?? '')
    const value = isEmail ? String(fields.get('email') ?? '').trim() : String(fields.get('newPassword') ?? '')
    if (!isEmail && value !== fields.get('confirmation')) {
      setError('Mật khẩu xác nhận chưa khớp.')
      confirmation.current?.focus()
      return
    }
    if (!isEmail && value === current) {
      setError('Mật khẩu mới cần khác mật khẩu hiện tại.')
      return
    }

    pending.current = true
    setBusy(true)
    setError('')
    try {
      await changeDriverCredential(driverUid, current, { kind: action.kind, value })
      if (mounted.current) onSuccess(isEmail
        ? `Đã gửi liên kết đến ${value}. Mở liên kết để xác nhận, sau đó đăng nhập lại bằng email mới.`
        : 'Đã đổi mật khẩu. Hãy dùng mật khẩu mới trong lần đăng nhập tiếp theo.')
    } catch (cause) {
      if (mounted.current) setError(cause instanceof Error ? cause.message : 'Chưa cập nhật được tài khoản. Vui lòng thử lại.')
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return <dialog ref={dialog} className="driver-security-dialog" aria-labelledby={`${id}-title`} aria-describedby={`${id}-description`}
    onCancel={event => { event.preventDefault(); if (!pending.current) onClose() }}>
    <header className="driver-security-dialog-header">
      <span className="driver-security-icon"><Icon name={action.icon} /></span>
      <h2 id={`${id}-title`}>{action.label}</h2>
      <p id={`${id}-description`}>{isEmail
        ? 'Email đăng nhập sẽ đổi sau khi bạn mở liên kết xác nhận gửi đến địa chỉ mới.'
        : 'Xác nhận mật khẩu hiện tại để lưu mật khẩu mới.'}</p>
    </header>
    <form className="driver-security-form" onSubmit={event => void submit(event)} aria-busy={busy}>
      <label>Mật khẩu hiện tại
        <input ref={password} name="currentPassword" type="password" autoComplete="current-password" required readOnly={busy} />
      </label>
      {isEmail ? <label>Email mới
        <input name="email" type="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required readOnly={busy} />
      </label> : <>
        <label>Mật khẩu mới
          <input name="newPassword" type="password" autoComplete="new-password" required readOnly={busy} />
        </label>
        <label>Nhập lại mật khẩu mới
          <input ref={confirmation} name="confirmation" type="password" autoComplete="new-password" required readOnly={busy} />
        </label>
      </>}
      {error && <p className="driver-security-error" role="alert">{error}</p>}
      <div className="driver-security-footer">
        <button type="button" className="btn btn-outline" disabled={busy} onClick={onClose}>Hủy</button>
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {isEmail ? (busy ? 'Đang gửi…' : 'Gửi xác nhận') : (busy ? 'Đang lưu…' : 'Lưu mật khẩu')}
        </button>
      </div>
    </form>
  </dialog>
}
