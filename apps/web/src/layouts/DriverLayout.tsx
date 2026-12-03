import { useRef, useState } from 'react'
import { Link, Outlet, useLocation, useOutletContext } from 'react-router'
import { Icon } from '../components/ui/Icon'
import type { UserProfile } from '../features/auth/context'
import { SessionControls } from '../features/auth/SessionControls'
import { useAuth } from '../features/auth/useAuth'
import { DriverAssignmentNotice } from '../features/driver/DriverAssignmentNotice'
import darkWordmark from '../features/driver/parcelflow-dark.svg'
import lightWordmark from '../features/driver/parcelflow-light.svg'
import type { DriverGpsOutlet } from '../features/driver/DriverGpsSession'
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

function DriverAvatar({ user }: { user: UserProfile }) {
  const [imageFailed, setImageFailed] = useState(false)
  if (user.photoURL && /^https:\/\//i.test(user.photoURL) && !imageFailed) {
    return <img src={user.photoURL} alt="" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
  }
  const initials = user.fullName
    ? user.fullName.split(/\s+/).map(part => part[0]).slice(0, 2).join('')
    : Array.from(user.email.split('@')[0]).slice(0, 2).join('')
  const hash = Array.from(user.id).reduce((value, character) => Math.imul(31, value) + character.charCodeAt(0), 0)
  return <span aria-hidden="true" style={{ backgroundColor: `hsl(${Math.abs(hash) % 360} 55% 32%)` }}>
    {initials.toLocaleUpperCase('vi') || 'TX'}
  </span>
}

export function DriverLayout() {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const gps = useOutletContext<DriverGpsOutlet | null>()
  const [theme, setTheme] = useState(readTheme)
  const accountMenu = useRef<HTMLDivElement>(null)
  const isOverview = pathname.replace(/\/$/, '') === '/driver'
  const gpsTitle = gps?.gpsChecking ? 'Đang kiểm tra đơn đang giao…'
    : gps?.gpsLocked ? 'GPS bắt buộc khi đang giao hàng'
      : gps?.gpsEnabled ? 'Tắt chia sẻ GPS' : 'Bật chia sẻ GPS'
  const accountName = user?.fullName || user?.email || 'Tài xế'

  function changeTheme(value: DriverTheme) {
    setTheme(value)
    try { localStorage.setItem(themeKey, value) } catch { /* Keep the choice for this visit. */ }
    accountMenu.current?.hidePopover()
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
            {user && <div className="driver-topbar-controls" key={user.id}>
              <button type="button" className="driver-icon-control driver-account-trigger"
                popoverTarget="driver-account-menu" aria-label="Tài khoản tài xế" title={accountName}>
                <DriverAvatar key={user.photoURL} user={user} />
              </button>
              <div id="driver-account-menu" ref={accountMenu} className="driver-account-menu"
                popover="auto" role="group" aria-label="Tài khoản tài xế">
                <strong className="driver-account-name">{accountName}</strong>
                <div className="driver-theme-options" role="group" aria-label="Chế độ giao diện">
                  <span>Giao diện</span>
                  {themes.map(value => {
                    const { label, icon } = themeChoices[value]
                    return <button key={value} type="button" aria-pressed={theme === value} onClick={() => changeTheme(value)}>
                      <Icon name={icon} />
                      {label}
                      {theme === value && <Icon name="check" className="driver-theme-check" />}
                    </button>
                  })}
                </div>
                <SessionControls showName={false} />
              </div>
            </div>}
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
