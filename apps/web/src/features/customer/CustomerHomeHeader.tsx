import { NavLink, useLocation } from 'react-router'
import { useEffect, useRef } from 'react'
import { Icon } from '../../components/ui/Icon'
import { useAuth } from '../auth/useAuth'
import { SessionControls } from '../auth/SessionControls'
import { useCustomerNotifications } from './customer-notifications'
import { useCustomerIdentity } from './customer-identity'
import './customer-home.css'

const items = [
  { path: '/customer', label: 'Tổng quan', end: true },
  { path: '/customer/shipments', label: 'Đơn hàng', end: false },
  { path: '/customer/notifications', label: 'Thông báo', end: false },
] as const

export function CustomerHomeHeader() {
  const { user } = useAuth()
  const identity = useCustomerIdentity()
  const isProfile = useLocation().pathname === '/customer/profile'
  const { unreadCount } = useCustomerNotifications()
  const account = useRef<HTMLDetailsElement>(null)
  const accountName = identity.fullName || user?.fullName || user?.displayName || 'Tài khoản'
  const initials = accountName.split(/[\s@]+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  function closeAccount() { account.current?.removeAttribute('open') }
  useEffect(() => {
    function outside(event: PointerEvent) {
      if (event.target instanceof Node && !account.current?.contains(event.target)) closeAccount()
    }
    function focusOutside(event: FocusEvent) {
      if (event.target instanceof Node && !account.current?.contains(event.target)) closeAccount()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', focusOutside)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('focusin', focusOutside) }
  }, [])
  return <header className="customer-top-nav pf-home-header">
    <div className="customer-top-nav-inner">
      <NavLink to="/customer" className="dashboard-brand" aria-label="ParcelFlow — Tổng quan" translate="no" onClick={closeAccount}>
        <Icon name="box" /><span>ParcelFlow<span className="dashboard-brand-dot">.</span></span>
      </NavLink>
      <nav className="pf-home-nav" aria-label="Điều hướng khách hàng">
        {items.map(item => <NavLink key={item.path} to={item.path} end={item.end} onClick={closeAccount}>{item.label}
          {item.path === '/customer/notifications' && unreadCount !== null && unreadCount > 0 &&
            <span className="customer-unread-badge" aria-label={unreadCount > 99 ? 'Hơn 99 thông báo chưa đọc' : `${unreadCount} thông báo chưa đọc`}>{unreadCount > 99 ? '99+' : unreadCount}</span>}
        </NavLink>)}
      </nav>
      <div className="pf-home-header-actions">
        <NavLink to="/customer/create" className="pf-primary-button pf-header-send" onClick={closeAccount}><span aria-hidden="true">+</span>Tạo đơn mới</NavLink>
        <details ref={account} className="customer-account-menu" onKeyDown={event => {
          if (event.key === 'Escape') { closeAccount(); account.current?.querySelector('summary')?.focus() }
        }}>
          <summary aria-label="Tài khoản" title={accountName}><span className={'customer-account-avatar' + (isProfile ? ' is-active' : '')} aria-hidden="true">{identity.avatarUrl ? <img src={identity.avatarUrl} alt="" /> : initials}</span><span className="customer-account-chevron" aria-hidden="true">▾</span></summary>
          <div className="customer-account-panel"><strong>{accountName}</strong>
            <NavLink to="/customer/profile" onClick={closeAccount}>Hồ sơ cá nhân</NavLink>
            <NavLink to="/customer/addresses" onClick={closeAccount}>Sổ địa chỉ mặc định</NavLink>
            <SessionControls />
          </div>
        </details>
      </div>
    </div>
  </header>
}
