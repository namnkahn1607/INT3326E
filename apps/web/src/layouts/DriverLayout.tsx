import { useEffect, useRef, type TouchEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import { Icon } from '../components/ui/Icon'
import { useAuth } from '../features/auth/useAuth'
import { DriverAssignmentNotice } from '../features/driver/DriverAssignmentNotice'
import { DriverDispatchModes } from '../features/driver/DriverDispatchModes'
import type { DriverGpsOutlet } from '../features/driver/DriverGpsSession'
import { DriverProfile } from '../features/driver/DriverProfile'
import wordmark from '../features/driver/parcelflow-light.svg'
import '../features/driver/driver.css'

const tabs = [
  { view: 'reserved-first', label: 'Mục 1', icon: 'grid', to: '/driver?view=reserved-first' },
  { view: 'pending', label: 'Đơn được gán', icon: 'box', to: '/driver?view=pending' },
  { view: 'active', label: 'Trang chủ', icon: 'home', to: '/driver' },
  { view: 'reserved-fourth', label: 'Mục 4', icon: 'grid', to: '/driver?view=reserved-fourth' },
  { view: 'profile', label: 'Hồ sơ', icon: 'user', to: '/driver?view=profile' },
] as const

export function DriverLayout() {
  const { user } = useAuth()
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const gps = useOutletContext<DriverGpsOutlet | null>()
  const touch = useRef<{ x: number; y: number } | null>(null)
  const isOverview = pathname.replace(/\/$/, '') === '/driver'
  const view = new URLSearchParams(search).get('view')
  const tab = tabs.find(item => item.view === (view === 'history' ? 'profile' : view)) ?? tabs[2]
  const reserved = isOverview && (tab.view === 'reserved-first' || tab.view === 'reserved-fourth')
  const pending = isOverview && tab.view === 'pending'
  const gpsTitle = gps?.gpsChecking ? 'Đang kiểm tra đơn đang giao…'
    : gps?.gpsLocked ? 'GPS bắt buộc khi đang giao hàng'
      : gps?.gpsEnabled ? 'Tắt chia sẻ GPS' : 'Bật chia sẻ GPS'

  useEffect(() => {
    if (window.scrollY > 0) window.scrollTo(0, 0)
  }, [pathname, view])

  function startSwipe(event: TouchEvent<HTMLElement>) {
    touch.current = null
    if (!isOverview || window.innerWidth >= 768 || event.touches.length !== 1) return
    if (event.target instanceof Element &&
      event.target.closest('a, button, input, select, textarea, label, summary, iframe, [contenteditable], [data-map-gestures]')) return
    const { clientX: x, clientY: y } = event.touches[0]
    if (x > 20 && x < window.innerWidth - 20) touch.current = { x, y }
  }

  function endSwipe(event: TouchEvent<HTMLElement>) {
    const start = touch.current
    touch.current = null
    if (!start || event.touches.length || !event.changedTouches.length) return
    const { clientX, clientY } = event.changedTouches[0]
    const xDistance = clientX - start.x
    if (Math.abs(xDistance) < 65 || Math.abs(xDistance) < Math.abs(clientY - start.y) * 1.5) return
    const next = tabs[tabs.indexOf(tab) + (xDistance < 0 ? 1 : -1)]
    if (next) void navigate(next.to)
  }

  return <div className="driver-shell">
    <a href="#driver-main" className="ui-skip-link">Đến nội dung chính</a>
    <header className="driver-topbar">
      <Link to="/driver" className="driver-wordmark">
        <span className="driver-brand-icon"><Icon name="box" /></span>
        <span className="driver-wordmark-text">
          <img src={wordmark} width={453} height={76} alt="ParcelFlow" translate="no" />
          <small>CỔNG TÀI XẾ</small>
        </span>
      </Link>
      <div className="driver-dock">
        <nav className="driver-navigation" aria-label="Cổng tài xế">
          {tabs.map(item => <Link key={item.view} to={item.to} aria-current={isOverview && item === tab ? 'page' : undefined}>
            <Icon name={item.icon} /><span>{item.label}</span>
          </Link>)}
        </nav>
        {gps && <button type="button" className="driver-gps-toggle" aria-label="Chia sẻ GPS"
          aria-pressed={gps.gpsEnabled} aria-describedby="driver-gps-status" title={gpsTitle}
          disabled={gps.gpsLocked || gps.gpsChecking} onClick={gps.toggleGps}>
          <Icon name="pin" />
          <span>{gps.gpsChecking ? 'Đang kiểm tra GPS' : gps.gpsEnabled ? 'GPS đang bật' : 'Bật GPS'}</span>
          {gps.gpsLocked ? <Icon name="lock" className="driver-gps-lock" /> : <span className="driver-gps-indicator" aria-hidden="true" />}
        </button>}
      </div>
    </header>

    <main id="driver-main" className="driver-main" tabIndex={-1} data-swipe={isOverview || undefined}
      onTouchStart={startSwipe} onTouchEnd={endSwipe} onTouchCancel={() => { touch.current = null }}>
      {gps?.gpsFeedback}
      {user?.role === 'DRIVER' && <DriverAssignmentNotice key={`notices:${user.id}`} isOverview={isOverview} />}
      {pending && <h1 className="driver-page-heading driver-assigned-heading">Đơn được gán</h1>}
      {gps && user?.role === 'DRIVER' && <DriverDispatchModes key={`dispatch:${user.id}`} sharingLocation={gps.gpsEnabled} visible={pending} />}
      {reserved ? <div className="driver-dashboard">
        <h1 className="driver-page-heading">{tab.label}</h1>
        <section className="driver-panel driver-reserved" aria-label={tab.label}>
          <span className="driver-glyph"><Icon name={tab.icon} /></span>
          <p>Mục này đang để dành.</p>
        </section>
      </div> : isOverview && view === 'profile' && user ? <DriverProfile key={user.id} user={user} /> : <Outlet context={gps} />}
    </main>
  </div>
}
