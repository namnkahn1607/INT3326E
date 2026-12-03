import { useOutletContext } from 'react-router'
import deliveryArtwork from '../../assets/delivery-parcels.webp'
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
    <section className="driver-welcome" aria-labelledby="driver-title">
      <div>
        <p className="driver-eyebrow">TỔNG QUAN</p>
        <h1 id="driver-title">Xin chào, {displayName || email || accountId}</h1>
        <p>{email || accountId} · Tài xế</p>
      </div>
      <img className="driver-welcome-art" src={deliveryArtwork} alt="" />
    </section>

    <DriverShipments key={accountId} />
    {gps?.gpsPanel}
  </div>
}
