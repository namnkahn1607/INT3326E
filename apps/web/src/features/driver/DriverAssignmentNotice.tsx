import { Link } from 'react-router'
import type { DriverAssignment } from '../../api/endpoints/driver-assignments'

export function DriverAssignmentNotice({ notices, dismiss }: {
  notices: DriverAssignment[]
  dismiss: (offerIds: string[]) => void
}) {
  return <div className={notices.length ? 'driver-assignment-notice' : undefined}>
    <p role="status">{notices.length > 0 ? `Bạn có ${notices.length} đơn mới được phân công.` : ''}</p>
    {notices.length > 0 && <>
      <ul aria-label="Đơn mới được phân công">{notices.map(({ offerId, trackingNumber }) => <li key={offerId}>
        <Link to={'/driver?view=pending&trackingNumber=' + trackingNumber} translate="no" onClick={() => dismiss([offerId])}>
          {trackingNumber}
        </Link>
      </li>)}</ul>
      <button type="button" className="btn btn-outline" onClick={() => dismiss(notices.map(item => item.offerId))}>
        Đã xem thông báo
      </button>
    </>}
  </div>
}
