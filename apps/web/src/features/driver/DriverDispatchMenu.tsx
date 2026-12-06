import { useCallback, useEffect, useRef, useState } from 'react'
import { dispatchModes, getDriverAvailability, setDriverAvailability, type DispatchMode } from '../../api/endpoints/auto-dispatch'
import { Icon } from '../../components/ui/Icon'
import { watchDriverResume } from './driver-resume'

const modeLabels = {
  AUTO: 'Tự động nhận',
  CONFIRM: 'Hỏi trước khi nhận',
  PAUSED: 'Tạm ngừng nhận',
} satisfies Record<DispatchMode, string>
const RENEW_MS = 15_000

type Availability = Awaited<ReturnType<typeof getDriverAvailability>>
type DispatchSession = {
  controller: AbortController
  availability: Availability | null
  sharingLocation: boolean
  busy: boolean
  syncAfterRequest: boolean
}

export function DriverDispatchMenu({ sharingLocation }: { sharingLocation: boolean }) {
  const popover = useRef<HTMLDivElement>(null)
  const session = useRef<DispatchSession | null>(null)
  const [availability, setAvailability] = useState<Availability | null>(null)
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const sync = useCallback(async function sync(selection?: DispatchMode, action?: 'renew' | 'reload'): Promise<boolean> {
    const current = session.current
    if (!current) return false
    if (current.busy) {
      // Send the latest GPS state after the in-flight write has settled.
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
        // A failed response may follow a successful write. Read before the next update.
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

  async function choose(mode: DispatchMode) {
    if (await sync(mode)) popover.current?.hidePopover?.()
  }

  const mode = availability?.mode
  const label = mode ? `Chế độ nhận đơn · ${modeLabels[mode]}` : 'Chế độ nhận đơn'
  return <>
    <button type="button" className="driver-icon-control driver-dispatch-trigger" data-mode={mode}
      popoverTarget="driver-dispatch-menu" aria-label={label} title={label}>
      <Icon name={mode === 'CONFIRM' ? 'bell' : 'box'} />
    </button>
    <div id="driver-dispatch-menu" ref={popover} className="driver-dispatch-menu" popover="auto" role="group"
      aria-label="Chế độ nhận đơn" aria-busy={busy}>
      <strong>Chế độ nhận đơn</strong>
      {dispatchModes.map(choice => <button key={choice} type="button" aria-pressed={choice === mode}
        disabled={busy || !availability} onClick={() => void choose(choice)}>
        {modeLabels[choice]}
        {choice === mode && <Icon name="check" className="driver-dispatch-check" />}
      </button>)}
      {error ? <>
        <p role="alert">{error}</p>
        <button type="button" disabled={busy} onClick={() => void sync(undefined, 'reload')}>Đọc lại trạng thái</button>
      </> : busy ? <p role="status">Đang đồng bộ…</p>
        : mode && mode !== 'PAUSED' && !sharingLocation && <p>Cần chia sẻ GPS để tham gia điều phối tự động.</p>}
    </div>
  </>
}
