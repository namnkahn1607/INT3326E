import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../api/client'
import { getDispatchPolicy, setDispatchPolicy, type DispatchPolicy } from '../../api/endpoints/auto-dispatch'
import { AutoDispatchControls } from './AutoDispatchControls'

vi.mock('../../api/endpoints/auto-dispatch', () => ({ getDispatchPolicy: vi.fn(), setDispatchPolicy: vi.fn() }))
const policy: DispatchPolicy = { enabled: false, runtimeEnabled: true, updatedAt: '2026-12-04T00:00:00Z', updatedByUserId: null,
  rules: { radiusMeters: 5000, gpsMaxAgeSeconds: 30, maxActiveShipments: 3, availabilityTtlSeconds: 45, offerTtlSeconds: 30 } }
let root: Root, node: HTMLDivElement
const changed = vi.fn(), lock = vi.fn()
beforeEach(() => {
  vi.resetAllMocks(); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.mocked(getDispatchPolicy).mockResolvedValue(policy)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })
const mount = (disabled = false) => act(async () => root.render(<AutoDispatchControls disabled={disabled} onChanged={changed} onLock={lock} />))
const toggle = () => act(async () => (node.querySelector('[role=switch]') as HTMLButtonElement).click())
describe('Compact Admin automatic dispatch switch — mocked endpoints', () => {
  it('has exactly one control, no panel or run button, and reads confirmed server state', async () => {
    await mount(); expect(getDispatchPolicy).toHaveBeenCalledTimes(1)
    expect(node.querySelectorAll('button')).toHaveLength(1)
    expect(node.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('false')
    expect(node.querySelector('#auto-dispatch-panel')).toBeNull(); expect(node.textContent).not.toContain('Phân công ngay')
  })
  it('enables and disables with one switch and reconciles the latest policy', async () => {
    await mount(); vi.mocked(setDispatchPolicy).mockResolvedValue({ ...policy, enabled: true })
    vi.mocked(getDispatchPolicy).mockResolvedValue({ ...policy, enabled: true })
    await toggle(); expect(setDispatchPolicy).toHaveBeenCalledWith(true, expect.any(AbortSignal))
    expect(node.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true')
    expect(lock.mock.calls).toEqual([[true], [false]]); expect(changed).toHaveBeenCalledTimes(1)
    vi.mocked(setDispatchPolicy).mockResolvedValue(policy); vi.mocked(getDispatchPolicy).mockResolvedValue(policy)
    await toggle(); expect(setDispatchPolicy).toHaveBeenLastCalledWith(false, expect.any(AbortSignal))
  })
  it('explains unavailable runtime without taking space from the lists', async () => {
    vi.mocked(getDispatchPolicy).mockResolvedValue({ ...policy, runtimeEnabled: false })
    await mount(); const control=node.querySelector('[role=switch]') as HTMLButtonElement
    expect(control.disabled).toBe(true); expect(control.title).toContain('phân công thủ công')
    expect(node.querySelectorAll('button')).toHaveLength(1)
  })
  it('permits switching an enabled policy off when runtime has been disabled', async () => {
    vi.mocked(getDispatchPolicy).mockResolvedValue({ ...policy, enabled: true, runtimeEnabled: false })
    await mount(); expect((node.querySelector('[role=switch]') as HTMLButtonElement).disabled).toBe(false)
  })
  it('keeps manual assignment independent of an unavailable automatic service', async () => {
    vi.mocked(getDispatchPolicy).mockRejectedValue(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    await mount(); expect(lock).not.toHaveBeenCalled(); expect(setDispatchPolicy).not.toHaveBeenCalled()
    expect(node.querySelector('[role=alert]')).toBeNull()
    await toggle(); expect(getDispatchPolicy).toHaveBeenCalledTimes(2); expect(node.querySelector('[role=alert]')).not.toBeNull()
  })
  it('does not repeat an uncertain write and reads server state before another toggle', async () => {
    vi.mocked(setDispatchPolicy).mockRejectedValue(new ApiError(0, 'REQUEST_TIMEOUT'))
    vi.mocked(getDispatchPolicy).mockResolvedValueOnce(policy).mockResolvedValue({ ...policy, enabled: true })
    await mount(); await toggle(); expect(setDispatchPolicy).toHaveBeenCalledTimes(1)
    expect(getDispatchPolicy).toHaveBeenCalledTimes(2)
    expect(node.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true')
    expect(node.querySelector('[role=alert]')).not.toBeNull()
  })
  it('prevents duplicate requests while saving and respects manual confirmation locking', async () => {
    let resolve!: (value: DispatchPolicy) => void
    vi.mocked(setDispatchPolicy).mockImplementation(() => new Promise(done => { resolve = done }))
    await mount(); await act(async () => { (node.querySelector('button') as HTMLButtonElement).click(); (node.querySelector('button') as HTMLButtonElement).click() })
    expect(setDispatchPolicy).toHaveBeenCalledTimes(1)
    await act(async () => resolve(policy)); await mount(true); await toggle(); expect(setDispatchPolicy).toHaveBeenCalledTimes(1)
  })
  it('aborts policy reads on unmount', async () => {
    await mount(); const signal = vi.mocked(getDispatchPolicy).mock.calls[0][0]!
    await act(async () => root.render(null)); expect(signal.aborted).toBe(true)
  })
  it('restores keyboard focus after the disabled saving state completes', async () => {
    await mount(); const button=node.querySelector('button') as HTMLButtonElement
    button.focus(); vi.mocked(setDispatchPolicy).mockResolvedValue(policy)
    await toggle(); expect(document.activeElement).toBe(button)
  })
})
