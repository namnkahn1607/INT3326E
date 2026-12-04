import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link, Outlet, useLocation, useOutletContext } from 'react-router'
import { ApiError } from '../api/client'
import { getDriverAvatar, replaceDriverAvatar } from '../api/endpoints/driver-avatar'
import { Icon } from '../components/ui/Icon'
import type { UserProfile } from '../features/auth/context'
import { SessionControls } from '../features/auth/SessionControls'
import { useAuth } from '../features/auth/useAuth'
import { DriverAssignmentNotice } from '../features/driver/DriverAssignmentNotice'
import darkWordmark from '../features/driver/parcelflow-dark.svg'
import lightWordmark from '../features/driver/parcelflow-light.svg'
import type { DriverGpsOutlet } from '../features/driver/DriverGpsSession'
import { DriverAvatarReviewSettings } from '../features/driver-trust/DriverAvatarReviewSettings'
import { useDriverTrustConfig } from '../features/driver-trust/useDriverTrust'
import '../features/driver/driver.css'

const themeChoices = {
  system: { label: 'Hệ thống', icon: 'monitor' },
  light: { label: 'Express · Sáng', icon: 'sun' },
  dark: { label: 'Midnight · Tối', icon: 'moon' },
} as const
type DriverTheme = keyof typeof themeChoices
const themes = Object.keys(themeChoices) as DriverTheme[]
const themeKey = 'parcelflow:driver-theme'

function readTheme(): DriverTheme {
  try {
    const value = localStorage.getItem(themeKey)
    if (value === 'light' || value === 'dark') return value
  } catch { /* The system preference still works without storage. */ }
  return 'system'
}

function DriverAvatar({ user, photo }: { user: UserProfile; photo?: string }) {
  const [imageFailed, setImageFailed] = useState(false)
  if (photo && !imageFailed) {
    return <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
  }
  const initials = user.fullName
    ? user.fullName.split(/\s+/).map(part => part[0]).slice(0, 2).join('')
    : Array.from(user.email.split('@')[0]).slice(0, 2).join('')
  const hash = Array.from(user.id).reduce((value, character) => Math.imul(31, value) + character.charCodeAt(0), 0)
  return <span aria-hidden="true" style={{ backgroundColor: `hsl(${Math.abs(hash) % 360} 55% 32%)` }}>
    {initials.toLocaleUpperCase('vi') || 'TX'}
  </span>
}

const avatarTypes = ['image/jpeg', 'image/png', 'image/webp']

function DriverAccount({ user, theme, changeTheme }: { user: UserProfile; theme: DriverTheme; changeTheme: (value: DriverTheme) => void }) {
  const trust = useDriverTrustConfig()
  const menu = useRef<HTMLDivElement>(null)
  const picker = useRef<HTMLInputElement>(null)
  const avatarRequest = useRef<AbortController | null>(null)
  const savedPhoto = useRef<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [profileOpen, setProfileOpen] = useState(false)
  const [upload, setUpload] = useState<{ kind: 'uploading' | 'error' | 'success'; message: string } | null>(null)
  const accountName = user.fullName || user.email
  const photo = avatarUrl ?? (user.photoURL && /^https:\/\//i.test(user.photoURL) ? user.photoURL : undefined)
  const approvedPhoto = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob)
    if (savedPhoto.current) URL.revokeObjectURL(savedPhoto.current)
    savedPhoto.current = url; setAvatarUrl(url)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    avatarRequest.current = controller
    void getDriverAvatar(controller.signal).then(blob => {
      if (controller.signal.aborted || savedPhoto.current) return
      savedPhoto.current = URL.createObjectURL(blob)
      setAvatarUrl(savedPhoto.current)
    }).catch(() => { /* Keep the Firebase photo or initials when the API has no image. */ })
    return () => {
      controller.abort()
      if (savedPhoto.current) URL.revokeObjectURL(savedPhoto.current)
      savedPhoto.current = null
    }
  }, [])

  async function uploadPhoto(event: ChangeEvent<HTMLInputElement>) {
    const file = event.currentTarget.files?.[0]
    event.currentTarget.value = ''
    const signal = avatarRequest.current?.signal
    if (!file || !signal || signal.aborted || upload?.kind === 'uploading') return
    if (!avatarTypes.includes(file.type)) {
      setUpload({ kind: 'error', message: 'Chọn ảnh JPG, PNG hoặc WebP.' })
      return
    }
    if (!file.size || file.size > 2 * 1024 * 1024) {
      setUpload({ kind: 'error', message: 'Chọn tệp ảnh có dung lượng tối đa 2 MB.' })
      return
    }
    setUpload({ kind: 'uploading', message: 'Đang cập nhật ảnh đại diện…' })
    try {
      const blob = await replaceDriverAvatar(file, signal)
      if (signal.aborted) return
      const next = URL.createObjectURL(blob)
      if (savedPhoto.current) URL.revokeObjectURL(savedPhoto.current)
      savedPhoto.current = next
      setAvatarUrl(next)
      setUpload({ kind: 'success', message: 'Đã cập nhật ảnh đại diện.' })
    } catch (error) {
      if (signal.aborted) return
      const invalid = error instanceof ApiError && [400, 413, 415].includes(error.status)
      setUpload({ kind: 'error', message: invalid
        ? 'Ảnh không hợp lệ. Vui lòng chọn ảnh khác.'
        : 'Chưa cập nhật được ảnh. Vui lòng thử lại.' })
    }
  }

  return <div className="driver-topbar-controls">
    <button type="button" className="driver-icon-control driver-account-trigger"
      popoverTarget="driver-account-menu" aria-label="Tài khoản tài xế" title={accountName}>
      <DriverAvatar key={photo} user={user} photo={photo} />
    </button>
    <div id="driver-account-menu" ref={menu} className="driver-account-menu" popover="auto" role="group" aria-label="Tài khoản tài xế"
      onToggle={event => { if (event.newState === 'closed') setProfileOpen(false) }}>
      <strong className="driver-account-name">{accountName}</strong>
      <button className="driver-profile-toggle" type="button" aria-expanded={profileOpen} aria-controls="driver-profile"
        onClick={() => setProfileOpen(open => !open)}><Icon name="user" /> Profile</button>
      <div id="driver-profile" className="driver-profile" hidden={!profileOpen}>
        <div className="driver-profile-photo"><DriverAvatar key={photo} user={user} photo={photo} /></div>
        <input ref={picker} type="file" accept={avatarTypes.join(',')} hidden disabled={trust.enabled !== false} onChange={event => void uploadPhoto(event)} />
        {trust.enabled === false && <><button type="button" disabled={upload?.kind === 'uploading'} onClick={() => picker.current?.click()}>
          <Icon name="camera" /> Đổi ảnh đại diện
        </button>
        <p>JPG, PNG hoặc WebP · tối đa 2 MB</p>
        {upload && <p role={upload.kind === 'error' ? 'alert' : 'status'}>{upload.message}</p>}</>}
        {trust.enabled === true && profileOpen && <DriverAvatarReviewSettings onApproved={approvedPhoto} />}
        {trust.enabled === null && <p role="status">{trust.error || 'Đang kiểm tra quy trình duyệt ảnh…'}</p>}
      </div>
      <Link className="driver-history-link" to="/driver/history" onClick={() => menu.current?.hidePopover?.()}>
        <Icon name="clock" /> Lịch sử đơn hàng
      </Link>
      <div className="driver-theme-options" role="group" aria-label="Chế độ giao diện">
        <span>Giao diện</span>
        {themes.map(value => {
          const { label, icon } = themeChoices[value]
          return <button key={value} type="button" aria-pressed={theme === value} onClick={() => { changeTheme(value); menu.current?.hidePopover() }}>
            <Icon name={icon} />
            {label}
            {theme === value && <Icon name="check" className="driver-theme-check" />}
          </button>
        })}
      </div>
      <SessionControls showName={false} />
    </div>
  </div>
}

export function DriverLayout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const gps = useOutletContext<DriverGpsOutlet | null>()
  const [theme, setTheme] = useState(readTheme)
  const isOverview = pathname.replace(/\/$/, '') === '/driver'
  const gpsTitle = gps?.gpsChecking ? 'Đang kiểm tra đơn đang giao…'
    : gps?.gpsLocked ? 'GPS bắt buộc khi đang giao hàng'
      : gps?.gpsEnabled ? 'Tắt chia sẻ GPS' : 'Bật chia sẻ GPS'

  function changeTheme(value: DriverTheme) {
    setTheme(value)
    try { localStorage.setItem(themeKey, value) } catch { /* Keep the choice for this visit. */ }
  }

  return (
    <div className="driver-shell" data-theme={theme}>
      <a href="#driver-main" className="ui-skip-link">Đến nội dung chính</a>
      <header className="driver-topbar">
        <div className="driver-topbar-inner">
          <Link to="/driver" className="driver-wordmark">
            <span className="driver-brand-icon"><Icon name="box" /></span>
            <span className="driver-wordmark-text">
              <picture translate="no">
                {theme === 'system' && <source media="(prefers-color-scheme: dark)" srcSet={darkWordmark} />}
                <img src={theme === 'dark' ? darkWordmark : lightWordmark} width={453} height={76} alt="ParcelFlow" />
              </picture>
              <small>CỔNG TÀI XẾ</small>
            </span>
          </Link>
          <div className="driver-topbar-controls">
            {gps && <button type="button" className="driver-icon-control driver-gps-toggle"
              aria-label="Chia sẻ GPS" aria-pressed={gps.gpsEnabled} aria-describedby="driver-gps-status" title={gpsTitle}
              disabled={gps.gpsLocked || gps.gpsChecking} onClick={gps.toggleGps}>
              <Icon name="pin" />
              {gps.gpsLocked && <Icon name="lock" className="driver-gps-lock" />}
            </button>}
            {user && <DriverAccount key={user.id} user={user} theme={theme} changeTheme={changeTheme} />}
          </div>
        </div>
        {gps?.gpsFeedback}
      </header>

      <main id="driver-main" className="driver-main" tabIndex={-1}>
        {user?.role === 'DRIVER' && <DriverAssignmentNotice key={user.id} isOverview={isOverview} />}
        <Outlet context={gps} />
      </main>
    </div>
  )
}
