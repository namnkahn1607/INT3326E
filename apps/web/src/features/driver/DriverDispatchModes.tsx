import { dispatchModes } from '../../api/endpoints/auto-dispatch'
import { Icon } from '../../components/ui/Icon'
import type { useDriverDispatchModes } from './useDriverDispatchModes'

const modes = {
  AUTO: { label: 'Tự động', icon: 'box' },
  CONFIRM: { label: 'Xác nhận', icon: 'bell' },
  PAUSED: { label: 'Tạm dừng', icon: 'pause' },
} as const

export function DriverDispatchModes({ dispatch }: { dispatch: ReturnType<typeof useDriverDispatchModes> }) {
  const { availability, busy, error, sharingLocation, sync } = dispatch

  return <section className="driver-panel driver-dispatch-modes" aria-labelledby="driver-dispatch-title">
    <h2 id="driver-dispatch-title">Chế độ nhận đơn</h2>
    <div className="driver-dispatch-choices" role="group" aria-labelledby="driver-dispatch-title" aria-busy={busy}>
      {dispatchModes.map(mode => {
        const { label, icon } = modes[mode]
        const selected = mode === availability?.mode
        const confirms = mode === 'CONFIRM'
        return <button key={mode} type="button" aria-pressed={selected} aria-label={label}
          aria-describedby={confirms ? 'driver-mode-response-time' : undefined}
          disabled={busy || !availability} onClick={() => void sync(mode)}>
          <Icon name={icon} className="driver-mode-icon" />
          <span><strong>{label}</strong>{confirms && <small id="driver-mode-response-time">30 giây<span className="ui-visually-hidden"> để phản hồi</span></small>}</span>
          {selected && <Icon name="check" className="driver-mode-check" />}
        </button>
      })}
    </div>
    {busy && !availability && <p className="driver-note" role="status">Đang tải chế độ nhận đơn…</p>}
    {error && <div className="driver-dispatch-feedback">
      <p role="alert">{error}</p>
      <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void sync(undefined, 'reload')}>Thử lại</button>
    </div>}
    {!busy && !error && availability && availability.mode !== 'PAUSED' && !sharingLocation &&
      <p className="driver-note">Bật GPS để nhận đơn qua điều phối tự động.</p>}
  </section>
}
