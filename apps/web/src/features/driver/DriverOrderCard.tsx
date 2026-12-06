import type { ReactNode } from 'react'
import { Icon } from '../../components/ui/Icon'

function splitDropoffAddress(address: string) {
  const comma = address.indexOf(',')
  if (comma <= 0 || comma >= address.length - 1) return { primary: address, secondary: null }
  const primary = address.slice(0, comma).trim()
  const secondary = address.slice(comma + 1).trim()
  return primary && secondary ? { primary, secondary } : { primary: address, secondary: null }
}

export function DriverOrderCard({
  order,
  status,
  tone = 'active',
  pickupLabel = 'Điểm lấy',
  pickupDone = false,
  highlightDropoff = false,
  showStops = true,
  meta,
  children,
}: {
  order: { trackingNumber: string; pickupAddress?: string | null; dropoffAddress?: string | null }
  status: ReactNode
  tone?: 'active' | 'pending' | 'history'
  pickupLabel?: string
  pickupDone?: boolean
  highlightDropoff?: boolean
  showStops?: boolean
  meta?: ReactNode
  children?: ReactNode
}) {
  if (!showStops) {
    return <li className="driver-compact-card" data-tone={tone}>
      <div className="driver-compact-card-main">
        <span className="driver-home-card-icon" aria-hidden="true"><Icon name="box" /></span>
        <div className="driver-compact-card-copy">
          <h3 translate="no">{order.trackingNumber}</h3>
          {meta}
        </div>
      </div>
      <div className="driver-home-card-badges">{status}</div>
    </li>
  }

  const pickupAddress = order.pickupAddress?.trim() || '...'
  const dropoffAddress = order.dropoffAddress?.trim() || '...'
  const dropoff = highlightDropoff ? splitDropoffAddress(dropoffAddress) : null

  return <li className="driver-home-card" data-tone={tone}>
    <div className="driver-home-card-head">
      <div className="driver-home-card-identity">
        <span className="driver-home-card-icon" aria-hidden="true"><Icon name="box" /></span>
        <h3 translate="no">{order.trackingNumber}</h3>
      </div>
      <div className="driver-home-card-badges">{status}</div>
    </div>
    <div className="driver-home-card-body">
      <dl className="driver-home-stops">
        <div className="driver-home-stop" data-stop="pickup" data-done={pickupDone || undefined}>
          <span className="driver-home-stop-icon" aria-hidden="true">
            <Icon name={pickupDone ? 'check' : 'box'} />
          </span>
          <dt>{pickupLabel}</dt>
          <dd className="driver-card-address" title={pickupAddress}>{pickupAddress}</dd>
        </div>
        <div className="driver-home-stop" data-stop="dropoff">
          <span className="driver-home-stop-icon" aria-hidden="true">
            <Icon name="pin" />
          </span>
          <dt>Điểm giao</dt>
          {dropoff ? <dd className="driver-card-address driver-home-dropoff" title={dropoffAddress}>
            <strong className="driver-home-dropoff-primary">{dropoff.primary}</strong>
            {dropoff.secondary && <span className="driver-home-dropoff-secondary">{dropoff.secondary}</span>}
          </dd> : <dd className="driver-card-address" title={dropoffAddress}>{dropoffAddress}</dd>}
        </div>
      </dl>
      {children && <div className="driver-home-card-side">{children}</div>}
    </div>
  </li>
}
