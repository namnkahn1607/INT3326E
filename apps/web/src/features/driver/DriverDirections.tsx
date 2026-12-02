import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react'
import { isCoordinates } from '../../api/endpoints/shipments'
import type { Coordinates } from '../../types/shipment-api'
import { DirectionsError, getRoadRoute, locateForDirections, type RoadRoute } from './driver-directions'

const TrackingMap = lazy(() => import('../../components/map/TrackingMap'))
const routeNumber = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })

type RouteState =
  | { phase: 'locating' | 'routing' }
  | { phase: 'error'; message: string }
  | { phase: 'ready'; origin: Coordinates; route: RoadRoute }

export function DriverDirections({ pickup, destination }: { pickup: boolean; destination: Coordinates | null | undefined }) {
  const [state, setState] = useState<RouteState | null>(null)
  const request = useRef<AbortController | null>(null)
  const routeButton = useRef<HTMLButtonElement>(null)
  const stop = pickup ? 'điểm lấy hàng' : 'điểm giao'
  const busy = state?.phase === 'locating' || state?.phase === 'routing'

  useLayoutEffect(() => () => request.current?.abort(), [])

  async function calculate() {
    if (request.current) return
    if (!isCoordinates(destination)) {
      setState({ phase: 'error', message: `Đơn chưa có tọa độ hợp lệ cho ${stop}. Hãy tra cứu theo địa chỉ.` })
      return
    }
    const apiKey = import.meta.env.VITE_VIETMAP_API_KEY?.trim()
    if (!apiKey) {
      setState({ phase: 'error', message: 'Dịch vụ chỉ đường chưa được cấu hình. Vui lòng báo quản trị viên.' })
      return
    }

    const controller = new AbortController()
    request.current = controller
    const { signal } = controller
    setState({ phase: 'locating' })
    try {
      const origin = await locateForDirections(signal)
      if (signal.aborted) return
      setState({ phase: 'routing' })
      const route = await getRoadRoute(origin, destination, apiKey, signal)
      if (!signal.aborted) setState({ phase: 'ready', origin, route })
    } catch (error) {
      if (!signal.aborted) {
        setState({ phase: 'error', message: error instanceof DirectionsError
          ? error.message : 'Chưa kết nối được dịch vụ chỉ đường. Hãy thử lại.' })
      }
    } finally {
      if (request.current === controller) request.current = null
    }
  }

  function close() {
    request.current?.abort()
    request.current = null
    setState(null)
    requestAnimationFrame(() => routeButton.current?.focus())
  }

  return <section className="driver-directions" aria-label={`Chỉ đường đến ${stop}`}>
    <div className="driver-shipment-actions">
      <button ref={routeButton} type="button" className="btn btn-outline" disabled={busy} onClick={() => void calculate()}>
        {state ? 'Tính lại tuyến' : `Chỉ đường đến ${stop}`}
      </button>
      {state && <button type="button" className="btn btn-outline" onClick={close}>Đóng chỉ đường</button>}
    </div>
    {state?.phase === 'locating' && <p role="status">Đang lấy vị trí hiện tại…</p>}
    {state?.phase === 'routing' && <p role="status">Đang tính tuyến đường…</p>}
    {state?.phase === 'error' && <p className="driver-send-error" role="alert">{state.message}</p>}
    {state?.phase === 'ready' && destination && <>
      <div className="driver-route-summary" role="status">
        {state.route.distanceMeters !== undefined && <span>Quãng đường {state.route.distanceMeters < 1000
          ? `${Math.round(state.route.distanceMeters)} m` : `${routeNumber.format(state.route.distanceMeters / 1000)} km`}</span>}
        {state.route.durationMs !== undefined && <span>Di chuyển khoảng {Math.ceil(state.route.durationMs / 60_000)} phút</span>}
        <span>Tuyến xe máy · VIETMAP</span>
      </div>
      <Suspense fallback={<p role="status">Đang mở bản đồ…</p>}>
        <TrackingMap scope={stop} route={state.route.positions} pins={[
          { id: 'origin', kind: 'fresh', label: 'Vị trí xuất phát', position: state.origin },
          { id: 'destination', kind: pickup ? 'pickup' : 'dropoff',
            label: pickup ? 'Điểm lấy hàng' : 'Điểm giao', position: destination },
        ]} />
      </Suspense>
    </>}
  </section>
}
