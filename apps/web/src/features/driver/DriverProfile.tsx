import { useCallback, useEffect, useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { ApiError } from '../../api/client'
import { getDriverAvatar, replaceDriverAvatar } from '../../api/endpoints/driver-avatar'
import { getDriverProfile, type DriverProfileInfo } from '../../api/endpoints/driver-profile'
import { Icon } from '../../components/ui/Icon'
import type { UserProfile } from '../auth/context'
import { SessionControls } from '../auth/SessionControls'
import { DriverAvatarReviewSettings } from '../driver-trust/DriverAvatarReviewSettings'
import { useDriverTrustConfig } from '../driver-trust/useDriverTrust'
import { DriverProfileSecurity } from './DriverProfileSecurity'

function formatDriverPhone(phone: string): string {
  const digits = phone.trim()
  if (/^0\d{9}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`
  if (/^\+84\d{9}$/.test(digits)) return `+84 ${digits.slice(3, 6)} ${digits.slice(6, 9)} ${digits.slice(9)}`
  return digits
}

function formatJoinedDate(iso: string): string | null {
  const timestamp = Date.parse(iso)
  if (!Number.isFinite(timestamp)) return null
  return new Intl.DateTimeFormat('vi-VN', { month: '2-digit', year: 'numeric' }).format(new Date(timestamp))
}

function DriverAvatar({ name, email, uid, photo }: { name: string; email: string; uid: string; photo?: string }) {
  const [imageFailed, setImageFailed] = useState(false)
  if (photo && !imageFailed) {
    return <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setImageFailed(true)} />
  }
  const initials = name
    ? name.split(/\s+/).filter(Boolean).map(part => part[0]).slice(0, 2).join('')
    : Array.from(email.split('@')[0]).slice(0, 2).join('')
  const hash = Array.from(uid).reduce((value, character) => Math.imul(31, value) + character.charCodeAt(0), 0)
  return <span aria-hidden="true" style={{ backgroundColor: `hsl(${Math.abs(hash) % 360} 55% 32%)` }}>
    {initials.toLocaleUpperCase('vi') || 'TX'}
  </span>
}

const avatarTypes = ['image/jpeg', 'image/png', 'image/webp']

export function DriverProfile({ user, dispatchModes }: { user: UserProfile; dispatchModes?: ReactNode }) {
  const trust = useDriverTrustConfig()
  const picker = useRef<HTMLInputElement>(null)
  const avatarRequest = useRef<AbortController | null>(null)
  const savedPhoto = useRef<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [profileState, setProfileState] = useState<{ uid: string; info: DriverProfileInfo | null; done: boolean }>(
    () => ({ uid: user.id, info: null, done: false }),
  )
  const [upload, setUpload] = useState<{ kind: 'uploading' | 'error' | 'success'; message: string } | null>(null)
  const profile = profileState.uid === user.id ? profileState.info : null
  const profileLoading = profileState.uid !== user.id || !profileState.done
  const trimmedDisplay = user.displayName.trim()
  const avatarName = profile?.fullName || user.fullName?.trim() || ''
  const resolvedName = avatarName
    || (trimmedDisplay && trimmedDisplay !== user.email && trimmedDisplay !== user.id ? trimmedDisplay : '')
  const displayEmail = user.email || profile?.email || ''
  const accountName = resolvedName || displayEmail
  const phoneDisplay = profile?.phone ? formatDriverPhone(profile.phone) : null
  const joinedLabel = profile?.createdAt ? formatJoinedDate(profile.createdAt) : null
  const photo = avatarUrl ?? (user.photoURL && /^https:\/\//i.test(user.photoURL) ? user.photoURL : undefined)
  const approvedPhoto = useCallback((blob: Blob) => {
    const url = URL.createObjectURL(blob)
    if (savedPhoto.current) URL.revokeObjectURL(savedPhoto.current)
    savedPhoto.current = url; setAvatarUrl(url)
  }, [])

  useEffect(() => {
    const controller = new AbortController()
    avatarRequest.current = controller
    void getDriverProfile(controller.signal)
      .then(result => {
        if (!controller.signal.aborted) setProfileState({ uid: user.id, info: result, done: true })
      })
      .catch(() => {
        if (!controller.signal.aborted) setProfileState({ uid: user.id, info: null, done: true })
      })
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
  }, [user.id])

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

  return <div className="driver-dashboard driver-profile-page">
    <header className="driver-profile-page-head">
      <h1 className="driver-page-heading">Cài đặt</h1>
      <p className="driver-profile-subtitle">Thông tin tài xế, chế độ nhận đơn và bảo mật tài khoản.</p>
    </header>

    <section id="driver-profile" className="driver-profile" aria-label="Tài khoản tài xế">
      <div className="driver-profile-column">
        <div className="driver-panel driver-profile-summary">
          <div className="driver-profile-hero">
            <div className="driver-profile-identity">
              <div className="driver-profile-photo">
                <DriverAvatar key={photo} name={avatarName} email={displayEmail} uid={user.id} photo={photo} />
              </div>
              <div className="driver-profile-meta">
                <div className="driver-profile-name-row">
                  <h2>{accountName}</h2>
                  <span className="driver-role-badge">Tài xế</span>
                </div>
                <p className="driver-profile-caption">
                  <span className="driver-status-dot" aria-hidden="true" />
                  <span>{joinedLabel ? `Hoạt động · Tham gia ${joinedLabel}` : 'Tài khoản đang hoạt động · Cổng Tài xế'}</span>
                </p>
              </div>
            </div>
          </div>

          <dl className="driver-profile-info-list" aria-label="Thông tin tài xế">
            <div className="driver-profile-info-item">
              <dt><Icon name="user" /> <span>Họ và tên</span></dt>
              <dd className={!resolvedName ? 'is-muted' : undefined}>
                {profileLoading && !resolvedName ? 'Đang tải…' : resolvedName || 'Chưa cập nhật'}
              </dd>
            </div>
            <div className="driver-profile-info-item">
              <dt><Icon name="phone" /> <span>Số điện thoại</span></dt>
              <dd className={!phoneDisplay ? 'is-muted' : undefined}>
                {profileLoading && !phoneDisplay ? 'Đang tải…' : phoneDisplay || 'Chưa cập nhật'}
              </dd>
            </div>
            {resolvedName && displayEmail && (
              <div className="driver-profile-info-item">
                <dt><Icon name="mail" /> <span>Email</span></dt>
                <dd>{displayEmail}</dd>
              </div>
            )}
          </dl>

          <p className="driver-profile-readonly-note">
            <Icon name="shield" />
            <span>Họ tên và số điện thoại do quản trị viên quản lý để đối soát giao nhận.</span>
          </p>
        </div>

        <div className="driver-panel driver-profile-security-card">
          <DriverProfileSecurity driverUid={user.id} />
        </div>
      </div>

      <div className="driver-profile-column">
        {dispatchModes}

        <div className="driver-panel driver-profile-details">
          <input ref={picker} type="file" accept={avatarTypes.join(',')} hidden disabled={trust.enabled !== false} onChange={event => void uploadPhoto(event)} />
          {trust.enabled === false && <div className="driver-profile-upload">
            <div className="driver-profile-upload-head">
              <Icon name="camera" />
              <div className="driver-profile-upload-title">
                <h3>Ảnh đại diện</h3>
                <p>Hiển thị với khách hàng khi nhận và giao đơn</p>
              </div>
            </div>
            <div className="driver-profile-upload-actions">
              <button type="button" className="btn btn-outline" disabled={upload?.kind === 'uploading'} onClick={() => picker.current?.click()}>
                <Icon name="camera" /> Đổi ảnh đại diện
              </button>
              <p>JPG, PNG hoặc WebP · tối đa 2 MB</p>
            </div>
            {upload && <p className="driver-profile-upload-status" role={upload.kind === 'error' ? 'alert' : 'status'}>{upload.message}</p>}
          </div>}
          {trust.enabled === true && <DriverAvatarReviewSettings onApproved={approvedPhoto} />}
          {trust.enabled === null && <p className="driver-profile-loading" role="status">{trust.error || 'Đang kiểm tra quy trình duyệt ảnh…'}</p>}
        </div>

        <div className="driver-panel driver-profile-session-card">
          <div className="driver-profile-session">
            <div className="driver-profile-session-copy">
              <strong>Phiên đăng nhập</strong>
              <p>Đăng xuất khỏi thiết bị này khi kết thúc ca làm việc</p>
            </div>
            <SessionControls showName={false} showIcon />
          </div>
        </div>
      </div>
    </section>
  </div>
}
