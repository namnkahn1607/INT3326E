import type { ShipmentQuote } from '../../api/endpoints/pricing'
import { shipmentErrorMessage } from './shipment-form'
import './shipment-quote-receipt.css'

const money = (value: number) => new Intl.NumberFormat('vi-VN', { style: 'currency', currency: 'VND', maximumFractionDigits: 0 }).format(value)
const measure = (value: number) => new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 3 }).format(value)
export function ShipmentQuoteReceipt({ quote, loading, error, onRetry }: {
  quote: ShipmentQuote | null; loading: boolean; error: unknown; onRetry: () => void
}) {
  const price = quote?.price
  return <section className="shipment-receipt" aria-label="Biên lai giao hàng" aria-busy={loading}>
    <header className="shipment-receipt-header"><h2>Cước giao hàng</h2><span>Tạm tính</span></header>
    <dl className="shipment-receipt-measures">
      <div><dt>Quãng đường</dt><dd>{price ? measure(price.distanceMeters / 1000) + ' km' : '—'}</dd></div>
      <div><dt>Cân nặng</dt><dd>{price ? measure(price.actualWeightKg) + ' kg' : '—'}</dd></div>
      <div><dt>Kích thước</dt><dd>{price ? [price.dimensionsCm.length, price.dimensionsCm.width, price.dimensionsCm.height].map(measure).join(' × ') + ' cm' : '—'}</dd></div>
      {price && price.chargeableWeightKg > price.actualWeightKg && <div><dt>Cân tính cước</dt><dd>{measure(price.chargeableWeightKg)} kg</dd></div>}
    </dl>
    <dl className="shipment-receipt-fees">
      <div><dt>Cước cơ bản</dt><dd>{price ? money(price.baseFareVnd) : '—'}</dd></div>
      <div><dt>Thêm quãng đường</dt><dd>{price ? money(price.distanceFeeVnd) : '—'}</dd></div>
      <div><dt>Thêm trọng lượng</dt><dd>{price ? money(price.weightFeeVnd) : '—'}</dd></div>
      {!!price?.roundingAdjustmentVnd && <div><dt>Làm tròn</dt><dd>{money(price.roundingAdjustmentVnd)}</dd></div>}
    </dl>
    <div className="shipment-receipt-total"><span>Tổng cước</span><strong>{price ? money(price.totalVnd) : '—'}</strong></div>
    <p className="shipment-receipt-status" role="status" aria-atomic="true">{loading ? 'Đang tính cước…' : price
      ? 'Giá đã cập nhật. Xác nhận bên dưới để gửi đơn.' : error ? '' : 'Nhập đủ thông tin giao nhận và số đo kiện hàng để tự tính cước.'}</p>
    {error != null && <div className="shipment-receipt-error" role="alert"><p>{shipmentErrorMessage(error)}</p>
      <button type="button" className="btn btn-outline" onClick={onRetry}>Tính lại giá</button></div>}
    {quote && <p className="shipment-receipt-expiry">Hiệu lực đến {new Date(quote.expiresAt).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}</p>}
  </section>
}
