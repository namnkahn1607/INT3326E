import { assertGpsLocationRequest, MAX_GPS_SEQUENCE, type GpsLocationRequest } from '@parcelflow/types'
import { isGpsTimestampInWindow, MAX_GPS_ACCURACY_METERS, MAX_GPS_SAMPLE_AGE_MS } from './gps-sample'

const EMIT_INTERVAL_MS = 8000
const POSITION_TIMEOUT_MS = 7000
const MAX_POSITION_RETRIES = 3

type SequencedGpsSample = GpsLocationRequest & { seq: number }

interface GpsSamplingOptions {
  simulate?: (sequence: number) => { lat: number; lng: number }
  progress: { sequence: number; lastTimestamp: number }
  immediate?: boolean
  onSample: (sample: SequencedGpsSample) => void
  onWarning: (message: string | null) => void
  onStop: (positionErrorCode?: number) => void
  onAcquiring?: (value: boolean) => void
  onPositionRetry?: () => void
}

export function startGpsSampling({ simulate, progress, immediate, onSample, onWarning, onStop, onAcquiring, onPositionRetry }: GpsSamplingOptions) {
  let active = true
  let pendingPosition: { deadline?: number } | undefined
  let retries = 0

  function stop() {
    // Geolocation requests cannot be cancelled, so invalidate their callbacks.
    active = false
    window.clearInterval(interval)
    window.clearTimeout(pendingPosition?.deadline)
    pendingPosition = undefined
  }

  function emit(lat: number, lng: number, timestamp: number) {
    let sample: SequencedGpsSample
    try {
      sample = { lat, lng, clientTimestamp: new Date(timestamp).toISOString(), seq: progress.sequence + 1 }
      assertGpsLocationRequest(sample)
    } catch {
      onWarning('Đã bỏ qua dữ liệu vị trí không hợp lệ. Đang chờ mẫu tiếp theo.')
      return
    }
    if (!isGpsTimestampInWindow(timestamp, MAX_GPS_SAMPLE_AGE_MS) || timestamp <= progress.lastTimestamp) {
      onWarning('Đã bỏ qua mẫu vị trí cũ, trùng hoặc sai thời gian. Đang chờ mẫu tiếp theo.')
      return
    }
    progress.sequence = sample.seq
    progress.lastTimestamp = timestamp
    onWarning(null)
    if (sample.seq === MAX_GPS_SEQUENCE) {
      stop()
      onStop()
    }
    onSample(sample)
  }

  function samplePosition(waitForPermission = false) {
    if (simulate) {
      const point = simulate(progress.sequence)
      emit(point.lat, point.lng, Date.now())
      return
    }
    if (pendingPosition) return
    const request: { deadline?: number } = {}
    pendingPosition = request
    onAcquiring?.(true)

    function finishRequest() {
      if (!active || pendingPosition !== request) return false
      pendingPosition = undefined
      window.clearTimeout(request.deadline)
      onAcquiring?.(false)
      return true
    }

    function fail(code: number) {
      if (!finishRequest()) return
      if (onPositionRetry && (code === 2 || code === 3) && retries < MAX_POSITION_RETRIES) {
        retries++
        onPositionRetry()
        return
      }
      stop()
      onStop(code)
    }

    // Let the first automatic request wait for the permission prompt.
    if (!waitForPermission) request.deadline = window.setTimeout(() => fail(3), POSITION_TIMEOUT_MS)
    try {
      navigator.geolocation.getCurrentPosition(position => {
        if (!finishRequest()) return
        retries = 0
        const { latitude, longitude, accuracy } = position.coords
        if (!Number.isFinite(accuracy) || accuracy < 0 || accuracy > MAX_GPS_ACCURACY_METERS) {
          onWarning('Đã bỏ qua mẫu có độ chính xác không đạt (cần sai số tối đa 100 m). Đang chờ mẫu tiếp theo.')
          return
        }
        emit(latitude, longitude, position.timestamp)
      }, cause => fail(cause.code), { maximumAge: 0, enableHighAccuracy: true, timeout: POSITION_TIMEOUT_MS })
    } catch {
      fail(0)
    }
  }

  const interval = window.setInterval(samplePosition, EMIT_INTERVAL_MS)
  if (immediate) samplePosition(true)
  return stop
}
