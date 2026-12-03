import { assertGpsLocationRequest, MAX_GPS_SEQUENCE, type GpsLocationRequest } from '@parcelflow/types'
import { isGpsTimestampInWindow, MAX_GPS_ACCURACY_METERS, MAX_GPS_SAMPLE_AGE_MS } from './gps-sample'

const EMIT_INTERVAL_MS = 8000
const POSITION_TIMEOUT_MS = 7000

type SequencedGpsSample = GpsLocationRequest & { seq: number }

interface GpsSamplingOptions {
  simulate?: (sequence: number) => { lat: number; lng: number }
  progress: { sequence: number; lastTimestamp: number }
  immediate?: boolean
  onSample: (sample: SequencedGpsSample) => void
  onWarning: (message: string | null) => void
  onStop: (positionErrorCode?: number) => void
  onAcquiring?: (value: boolean) => void
}

export function startGpsSampling({ simulate, progress, immediate, onSample, onWarning, onStop, onAcquiring }: GpsSamplingOptions) {
  let active = true
  let pendingPosition = false
  let deadline: number | undefined

  function stop() {
    // Geolocation requests cannot be cancelled. Late callbacks check this flag.
    active = false
    window.clearInterval(interval)
    window.clearTimeout(deadline)
  }

  function fail(code: number) {
    if (!active || !pendingPosition) return
    stop()
    onAcquiring?.(false)
    onStop(code)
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
    pendingPosition = true
    onAcquiring?.(true)
    // Let the first automatic request wait for the permission prompt.
    if (!waitForPermission) deadline = window.setTimeout(() => fail(3), POSITION_TIMEOUT_MS)
    try {
      navigator.geolocation.getCurrentPosition(position => {
        if (!active || !pendingPosition) return
        pendingPosition = false
        window.clearTimeout(deadline)
        onAcquiring?.(false)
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
