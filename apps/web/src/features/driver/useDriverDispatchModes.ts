import { useCallback, useEffect, useRef, useState } from 'react'
import { getDriverAvailability, setDriverAvailability, type DispatchMode } from '../../api/endpoints/auto-dispatch'
import { watchDriverResume } from './driver-resume'

const RENEW_MS = 15_000
type Availability = Awaited<ReturnType<typeof getDriverAvailability>>
type DispatchSession = {
  controller: AbortController
  availability: Availability | null
  sharingLocation: boolean
  busy: boolean
  syncAfterRequest: boolean
}

export function useDriverDispatchModes(sharingLocation: boolean | undefined) {
  const enabled = sharingLocation !== undefined
  const session = useRef<DispatchSession | null>(null)
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const sync = useCallback(async function sync(selection?: DispatchMode, action?: 'renew' | 'reload'): Promise<boolean> {
    const current = session.current
    if (!current) return false
    if (current.busy) {
      // Gửi trạng thái GPS mới nhất sau khi lượt ghi đang chờ kết thúc.
      if (!action && !selection) current.syncAfterRequest = true
      return false
    }

    const { signal } = current.controller
    const remember = (value: Availability | null) => {
      if (signal.aborted) return
      current.availability = value
      setAvailability(value)
    }

    const saved = action === 'reload' ? null : current.availability
    const needsRenewal = action !== undefined && saved?.mode !== 'PAUSED' && current.sharingLocation
    if (saved && (!selection || selection === saved.mode) && saved.sharingLocation === current.sharingLocation && !needsRenewal) return true

    current.busy = true
    setBusy(true)
    let writing = false
    try {
      const previous = saved ?? await getDriverAvailability(signal)
      if (signal.aborted) return false
      const mode = selection ?? previous.mode
      const sharing = current.sharingLocation
      writing = mode !== previous.mode || sharing !== previous.sharingLocation || (needsRenewal && mode !== 'PAUSED')
      remember(writing ? await setDriverAvailability(mode, sharing, signal) : previous)
      if (!signal.aborted) setError(null)
      return !signal.aborted
    } catch {
      if (signal.aborted) return false
      if (writing) {
        // Phản hồi lỗi vẫn có thể đã ghi thành công; đọc lại trước khi cập nhật tiếp.
        const latest = await getDriverAvailability(signal).catch(() => null)
        remember(latest)
        if (signal.aborted) return false
        if (latest && latest.mode === selection && latest.sharingLocation === current.sharingLocation) {
          setError(null)
          return true
        }
      }
      setError(selection ? 'Chưa xác nhận được chế độ đã chọn.' : 'Chưa đồng bộ được chế độ nhận đơn.')
      return false
    } finally {
      if (!signal.aborted) {
        current.busy = false
        setBusy(false)
        if (current.syncAfterRequest) {
          current.syncAfterRequest = false
          void sync()
        }
      }
    }
  }, [])

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    session.current = { controller, availability: null, sharingLocation: false, busy: false, syncAfterRequest: false }
    const renew = () => { void sync(undefined, 'renew') }
    const timer = window.setInterval(renew, RENEW_MS)
    const stopWatching = watchDriverResume(renew)
    return () => {
      controller.abort()
      session.current = null
      window.clearInterval(timer)
      stopWatching()
    }
  }, [enabled, sync])

  useEffect(() => {
    if (!session.current || sharingLocation === undefined) return
    session.current.sharingLocation = sharingLocation
    void sync()
  }, [sharingLocation, sync])

  return { availability, busy, error, sharingLocation, sync }
}
