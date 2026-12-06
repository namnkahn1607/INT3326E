import { ApiError, apiClient } from '../client'

function validatedAvatar(blob: Blob): Blob {
  if (blob.type !== 'image/webp' || !blob.size || blob.size > 512 * 1024) throw new ApiError(0, 'INVALID_RESPONSE')
  return blob
}

const path = '/drivers/me/avatar'

export async function getDriverAvatar(signal: AbortSignal): Promise<Blob> {
  return validatedAvatar(await apiClient<Blob>(path, { signal, expectedStatus: 200, responseType: 'blob' }))
}

export async function replaceDriverAvatar(file: File, signal: AbortSignal): Promise<Blob> {
  const body = new FormData()
  body.set('file', file)
  return validatedAvatar(await apiClient<Blob>(path, { method: 'PUT', body, signal, expectedStatus: 200, responseType: 'blob' }))
}
