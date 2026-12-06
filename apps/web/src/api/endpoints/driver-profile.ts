import { ApiError, apiClient } from '../client'
import { hasExactKeys, isRecord } from './pagination'

export interface DriverProfileInfo {
  id: string
  fullName: string
  email: string
  phone: string | null
  createdAt: string
}

const invalid = () => new ApiError(0, 'INVALID_RESPONSE')

function parseDriverProfile(value: unknown): DriverProfileInfo {
  if (
    !isRecord(value) ||
    !hasExactKeys(value, ['id', 'fullName', 'email', 'phone', 'createdAt']) ||
    typeof value.id !== 'string' ||
    !value.id.trim() ||
    typeof value.fullName !== 'string' ||
    !value.fullName.trim() ||
    typeof value.email !== 'string' ||
    !(value.phone === null || typeof value.phone === 'string') ||
    typeof value.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(value.createdAt))
  ) {
    throw invalid()
  }
  return {
    id: value.id,
    fullName: value.fullName.trim(),
    email: value.email,
    phone: value.phone === null ? null : value.phone.trim() || null,
    createdAt: value.createdAt,
  }
}

export async function getDriverProfile(signal?: AbortSignal): Promise<DriverProfileInfo> {
  return parseDriverProfile(await apiClient<unknown>('/drivers/me', { signal, expectedStatus: 200 }))
}
