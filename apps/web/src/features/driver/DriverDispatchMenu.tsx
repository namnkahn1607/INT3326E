import { useRef } from 'react'
import { dispatchModes, type DispatchMode } from '../../api/endpoints/auto-dispatch'
import { Icon } from '../../components/ui/Icon'
import type { useDriverDispatchModes } from './useDriverDispatchModes'

const modeLabels = {
  AUTO: 'Tự động nhận',
  CONFIRM: 'Hỏi trước khi nhận',
  PAUSED: 'Tạm ngừng nhận',
} satisfies Record<DispatchMode, string>

export function DriverDispatchMenu({ dispatch }: { dispatch: ReturnType<typeof useDriverDispatchModes> }) {
  const popover = useRef<HTMLDivElement>(null)
  const { availability, busy, error, sharingLocation, sync } = dispatch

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
