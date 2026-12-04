import { useAuth } from '../auth/useAuth'
import { DriverShipments } from './DriverShipments'
import './driver.css'

export function DriverPlaceholderPage() {
  const { user, loading } = useAuth()
  if (loading) return <p role="status">Đang kiểm tra phiên tài xế…</p>
  if (!user || user.role !== 'DRIVER') return <p role="alert">Cần đăng nhập bằng tài khoản Driver.</p>
  const { id: accountId, fullName, displayName, email } = user
  const name = (fullName || displayName).trim()
  const welcomeName = name && name !== email && name !== accountId ? name : 'bạn'
  return <div className="driver-dashboard driver-overview">
    <DriverShipments key={accountId} welcomeName={welcomeName} />
  </div>
}
