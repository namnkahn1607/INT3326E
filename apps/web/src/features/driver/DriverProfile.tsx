import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react'
import { Link } from 'react-router'
import { ApiError } from '../../api/client'
import { getDriverAvatar, replaceDriverAvatar } from '../../api/endpoints/driver-avatar'
import { Icon } from '../../components/ui/Icon'
import type { UserProfile } from '../auth/context'
import { SessionControls } from '../auth/SessionControls'
import { DriverAvatarReviewSettings } from '../driver-trust/DriverAvatarReviewSettings'
import { useDriverTrustConfig } from '../driver-trust/useDriverTrust'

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

export function DriverProfile({ user }: { user: UserProfile }) {
  const trust = useDriverTrustConfig()
  const picker = useRef<HTMLInputElement>(null)
  const avatarRequest = useRef<AbortController | null>(null)
  const savedPhoto = useRef<string | null>(null)
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)
  const [upload, setUpload] = useState<{ kind: 'uploading' | 'error' | 'success'; message: string } | null>(null)
  const accountName = user.fullName || user.displayName || user.email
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

  return <div className="driver-dashboard">
    <h1 className="driver-page-heading">Hồ sơ</h1>
    <section id="driver-profile" className="driver-panel driver-profile" aria-label="Tài khoản tài xế">
      <div className="driver-profile-identity">
        <div className="driver-profile-photo"><DriverAvatar key={photo} user={user} photo={photo} /></div>
        <div><h2>{accountName}</h2>{user.email !== accountName && <p>{user.email}</p>}</div>
      </div>
      <input ref={picker} type="file" accept={avatarTypes.join(',')} hidden disabled={trust.enabled !== false} onChange={event => void uploadPhoto(event)} />
      {trust.enabled === false && <div className="driver-profile-upload">
        <button type="button" className="btn btn-outline" disabled={upload?.kind === 'uploading'} onClick={() => picker.current?.click()}>
          <Icon name="camera" /> Đổi ảnh đại diện
        </button>
        <p>JPG, PNG hoặc WebP · tối đa 2 MB</p>
        {upload && <p role={upload.kind === 'error' ? 'alert' : 'status'}>{upload.message}</p>}
      </div>}
      {trust.enabled === true && <DriverAvatarReviewSettings onApproved={approvedPhoto} />}
      {trust.enabled === null && <p role="status">{trust.error || 'Đang kiểm tra quy trình duyệt ảnh…'}</p>}
      <Link to="/driver?view=history" className="btn btn-outline"><Icon name="clock" /> Lịch sử đơn hàng</Link>
      <SessionControls showName={false} />
    </section>
  </div>
}
