import { useEffect, useRef, type TouchEvent } from 'react'
import { Link, Outlet, useLocation, useNavigate, useOutletContext } from 'react-router'
import { Icon } from '../components/ui/Icon'
import type { UserProfile } from '../features/auth/context'
import { useAuth } from '../features/auth/useAuth'
import { DriverAssignmentNotice } from '../features/driver/DriverAssignmentNotice'
import { DriverDispatchMenu } from '../features/driver/DriverDispatchMenu'
import darkWordmark from '../features/driver/parcelflow-dark.svg'
import lightWordmark from '../features/driver/parcelflow-light.svg'
import { DriverDispatchModes } from '../features/driver/DriverDispatchModes'
import type { DriverGpsOutlet } from '../features/driver/DriverGpsSession'
import { DriverPendingStats } from '../features/driver/DriverPendingStats'
import { DriverProfile } from '../features/driver/DriverProfile'
import { useDriverAssignmentNotices } from '../features/driver/useDriverAssignmentNotices'
import { useDriverDispatchModes } from '../features/driver/useDriverDispatchModes'
import wordmark from '../features/driver/parcelflow-light.svg'
import '../features/driver/driver.css'

const homeTab = { view: 'active', label: 'Trang chủ', icon: 'home', to: '/driver' } as const
const tabs = [
  { view: 'history', label: 'Lịch sử', icon: 'clock', to: '/driver?view=history' },
  { view: 'pending', label: 'Đơn mới', icon: 'box', to: '/driver?view=pending' },
  homeTab,
  { view: 'map', label: 'Bản đồ', icon: 'map', to: '/driver?view=map' },
  { view: 'profile', label: 'Cài đặt', icon: 'settings', to: '/driver?view=profile' },
] as const

export function DriverLayout() {
  const { user } = useAuth()
  return <DriverLayoutContent key={user?.role === 'DRIVER' ? user.id : undefined} user={user} />
}

function DriverLayoutContent({ user }: { user: UserProfile | null }) {
  const { pathname, search } = useLocation()
  const navigate = useNavigate()
  const gps = useOutletContext<DriverGpsOutlet | null>()
  const dispatch = useDriverDispatchModes(user?.role === 'DRIVER' ? gps?.gpsEnabled : undefined)
  const touch = useRef<{ x: number; y: number } | null>(null)
  const isOverview = pathname.replace(/\/$/, '') === '/driver'
  const view = new URLSearchParams(search).get('view')
  const tab = tabs.find(item => item.view === view) ?? homeTab
  const pending = isOverview && tab.view === 'pending'
  const { pendingCount, pendingStatCount, notices, dismiss } = useDriverAssignmentNotices(user?.role === 'DRIVER', isOverview)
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
      event.target.closest('a, button, input, select, textarea, label, summary, iframe, dialog, [contenteditable], [data-map-gestures]')) return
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
      <nav className="driver-navigation" aria-label="Cổng tài xế">
        {tabs.map(item => {
          const showCount = item.view === 'pending' && pendingCount > 0
          return <Link key={item.view} to={item.to} aria-current={isOverview && item === tab ? 'page' : undefined}
            aria-describedby={showCount ? 'driver-pending-count' : undefined}>
            <Icon name={item.icon} /><span>{item.label}</span>
            {showCount && <span className="driver-navigation-badge" aria-hidden="true">{pendingCount}</span>}
          </Link>
        })}
      </nav>
      {pendingCount > 0 && <span id="driver-pending-count" hidden>{pendingCount} đơn chờ phản hồi</span>}
      {gps && <button type="button" className="driver-gps-toggle" aria-label="Chia sẻ GPS"
        aria-pressed={gps.gpsEnabled} aria-describedby="driver-gps-status" title={gpsTitle}
        disabled={gps.gpsLocked || gps.gpsChecking} onClick={gps.toggleGps}>
        <Icon name="pin" />
        <span>{gps.gpsChecking ? 'Đang kiểm tra GPS' : gps.gpsEnabled ? 'GPS đang bật' : 'Bật GPS'}</span>
        {gps.gpsLocked ? <Icon name="lock" className="driver-gps-lock" /> : <span className="driver-gps-indicator" aria-hidden="true" />}
      </button>}
      {gps && user && <DriverDispatchMenu key={`dispatch-${user.id}`} sharingLocation={gps.gpsSharing} />}
    </header>

    <main id="driver-main" className="driver-main" tabIndex={-1} data-swipe={isOverview || undefined}
      onTouchStart={startSwipe} onTouchEnd={endSwipe} onTouchCancel={() => { touch.current = null }}>
      {gps?.gpsFeedback}
      {user?.role === 'DRIVER' && <DriverAssignmentNotice notices={notices} dismiss={dismiss} />}
      {pending && <h1 id="driver-shipments-title" className="driver-page-heading driver-assigned-heading">{tab.label}</h1>}
      {pending && <DriverPendingStats count={pendingStatCount} />}
      {isOverview && view === 'profile' && user
        ? <DriverProfile key={user.id} user={user}
          dispatchModes={dispatch.sharingLocation !== undefined && <DriverDispatchModes dispatch={dispatch} />} />
        : <Outlet context={gps} />}
    </main>
  </div>
}
