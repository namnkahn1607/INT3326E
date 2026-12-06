import { useCallback } from 'react'
import { getShipmentPrice, type ShipmentPrice } from '../../api/endpoints/pricing'
import { useAuth } from '../../features/auth/useAuth'
import { usePolledResource } from '../../hooks/usePolledResource'
import './shipment-pricing.css'

const shippingMoney = (amount: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(amount)
const immutable = () => true
export function PriceBreakdown({ price, showSplit = false, compact = false }: {
  price: ShipmentPrice; showSplit?: boolean; compact?: boolean
}) {
  const distanceKm = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(price.distanceMeters / 1000)
  const details = <dl>
    <div><dt>Tuyến đường bộ</dt><dd>{distanceKm} km</dd></div>
    <div><dt>Cân nặng thực</dt><dd>{price.actualWeightKg} kg</dd></div>
    <div><dt>Kích thước</dt><dd>{price.dimensionsCm.length} × {price.dimensionsCm.width} × {price.dimensionsCm.height} cm</dd></div>
    <div><dt>Cân nặng tính cước</dt><dd>{new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(price.chargeableWeightKg)} kg</dd></div>
    <div><dt>Cước cơ bản</dt><dd>{shippingMoney(price.baseFareVnd)}</dd></div>
    <div><dt>Phần khoảng cách vượt mức</dt><dd>{shippingMoney(price.distanceFeeVnd)}</dd></div>
    <div><dt>Phần trọng lượng vượt mức</dt><dd>{shippingMoney(price.weightFeeVnd)}</dd></div>
    {price.roundingAdjustmentVnd > 0 && <div><dt>Làm tròn cước</dt><dd>{shippingMoney(price.roundingAdjustmentVnd)}</dd></div>}
    {showSplit && <>
      <div className="shipment-price-split"><dt>Phí hệ thống · 20%</dt><dd>{shippingMoney(price.platformFeeVnd)}</dd></div>
      <div><dt>Phần tài xế · 80%</dt><dd><strong>{shippingMoney(price.driverEarningsVnd)}</strong></dd></div>
    </>}
  </dl>

  if (compact && showSplit) {
    return <div className="shipment-price-breakdown shipment-price-breakdown--compact">
      <div className="shipment-price-summary">
        <div>
          <span className="shipment-price-caption">Phần tài xế · 80%</span>
          <strong className="shipment-price-hero">{shippingMoney(price.driverEarningsVnd)}</strong>
        </div>
        <div className="shipment-price-summary-total">
          <span className="shipment-price-caption">Tổng cước đơn</span>
          <strong>{shippingMoney(price.totalVnd)}</strong>
        </div>
      </div>
      <details className="shipment-price-disclosure">
        <summary>Xem chi tiết cách tính cước ({distanceKm} km · {price.actualWeightKg} kg)</summary>
        {details}
      </details>
    </div>
  }

  return <div className="shipment-price-breakdown">
    <div className="shipment-price-total"><span>Cước giao hàng</span><strong>{shippingMoney(price.totalVnd)}</strong></div>
    {details}
  </div>
}
export function ShipmentPriceDetails({ shipmentId, compact = false }: { shipmentId: string; compact?: boolean }) {
  const { user } = useAuth()
  const load = useCallback((signal: AbortSignal) => getShipmentPrice(shipmentId, signal), [shipmentId])
  const state = usePolledResource(load, user?.id ? user.id + ':' + shipmentId : undefined, 60000, immutable)
  if (!user) return null
  if (state.loading) return <p className="shipment-price-note" role="status">Đang tải cước giao hàng…</p>
  if (state.error) return <p className="shipment-price-note" role="alert">Chưa tải được cước. <button type="button" className="btn btn-outline" onClick={state.refresh}>Thử lại giá cước</button></p>
  if (!state.data) return <p className="shipment-price-note">Đơn này chưa có cước đã xác nhận.</p>
  return <section className="shipment-price-card" aria-label="Cước đã xác nhận">
    <PriceBreakdown price={state.data} showSplit={user.role === 'ADMIN' || user.role === 'DRIVER'} compact={compact} />
    <p className="shipment-price-note">Cước đã chốt khi tạo đơn. Chưa có thanh toán hoặc chuyển tiền cho tài xế.</p>
  </section>
}
