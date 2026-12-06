import { lazy, Suspense } from 'react'
import { useSearchParams } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { DriverShipments } from './DriverShipments'
import './driver.css'

const DriverMapPage = lazy(() => import('./DriverMapPage'))

export function DriverPlaceholderPage() {
  const { user, loading } = useAuth()
  const [params] = useSearchParams()
  if (loading) return <p role="status">Đang kiểm tra phiên tài xế…</p>
  if (!user || user.role !== 'DRIVER') return <p role="alert">Cần đăng nhập bằng tài khoản Driver.</p>
  const { id: accountId, fullName, email } = user
  if (params.get('view') === 'map') return <Suspense fallback={<p className="driver-dashboard" role="status">Đang mở bản đồ…</p>}>
    <DriverMapPage key={accountId} accountId={accountId} />
  </Suspense>
  const profileName = fullName?.trim() || user.displayName.trim()
  const name = profileName && profileName !== email && profileName !== accountId ? profileName : 'bạn'
  return <div className="driver-dashboard driver-overview">
    <DriverShipments key={accountId} welcomeName={name} />
  </div>
}
