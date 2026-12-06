import { ApiError, apiClient } from '../../api/client'
import { clearDriverSessionOwner, setDriverSessionOwner } from './driver-session-state'

const sessionEndpoint = '/auth/driver-session'
type Response = { enforced: false } | { enforced: true; expiresAt: string }
export type DriverSession = {
  uid: string
  renew(jwt: string): Promise<void>
  release(): Promise<void>
  dispose(): void
}
const key = (uid: string) => `parcelflow:driver-session:${uid}`
function stored(uid: string) { try { return sessionStorage.getItem(key(uid)) } catch { return null } }
function persist(uid: string, secret: string | null) {
  try { if (secret) sessionStorage.setItem(key(uid), secret); else sessionStorage.removeItem(key(uid)) } catch { /* Memory-only ownership still expires safely. */ }
}
function secret() { return [...crypto.getRandomValues(new Uint8Array(32))].map(b => b.toString(16).padStart(2, '0')).join('') }
async function tabLock(uid: string): Promise<() => void> {
  if (!navigator.locks) return () => {}
  return new Promise((resolve, reject) => {
    void navigator.locks.request('parcelflow-driver:' + uid, { ifAvailable: true }, lock => {
      if (!lock) { reject(new ApiError(409, 'DRIVER_SESSION_ACTIVE')); return }
      return new Promise<void>(release => resolve(release))
    }).catch(reject)
  })
}
function validate(value: unknown): Response {
  if (!value || typeof value !== 'object') throw new ApiError(0, 'INVALID_RESPONSE')
  const response = value as Record<string, unknown>
  if (response.enforced === false && Object.keys(response).length === 1) return { enforced: false }
  if (response.enforced === true && typeof response.expiresAt === 'string' && Number.isFinite(Date.parse(response.expiresAt)) && Object.keys(response).length === 2) {
    return { enforced: true, expiresAt: response.expiresAt }
  }
  throw new ApiError(0, 'INVALID_RESPONSE')
}

function isMissingSessionRoute(error: unknown) {
  return error instanceof ApiError && error.status === 404 && error.code === 'RESOURCE_NOT_FOUND'
}

async function confirmsLegacyApi(error: unknown, token: string) {
  if (isMissingSessionRoute(error)) return true
  if (!(error instanceof ApiError) || error.code !== 'NETWORK_ERROR') return false

  // Older APIs reject X-Driver-Session in CORS. Ask the same route with only Firebase auth.
  try { await apiClient(sessionEndpoint, { method: 'POST', token }) }
  catch (probeError) { return isMissingSessionRoute(probeError) }
  return false
}

export async function claimDriverSession(uid: string, initialJwt: string): Promise<DriverSession | null> {
  const unlock = await tabLock(uid)
  // Web Locks prevents duplicated tabs from reusing cloned sessionStorage credentials.
  // Without Web Locks use a fresh credential; reload recovery then waits for server expiry.
  const previous = navigator.locks ? stored(uid) : null
  const credential = previous && /^[a-f0-9]{64}$/.test(previous) ? previous : secret()
  persist(uid, credential)
  let jwt = initialJwt, disposed = false
  const headers = { 'X-Driver-Session': credential }
  const dispose = () => { if (!disposed) { disposed = true; clearDriverSessionOwner(credential); unlock() } }
  try {
    const result = validate(await apiClient(sessionEndpoint, { method: 'POST', token: jwt, headers, expectedStatus: 200 }))
    if (result.enforced) setDriverSessionOwner({ uid, jwt, secret: credential })
    else unlock()
    return {
      uid,
      renew: async nextJwt => {
        if (disposed) throw new ApiError(401, 'DRIVER_SESSION_EXPIRED')
        jwt = nextJwt
        const renewed = validate(await apiClient(sessionEndpoint, { method: 'PATCH', token: jwt, headers, expectedStatus: 200 }))
        if (!disposed && renewed.enforced) setDriverSessionOwner({ uid, jwt, secret: credential })
      },
      release: async () => {
        dispose()
        if (stored(uid) === credential) persist(uid, null)
        await apiClient(sessionEndpoint, { method: 'DELETE', token: jwt, headers, expectedStatus: 204, responseType: 'empty', timeoutMs: 5000 })
      },
      dispose,
    }
  } catch (error) {
    const legacy = await confirmsLegacyApi(error, jwt)
    dispose()
    if ((legacy || (error instanceof ApiError && error.status === 409)) && stored(uid) === credential) persist(uid, null)
    if (legacy) return null
    throw error
  }
}

export function driverSessionError(error: unknown) {
  if (error instanceof ApiError && error.code === 'DRIVER_SESSION_ACTIVE') return 'Tài khoản tài xế đang đăng nhập ở nơi khác. Hãy đăng xuất phiên đó hoặc chờ tối đa 2 phút sau khi đóng trang.'
  if (error instanceof ApiError && error.code.startsWith('DRIVER_SESSION_')) return 'Phiên tài xế đã hết hạn. Vui lòng đăng nhập lại.'
  return null
}
