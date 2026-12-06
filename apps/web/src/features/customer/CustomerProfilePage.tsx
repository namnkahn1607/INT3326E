import { useRef, useState, type KeyboardEvent } from 'react'
import { useAuth } from '../auth/useAuth'
import { customerSecurityInfo } from './customer-security'
import { useCustomerProfile, profileDisplayPhone, profilePhoneValue } from './customer-profile-state'
import { CustomerHomeIcon } from './CustomerHomeIcon'
import { CustomerSecurityPanel } from './CustomerSecurityPanel'
import { ShipmentAddressModal } from './ShipmentAddressModal'
import { emptyDefaultAddress } from './customer-address'
import './customer-profile.css'

const tabs = [{ id: 'personal', label: 'Thông tin cá nhân', icon: 'user' }, { id: 'security', label: 'Đổi mật khẩu & Bảo mật', icon: 'lock' }] as const
type Tab = typeof tabs[number]['id']
export function CustomerProfilePage() {
  const { user } = useAuth()
  return <ProfileWorkspace key={user?.id ?? 'signed-out'} />
}
function ProfileWorkspace() {
  const state = useCustomerProfile()
  const { profile, address, identity, draft, loading, loadError } = state
  const [tab, setTab] = useState<Tab>('personal'), [animate, setAnimate] = useState(false)
  const [security] = useState(customerSecurityInfo)
  const fileInput = useRef<HTMLInputElement>(null)
  const initials = (profile?.fullName || 'PF').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase()
  const phoneVerified = !!profile?.phone && !!security.verifiedPhone && profilePhoneValue(profile.phone).replace(/^0/, '84').replace(/^\+/, '') === security.verifiedPhone.replace(/^\+/, '')
  function selectTab(next: Tab, pointer: boolean) { setTab(next); setAnimate(pointer) }
  function tabKeys(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1
      : event.key === 'ArrowRight' || event.key === 'ArrowDown' ? (index + 1) % tabs.length
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? (index + tabs.length - 1) % tabs.length : null
    if (next === null) return
    event.preventDefault(); selectTab(tabs[next].id, false); document.getElementById('profile-tab-' + tabs[next].id)?.focus()
  }
  function input(name: keyof typeof draft, label: string, type = 'text') {
    return <div className="profile-field"><label htmlFor={'profile-' + name}>{label}
      {name === 'phone' && phoneVerified && <span className="profile-verified"><CustomerHomeIcon name="check" />Đã xác thực</span>}</label>
      <input id={'profile-' + name} name={name} type={type} value={draft[name]} disabled={state.busy || loading || !!loadError}
        autoComplete={name === 'fullName' ? 'name' : name === 'phone' ? 'tel' : 'organization'}
        onChange={event => state.edit(name, event.target.value)} aria-invalid={!!state.fields[name]}
        aria-describedby={state.fields[name] ? 'profile-error-' + name : undefined} />
      {state.fields[name] && <p className="profile-field-error" id={'profile-error-' + name}>{state.fields[name]}</p>}
    </div>
  }
  return <div className="customer-profile-workspace" aria-busy={loading}>
    <h1 className="sr-only">Hồ sơ cá nhân</h1>
    <aside className="profile-summary-card">
      <div className="profile-summary-person">
        <div className="profile-avatar-wrap"><div className="profile-avatar" aria-label="Ảnh đại diện">
          {identity.avatarUrl ? <img src={identity.avatarUrl} alt="" /> : <span aria-hidden="true">{initials}</span>}</div>
          <button type="button" className="profile-camera" aria-label="Đổi ảnh đại diện" title="JPG, PNG, WebP · tối đa 2 MB"
            disabled={!profile || state.uploading || state.busy} onClick={() => fileInput.current?.click()}><CustomerHomeIcon name="camera" /></button>
          <input ref={fileInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1}
            aria-label="Chọn ảnh đại diện" onChange={event => { const file = event.target.files?.[0]; event.target.value = ''; void state.changePhoto(file) }} />
        </div>
        <h2>{loading ? 'Đang tải hồ sơ…' : profile?.fullName || 'Tài khoản của bạn'}</h2>
        <p className="profile-summary-email">{profile?.email || '—'}</p><span className="profile-customer-badge">Khách hàng thân thiết</span>
        {profile?.avatarVersion && <button className="profile-remove-photo" type="button" disabled={state.uploading || state.busy} onClick={() => void state.removePhoto()}>Xóa ảnh đại diện</button>}
        {state.uploading && <span role="status" className="profile-photo-progress">Đang cập nhật ảnh…</span>}
      </div>
      <div className="profile-tabs" role="tablist" aria-label="Cài đặt tài khoản">
        {tabs.map((item, index) => <button key={item.id} id={'profile-tab-' + item.id} type="button" role="tab"
          aria-selected={tab === item.id} aria-controls="profile-panel" tabIndex={tab === item.id ? 0 : -1}
          onKeyDown={event => tabKeys(event, index)} onClick={event => selectTab(item.id, event.detail > 0)}>
          <CustomerHomeIcon name={item.icon} /><span>{item.label}</span></button>)}
      </div>
      <div className="profile-account-stats"><span><strong>{profile?.shipmentCount ?? '—'}</strong> Đơn đã gửi</span>
        <span>Tham gia <strong>{profile ? new Date(profile.createdAt).getFullYear() : '—'}</strong></span></div>
    </aside>
    <section id="profile-panel" className={'profile-content-card' + (animate ? ' profile-content-card--animate' : '')}
      key={tab} role="tabpanel" aria-labelledby={'profile-tab-' + tab} tabIndex={0}>
      {loadError ? <div className="profile-load-error" role="alert"><h2>Chưa tải được hồ sơ</h2><p>{loadError}</p>
        <button className="btn btn-outline" type="button" onClick={state.retry}>Thử lại</button></div>
      : tab === 'personal' ? <>
        <div className="profile-section-heading"><h2>Thông tin cá nhân</h2><p>Cập nhật tên hiển thị và thông tin liên hệ của bạn.</p></div>
        <form className="profile-personal-form" onSubmit={event => void state.save(event)} noValidate aria-busy={state.busy}>
          <div className="profile-form-grid">{input('fullName', 'Họ và tên')}{input('phone', 'Số điện thoại', 'tel')}
            <div className="profile-field"><label htmlFor="profile-email">Email</label><div className="profile-locked-input">
              <input id="profile-email" type="email" value={profile?.email ?? ''} readOnly autoComplete="email" /><CustomerHomeIcon name="lock" /></div></div>
            {input('companyName', 'Tên cửa hàng / Công ty')}</div>
          <div className="profile-save-row"><button className="btn btn-primary" type="submit" disabled={!state.dirty || state.busy || state.uploading || loading} aria-busy={state.busy}>
            {state.busy ? 'Đang lưu…' : 'Lưu thay đổi'}</button></div>
        </form>
        <section className="profile-address-section" aria-labelledby="profile-address-title"><div className="profile-address-heading">
          <h2 id="profile-address-title">Địa chỉ lấy hàng mặc định</h2>
          <button type="button" disabled={!profile || state.addressBusy || state.addressLoading || state.addressLoadError} onClick={state.openAddress}>Quản lý địa chỉ<CustomerHomeIcon name="arrow" /></button>
        </div>
          {state.addressLoadError ? <div className="profile-address-preview profile-address-empty"><p role="alert">Chưa tải được địa chỉ lấy hàng.</p>
            <button className="btn btn-outline" type="button" onClick={state.retryAddress}>Tải lại địa chỉ</button></div>
            : state.addressLoading ? <div className="profile-address-preview profile-address-empty" role="status">Đang tải địa chỉ…</div>
            : address ? <div className="profile-address-preview"><div><p className="profile-address-contact">{profile?.fullName}{profile?.phone && <> · {profileDisplayPhone(profile.phone)}</>}
            <span>Mặc định</span></p><p>{[address.details, address.street, address.area].filter(Boolean).join(', ')}</p></div><CustomerHomeIcon name="pin" /></div>
            : <div className="profile-address-preview profile-address-empty"><p>Chưa có địa chỉ lấy hàng mặc định.</p><CustomerHomeIcon name="pin" /></div>}
          {address && !state.addressLoadError && !state.addressLoading && <button className="profile-delete-address" type="button" disabled={state.addressBusy} onClick={() => void state.removeAddress()}>Xóa địa chỉ mặc định</button>}
        </section>
      </> : <CustomerSecurityPanel canChangePassword={security.canChangePassword} emailVerified={security.emailVerified} />}
      {state.error && <p className="profile-feedback is-error" role="alert">{state.error}</p>}
      {state.feedback && <p className="profile-feedback" role="status"><CustomerHomeIcon name="check" />{state.feedback}</p>}
    </section>
    {state.editing && <ShipmentAddressModal kind="pickup" value={address ?? emptyDefaultAddress} onSave={value => void state.saveAddress(value)}
      onClose={state.closeAddress} saving={state.addressBusy} saveError={state.addressError} />}
  </div>
}
