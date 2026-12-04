import { useCallback, useEffect, useRef, useState } from 'react'
import { dispatchModes, getDriverAvailability, setDriverAvailability, type DispatchMode } from '../../api/endpoints/auto-dispatch'
import { Icon } from '../../components/ui/Icon'
import { watchDriverResume } from './driver-resume'

const modes = {
  AUTO: { label: 'Tự động nhận', description: 'Hệ thống nhận đơn phù hợp cho bạn.', icon: 'box' },
  CONFIRM: { label: 'Hỏi trước khi nhận', description: 'Bạn có 30 giây để phản hồi đề nghị.', icon: 'bell' },
  PAUSED: { label: 'Tạm ngừng nhận', description: 'Tạm dừng tham gia điều phối tự động.', icon: 'pause' },
} as const

const RENEW_MS = 15_000
type Availability = Awaited<ReturnType<typeof getDriverAvailability>>
type DispatchSession = {
  controller: AbortController
  availability: Availability | null
  sharingLocation: boolean
  busy: boolean
  syncAfterRequest: boolean
}

export function DriverDispatchModes({ sharingLocation, visible }: { sharingLocation: boolean; visible: boolean }) {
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
  }, [sync])

  useEffect(() => {
    if (!session.current) return
    session.current.sharingLocation = sharingLocation
    void sync()
  }, [sharingLocation, sync])

  if (!visible) return null
  return <section className="driver-panel driver-dispatch-modes" aria-labelledby="driver-dispatch-title">
    <h2 id="driver-dispatch-title">Chế độ nhận đơn</h2>
    <div className="driver-dispatch-choices" role="group" aria-label="Chế độ nhận đơn" aria-busy={busy}>
      {dispatchModes.map(mode => {
        const { label, description, icon } = modes[mode]
        const selected = mode === availability?.mode
        return <button key={mode} type="button" aria-pressed={selected} aria-describedby={`driver-mode-${mode}`}
          disabled={busy || !availability} onClick={() => void sync(mode)}>
          <span className="driver-mode-heading"><Icon name={icon} /><strong>{label}</strong>
            {selected && <Icon name="check" className="driver-mode-check" />}
          </span>
          <span id={`driver-mode-${mode}`} className="driver-mode-description">{description}</span>
        </button>
      })}
    </div>
    {busy && <p className="driver-note" role="status">Đang đồng bộ chế độ nhận đơn…</p>}
    {error && <div className="driver-dispatch-feedback">
      <p role="alert">{error}</p>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void sync(undefined, 'reload')}>Đọc lại trạng thái</button>
    </div>}
    {!busy && !error && availability && availability.mode !== 'PAUSED' && !sharingLocation &&
      <p className="driver-note">Bật chia sẻ GPS để tham gia điều phối tự động.</p>}
  </section>
}
