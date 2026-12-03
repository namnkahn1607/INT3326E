import { useOutletContext } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { DriverShipments } from './DriverShipments'
import type { DriverGpsOutlet } from './DriverGpsSession'
import './driver.css'

export function DriverPlaceholderPage() {
  const { user, loading } = useAuth()
  const gps = useOutletContext<DriverGpsOutlet | null>()
  if (loading) return <p role="status">Đang kiểm tra phiên tài xế…</p>
  if (!user || user.role !== 'DRIVER') return <p role="alert">Cần đăng nhập bằng tài khoản Driver.</p>
  const { id: accountId, displayName, email } = user
  return <div className="driver-dashboard driver-overview">
    <DriverShipments key={accountId} welcome={{ name: displayName || email || accountId, account: email || accountId }} />
    {gps?.gpsPanel}
  </div>
}
