import type { ShipmentAddressValue } from './ShipmentAddressModal'
import type { AdministrativeArea } from './administrative-areas'

export const emptyDefaultAddress: ShipmentAddressValue = { street: '', area: '', details: '', point: null, divisions: null }
export const defaultAddressKey = (userId: string) => 'parcelflow:customer:' + userId + ':default-address'

function isArea(value: unknown): value is AdministrativeArea {
  return !!value && typeof value === 'object' && 'code' in value && 'name' in value &&
    Number.isSafeInteger(value.code) && Number(value.code) > 0 && typeof value.name === 'string' && !!value.name.trim()
}

export function readDefaultAddress(userId?: string): ShipmentAddressValue | null {
  if (!userId) return null
  try {
    const value = JSON.parse(localStorage.getItem(defaultAddressKey(userId)) ?? 'null') as ShipmentAddressValue | null
    if (!value || typeof value.street !== 'string' || typeof value.area !== 'string' || typeof value.details !== 'string' ||
      !value.street.trim() || !value.point || !Number.isFinite(value.point.lat) || !Number.isFinite(value.point.lng) ||
      Math.abs(value.point.lat) > 90 || Math.abs(value.point.lng) > 180) return null
    const divisions = value.divisions && isArea(value.divisions.province) && isArea(value.divisions.district) && isArea(value.divisions.ward)
      ? value.divisions : null
    return { street: value.street, area: value.area, details: value.details, point: value.point, divisions }
  } catch { return null }
}
