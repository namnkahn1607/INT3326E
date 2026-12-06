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

  const sync = useCallback(async function sync(selection?: DispatchMode, action?: 'renew' | 'reload') {
    const current = session.current
    if (!current) return
    if (current.busy) {
      if (!action && !selection) current.syncAfterRequest = true
      return
    }

    const { signal } = current.controller
    const saved = action === 'reload' ? null : current.availability
    if (saved && (!selection || selection === saved.mode) && saved.sharingLocation === current.sharingLocation &&
      !(action === 'renew' && saved.mode !== 'PAUSED' && current.sharingLocation)) return

    current.busy = true
    setBusy(true)
    const remember = (value: Availability | null) => {
      current.availability = value
      setAvailability(value)
    }
    let attempted: Availability | undefined
    try {
      const previous = saved ?? await getDriverAvailability(signal)
      if (signal.aborted) return
      const mode = selection ?? previous.mode
      const sharing = current.sharingLocation
      const renew = action !== undefined && mode !== 'PAUSED' && sharing
      if (mode !== previous.mode || sharing !== previous.sharingLocation || renew) {
        attempted = { mode, sharingLocation: sharing }
        const updated = await setDriverAvailability(mode, sharing, signal)
        if (signal.aborted) return
        remember(updated)
      } else remember(previous)
      setError(null)
    } catch {
      if (signal.aborted) return
      if (attempted) {
        // A lost response can follow a committed update.
        const latest = await getDriverAvailability(signal).catch(() => null)
        if (signal.aborted) return
        remember(latest)
        if (selection && latest?.mode === attempted.mode && latest.sharingLocation === attempted.sharingLocation) {
          setError(null)
          return
        }
      }
      setError(selection ? 'Chưa xác nhận được chế độ đã chọn.' : 'Chưa đồng bộ được chế độ nhận đơn.')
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
