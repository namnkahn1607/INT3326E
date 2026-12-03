import riderImage from '../../assets/driver-markers/offline.webp'
import './delivery-rider.css'

export function DeliveryRider({ scenery = false }: { scenery?: boolean }) {
  return <div className={'delivery-illustration delivery-photo' + (scenery ? ' delivery-scene' : '')} aria-hidden="true">
    {scenery && <svg className="delivery-route" viewBox="0 0 560 380" fill="none" focusable="false">
      <path d="M38 305h100c35 0 35-75 70-75h132c35 0 35-100 70-100h105" />
      <circle cx="38" cy="305" r="5" /><circle cx="515" cy="130" r="5" />
    </svg>}
    <span className="delivery-photo-shadow" />
    <div className="delivery-photo-motion">
      <img src={riderImage} width="1212" height="1297" alt="" fetchPriority="high" decoding="async" />
    </div>
  </div>
}
