import { isCoordinates } from '../../api/endpoints/shipments'
import type { Coordinates } from '../../types/shipment-api'

export class DirectionsError extends Error {}

export interface RoadRoute {
  positions: [number, number][]
  distanceMeters?: number
  durationMs?: number
}

export function locateForDirections(signal: AbortSignal): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new DirectionsError('Trình duyệt không hỗ trợ định vị tại trang này.'))
      return
    }
    const abort = () => reject(signal.reason)
    signal.addEventListener('abort', abort, { once: true })
    const fail = (message: string) => {
      signal.removeEventListener('abort', abort)
      reject(new DirectionsError(message))
    }
    try {
      navigator.geolocation.getCurrentPosition(position => {
        signal.removeEventListener('abort', abort)
        const point = { lat: position.coords.latitude, lng: position.coords.longitude }
        if (isCoordinates(point)) resolve(point)
        else fail('Thiết bị trả về vị trí không hợp lệ. Hãy thử lại.')
      }, error => fail(error.code === 1
        ? 'Chưa được cấp quyền định vị. Hãy cho phép truy cập vị trí trong trình duyệt rồi thử lại.'
        : error.code === 3 ? 'Đã hết thời gian chờ định vị. Hãy thử lại.'
          : 'Chưa lấy được vị trí hiện tại. Hãy kiểm tra định vị trên thiết bị rồi thử lại.'),
      { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 })
    } catch {
      fail('Chưa lấy được vị trí hiện tại. Hãy kiểm tra định vị trên thiết bị rồi thử lại.')
    }
  })
}

function metric(value: unknown) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined
}

export async function getRoadRoute(origin: Coordinates, destination: Coordinates, apiKey: string, signal: AbortSignal): Promise<RoadRoute> {
  const url = new URL('https://maps.vietmap.vn/api/route/v4')
  url.searchParams.set('apikey', apiKey)
  url.searchParams.append('point', `${origin.lat},${origin.lng}`)
  url.searchParams.append('point', `${destination.lat},${destination.lng}`)
  url.searchParams.set('vehicle', 'motorcycle')
  url.searchParams.set('points_encoded', 'false')
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    headers: { Accept: 'application/json' }, credentials: 'omit', redirect: 'error', cache: 'no-store',
  })
  if (response.status === 401 || response.status === 403) {
    throw new DirectionsError('Dịch vụ chỉ đường chưa được cấp quyền. Vui lòng báo quản trị viên.')
  }
  if (response.status === 429) throw new DirectionsError('Dịch vụ chỉ đường đã đạt giới hạn. Hãy thử lại sau.')
  const data = response.ok ? await response.json() as {
    code?: string
    paths?: { points?: { type?: string; coordinates?: unknown }; distance?: unknown; time?: unknown }[]
  } | null : null
  if (data?.code === 'ZERO_RESULTS') throw new DirectionsError('Không tìm được tuyến đường đến điểm này.')
  if (data?.code === 'OVER_DAILY_LIMIT') throw new DirectionsError('Dịch vụ chỉ đường đã đạt giới hạn. Hãy thử lại sau.')
  const path = data?.paths?.[0]
  const points = path?.points?.coordinates
  if (data?.code !== 'OK' || path?.points?.type !== 'LineString' || !Array.isArray(points) || points.length < 2) {
    throw new DirectionsError('Chưa tính được tuyến đường. Hãy thử lại.')
  }
  const positions = points.map((pair: unknown): [number, number] => {
    const point = Array.isArray(pair) ? { lng: pair[0], lat: pair[1] } : null
    if (!isCoordinates(point)) throw new DirectionsError('Dữ liệu tuyến đường không hợp lệ. Hãy thử lại.')
    return [point.lat, point.lng]
  })
  return { positions, distanceMeters: metric(path.distance), durationMs: metric(path.time) }
}
