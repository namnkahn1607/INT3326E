import type { ReactNode } from 'react'

export function DriverOrderCard({ order, status, showStops = true, children }: {
  order: { trackingNumber: string; pickupAddress?: string | null; dropoffAddress?: string | null }
  status: ReactNode
  showStops?: boolean
  children?: ReactNode
}) {
  const pickupAddress = order.pickupAddress?.trim() || '...'
  const dropoffAddress = order.dropoffAddress?.trim() || '...'
  return <li>
    <div className="driver-card-heading">
      <h3 translate="no">{order.trackingNumber}</h3>{status}
    </div>
    {showStops && <dl className="driver-stops">
      <div><dt>Lấy hàng</dt><dd className="driver-card-address" title={pickupAddress}>{pickupAddress}</dd></div>
      <div><dt>Giao hàng</dt><dd className="driver-card-address" title={dropoffAddress}>{dropoffAddress}</dd></div>
    </dl>}
    {children && <div className="driver-card-foot">{children}</div>}
  </li>
}
