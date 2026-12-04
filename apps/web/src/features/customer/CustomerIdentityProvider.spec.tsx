import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { getCustomerAvatar, getCustomerSettings } from '../../api/endpoints/customer-account'
import { CustomerIdentityProvider } from './CustomerIdentityProvider'
import { useCustomerIdentity } from './customer-identity'

vi.mock('../../api/endpoints/customer-account', () => ({ getCustomerSettings: vi.fn(), getCustomerAvatar: vi.fn() }))
let root: Root, node: HTMLDivElement, identity: ReturnType<typeof useCustomerIdentity>
const profile = { fullName: 'Customer saved name', email: 'fixture@example.test', phone: null, companyName: null, createdAt: '2026-12-04T00:00:00Z', shipmentCount: 0, avatarVersion: null }
function Probe() {
  const current = useCustomerIdentity()
  useEffect(() => { identity = current }, [current])
  return <p>{current.fullName}<span>{current.avatarUrl}</span></p>
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.resetAllMocks()
  vi.mocked(getCustomerSettings).mockResolvedValue(profile)
  vi.stubGlobal('URL', class extends URL { static createObjectURL = vi.fn(() => 'blob:customer-avatar'); static revokeObjectURL = vi.fn() })
  node=document.createElement('div'); document.body.append(node); root=createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); vi.restoreAllMocks() })
const mount = (id='customer-a') => act(async () => root.render(<CustomerIdentityProvider key={id} userId={id}><Probe /></CustomerIdentityProvider>))
it('loads saved name and avatar on any Customer route without opening Profile', async () => {
  vi.mocked(getCustomerSettings).mockResolvedValue({ ...profile, avatarVersion: '01900000-0000-4000-8000-000000000001' })
  vi.mocked(getCustomerAvatar).mockResolvedValue(new Blob(['fixture'], {type:'image/webp'}))
  await mount(); expect(identity.fullName).toBe(profile.fullName); expect(identity.avatarUrl).toBe('blob:customer-avatar')
})
it('discards old-account responses and aborts them when switching accounts', async () => {
  let finish!: (value: typeof profile) => void
  vi.mocked(getCustomerSettings).mockImplementationOnce(() => new Promise(done => { finish=done }))
  await mount(); const signal=vi.mocked(getCustomerSettings).mock.calls[0][0]!
  await mount('customer-b'); await act(async () => finish({ ...profile, fullName:'Previous account' }))
  expect(signal.aborted).toBe(true); expect(identity.fullName).toBe(profile.fullName)
})
it('does not replace a just-saved profile with an older initial request', async () => {
  let finish!: (value: typeof profile) => void
  vi.mocked(getCustomerSettings).mockImplementationOnce(() => new Promise(done => { finish=done }))
  await mount(); await act(async () => identity.update('New saved name'))
  await act(async () => finish(profile)); expect(identity.fullName).toBe('New saved name')
})
it('preserves a usable header fallback when profile loading fails', async () => {
  vi.mocked(getCustomerSettings).mockRejectedValue(new Error('Unavailable'))
  await mount(); expect(identity.fullName).toBeNull(); expect(identity.avatarUrl).toBeNull()
})
