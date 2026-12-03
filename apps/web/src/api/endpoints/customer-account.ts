import { ApiError, apiClient } from '../client'
import { hasExactKeys, isRecord } from './pagination'
import { isCoordinates } from './shipments'
import type { ShipmentAddressValue } from '../../features/customer/ShipmentAddressModal'

export interface CustomerSettings {
  fullName: string
  email: string
  phone: string | null
  companyName: string | null
  createdAt: string
  shipmentCount: number
  avatarVersion: string | null
}
export type SettingsPatch = Partial<Pick<CustomerSettings, 'fullName' | 'phone' | 'companyName'>>
const invalid = () => new ApiError(0, 'INVALID_RESPONSE')
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function settings(value: unknown): CustomerSettings {
  if (!isRecord(value) || !hasExactKeys(value, ['fullName', 'email', 'phone', 'companyName', 'createdAt', 'shipmentCount', 'avatarVersion']) ||
    typeof value.fullName !== 'string' || typeof value.email !== 'string' ||
    !(value.phone === null || typeof value.phone === 'string') || !(value.companyName === null || typeof value.companyName === 'string') ||
    typeof value.createdAt !== 'string' || !Number.isFinite(Date.parse(value.createdAt)) ||
    !Number.isSafeInteger(value.shipmentCount) || Number(value.shipmentCount) < 0 ||
    !(value.avatarVersion === null || (typeof value.avatarVersion === 'string' && uuid.test(value.avatarVersion)))) throw invalid()
  return value as unknown as CustomerSettings
}
function addressResult(value: unknown): ShipmentAddressValue | null {
  if (!isRecord(value) || !hasExactKeys(value, ['address'])) throw invalid()
  if (value.address === null) return null
  const address = value.address
  if (!isRecord(address) || !hasExactKeys(address, ['street', 'area', 'details', 'point', 'divisions']) ||
    !['street', 'area', 'details'].every(key => typeof address[key] === 'string') || !isCoordinates(address.point)) throw invalid()
  if (address.divisions !== null) {
    const divisions = address.divisions
    if (!isRecord(divisions) || !hasExactKeys(divisions, ['province', 'district', 'ward']) ||
      !['province', 'district', 'ward'].every(key => {
        const part = divisions[key]
        return isRecord(part) && hasExactKeys(part, ['code', 'name']) && Number.isSafeInteger(part.code) && Number(part.code) > 0 && typeof part.name === 'string'
      })) throw invalid()
  }
  return address as unknown as ShipmentAddressValue
}
export async function getCustomerSettings(signal?: AbortSignal) {
  return settings(await apiClient('/customers/me/settings', { signal, expectedStatus: 200 }))
}
export async function updateCustomerSettings(patch: SettingsPatch, signal?: AbortSignal) {
  return settings(await apiClient('/customers/me/settings', { method: 'PATCH', body: JSON.stringify(patch), signal, expectedStatus: 200 }))
}
export async function getCustomerDefaultAddress(signal?: AbortSignal) {
  return addressResult(await apiClient('/customers/me/default-address', { signal, expectedStatus: 200 }))
}
export async function saveCustomerDefaultAddress(address: ShipmentAddressValue, signal?: AbortSignal) {
  const saved = addressResult(await apiClient('/customers/me/default-address', { method: 'PUT', body: JSON.stringify(address), signal, expectedStatus: 200 }))
  if (!saved) throw invalid()
  return saved
}
export async function deleteCustomerDefaultAddress(signal?: AbortSignal) {
  await apiClient('/customers/me/default-address', { method: 'DELETE', signal, expectedStatus: 204, responseType: 'empty' })
}
export async function getCustomerAvatar(signal?: AbortSignal): Promise<Blob> {
  const blob = await apiClient<Blob>('/customers/me/avatar', { signal, expectedStatus: 200, responseType: 'blob' })
  if (blob.type !== 'image/webp' || !blob.size || blob.size > 524288) throw invalid()
  return blob
}
export async function uploadCustomerAvatar(file: File, signal?: AbortSignal): Promise<string> {
  const body = new FormData(); body.set('file', file)
  const value = await apiClient<unknown>('/customers/me/avatar', { method: 'PUT', body, signal, expectedStatus: 200 })
  if (!isRecord(value) || !hasExactKeys(value, ['avatarVersion']) || typeof value.avatarVersion !== 'string' ||
    !uuid.test(value.avatarVersion)) throw invalid()
  return value.avatarVersion
}
export async function deleteCustomerAvatar(signal?: AbortSignal) {
  await apiClient('/customers/me/avatar', { method: 'DELETE', signal, expectedStatus: 204, responseType: 'empty' })
}
