import { isTrackingNumber } from '../../api/endpoints/shipments'

export function customerSearch(value: string) {
  const text = value.trim()
  const code = text.toUpperCase()
  return isTrackingNumber(code) ? { trackingNumber: code, search: '' } : { trackingNumber: '', search: text }
}
