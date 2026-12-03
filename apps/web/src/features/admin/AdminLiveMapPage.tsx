import { lazy, Suspense, useCallback, useEffect, useId, useRef, useState } from 'react'
import { getDrivers } from '../../api/endpoints/drivers'
import { usePolledResource } from '../../hooks/usePolledResource'
import { useAuth } from '../auth/useAuth'
import { gpsFreshness } from '../../components/shipment/gps-freshness'
import { useGpsClock } from '../../components/shipment/useGpsClock'
import type { TrackingPin } from '../../components/map/TrackingMap'
import { Icon } from '../../components/ui/Icon'
import { AdminPageFeedback } from './AdminPageFeedback'
import '../../components/map/tracking-map.css'
import './admin-live-map.css'

const TrackingMap = lazy(() => import('../../components/map/TrackingMap'))
type DriverState = NonNullable<TrackingPin['vehicleState']>
type Filter = 'all' | DriverState
const states = { fresh: 'active', stale: 'stopped', missing: 'offline' } as const
const labels: Record<Filter, string> = { all: 'Tất cả', active: 'Đang hoạt động', stopped: 'Đang dừng', offline: 'Offline' }

function DriverFilter({ value, onChange }: { value: Filter; onChange: (value: Filter) => void }) {
  const [open, setOpen] = useState(false), id = useId()
  const container = useRef<HTMLDivElement>(null), trigger = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!open) return
    container.current?.querySelector<HTMLInputElement>('input:checked')?.focus()
    const outside = (event: PointerEvent) => { if (!container.current?.contains(event.target as Node)) setOpen(false) }
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); setOpen(false); trigger.current?.focus() }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => { document.removeEventListener('pointerdown', outside); document.removeEventListener('keydown', escape) }
  }, [open])
  return <div ref={container} className="fleet-filter" onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false)
  }}>
    <button ref={trigger} type="button" className="fleet-icon-button" aria-label="Lọc tài xế"
      title={'Lọc tài xế: ' + labels[value]} aria-expanded={open} aria-controls={id} data-active={value !== 'all'} onClick={() => setOpen(previous => !previous)}>
      <Icon name="filter" />
    </button>
    {open && <fieldset id={id} className="fleet-filter-options">
      <legend className="ui-visually-hidden">Trạng thái tài xế</legend>
      {(Object.keys(labels) as Filter[]).map(option => <label key={option}>
        <input type="radio" name={id} value={option} checked={value === option} onChange={() => {
          onChange(option); setOpen(false); trigger.current?.focus()
        }} />
        {option !== 'all' && <span className="fleet-status-dot" data-state={option} aria-hidden="true" />}
        <span>{labels[option]}</span>
      </label>)}
    </fieldset>}
  </div>
}

export function AdminLiveMapPage() {
  const { user } = useAuth(), account = user?.id ?? '', now = useGpsClock()
  const [paging, setPaging] = useState<{ account: string; cursors: (string | undefined)[] }>({ account, cursors: [undefined] })
  const cursors = paging.account === account ? paging.cursors : [undefined], cursor = cursors.at(-1)
  const load = useCallback((signal: AbortSignal) => getDrivers({ limit: 20, cursor }, signal), [cursor])
  const scope = JSON.stringify([account, cursor])
  const result = usePolledResource(load, scope)
  const [filter, setFilter] = useState<Filter>('all')
  const [selectedId, setSelectedId] = useState<string>()
  // These UI states express GPS freshness, not measured speed or connectivity.
  const drivers = (result.data?.data ?? []).map(driver => ({ ...driver,
    state: states[gpsFreshness(driver.currentLocation, driver.locationClientTimestamp, driver.isLocationStale, Math.max(now, result.updatedAt ?? 0))] }))
  const visible = drivers.filter(driver => filter === 'all' || driver.state === filter)
  const selected = visible.some(driver => driver.id === selectedId) ? selectedId : undefined
  const pins: TrackingPin[] = visible.flatMap(driver => driver.currentLocation ? [{ id: driver.id,
    label: driver.name + ' · ' + labels[driver.state], position: driver.currentLocation,
    kind: driver.state === 'active' ? 'fresh' as const : 'stale' as const, vehicleState: driver.state }] : [])
  return <section className="admin-page admin-map-page" aria-label="Bản đồ tài xế">
    <AdminPageFeedback loading={result.loading} error={result.error} empty={!!result.data && drivers.length === 0}
      label="vị trí tài xế" onRetry={result.refresh} />
    {result.data && <div className="live-map-workspace">
      <aside className="driver-map-sidebar" aria-label="Danh sách tài xế">
        <div className="driver-map-sidebar-header"><h2>Tài xế</h2>
          <div className="fleet-actions">
            <DriverFilter value={filter} onChange={value => { setFilter(value); setSelectedId(undefined) }} />
            <button type="button" className="fleet-icon-button" aria-label="Tải lại vị trí" title="Tải lại vị trí"
              disabled={result.loading || result.refreshing} onClick={result.refresh}><Icon name="refresh" /></button>
          </div>
        </div>
        <div className="driver-map-list">
          {visible.map(driver => <button type="button" key={driver.id} className={'driver-map-card' + (selected === driver.id ? ' selected' : '')}
            aria-pressed={selected === driver.id} onClick={() => setSelectedId(driver.id)}>
            <span className="driver-list-avatar" aria-hidden="true">{driver.name.slice(0, 1)}</span>
            <span className="driver-list-info"><strong>{driver.name}</strong><small>{driver.activeShipmentCount} đơn đang xử lý</small></span>
            <span className="fleet-status-dot" data-state={driver.state} role="img" aria-label={labels[driver.state]} title={labels[driver.state]} />
          </button>)}
          {visible.length === 0 && <p className="tracking-fleet-empty">Không có tài xế trong bộ lọc này.</p>}
        </div>
        <nav className="fleet-pager" aria-label="Phân trang bản đồ tài xế">
          <button className="fleet-icon-button fleet-previous" type="button" aria-label="Trang trước" title="Trang trước"
            disabled={result.loading || result.refreshing || cursors.length === 1}
            onClick={() => setPaging({ account, cursors: cursors.slice(0, -1) })}><Icon name="chevron" /></button>
          <span>Trang {cursors.length}</span>
          <button className="fleet-icon-button" type="button" aria-label="Trang sau" title="Trang sau"
            disabled={result.loading || result.refreshing || !result.data.pagination.hasMore}
            onClick={() => { if (result.data?.pagination.nextCursor) setPaging({ account, cursors: [...cursors, result.data.pagination.nextCursor] }) }}><Icon name="chevron" /></button>
        </nav>
      </aside>
      <div className="live-map-canvas">
        <Suspense fallback={<p role="status">Đang mở bản đồ…</p>}>
          <TrackingMap pins={pins} scope={scope} selectedId={selected} onSelect={setSelectedId} />
        </Suspense>
      </div>
    </div>}
  </section>
}
