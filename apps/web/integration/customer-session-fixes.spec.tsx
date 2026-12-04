import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { getCustomerDefaultAddress, saveCustomerDefaultAddress, updateCustomerSettings } from '../src/api/endpoints/customer-account'
import { getCustomerOverview } from '../src/api/endpoints/customer-overview'
import { createShipment, getShipments } from '../src/api/endpoints/shipments'
import { getUnreadCount } from '../src/api/endpoints/notification-receipts'
import { CustomerIdentityProvider } from '../src/features/customer/CustomerIdentityProvider'
import { useCustomerIdentity } from '../src/features/customer/customer-identity'
import { CustomerNotificationsProvider } from '../src/features/customer/CustomerNotificationsProvider'
import { useCustomerNotifications } from '../src/features/customer/customer-notifications'
import { CustomerNotificationsPage } from '../src/features/customer/CustomerNotificationsPage'
import { startServer, userId } from './fixture-client'

const session = vi.hoisted(() => ({ actor: 'customer' }))
vi.mock('../src/features/auth/session', () => ({ readSessionToken: async () => session.actor }))
vi.mock('../src/features/auth/useAuth', () => ({ useAuth: () => ({ user: { id: session.actor, role: 'CUSTOMER' } }) }))
const nativeFetch = globalThis.fetch
let server: Awaited<ReturnType<typeof startServer>>, root: Root, node: HTMLDivElement
const payload = { pickupAddress: '144 Xuan Thuy', pickupLocation: { lat: 21, lng: 105 },
  dropoffAddress: '1 Dai Co Viet', dropoffLocation: { lat: 21.01, lng: 105.01 }, recipientName: 'Recipient Alice', recipientPhone: '0901234567' }
beforeAll(async () => { server = await startServer() })
afterAll(async () => { await server?.close() })
beforeEach(async () => {
  await server.reset(); session.actor = 'customer'
  vi.stubEnv('VITE_API_URL', server.base); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', (input: string | URL | Request, init?: RequestInit) => {
    if (!String(input).startsWith(server.base + '/')) throw new Error('Only isolated local HTTP is permitted')
    return nativeFetch(input, init)
  })
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })
async function eventually(assertion: () => void) {
  let last: unknown
  for (let i = 0; i < 100; i++) {
    try { assertion(); return } catch (error) { last = error }
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 20)) })
  }
  throw last
}
function Identity() { return <p data-name>{useCustomerIdentity().fullName}</p> }
function Unread() { return <p data-unread>{useCustomerNotifications().unreadCount}</p> }

it('restores a server-saved identity and default address without visiting Profile', async () => {
  await updateCustomerSettings({ fullName: 'Saved Customer' })
  const address = { street: '144 Xuan Thuy', area: 'Ha Noi', details: '', point: { lat: 21, lng: 105 }, divisions: null }
  await saveCustomerDefaultAddress(address)
  await act(async () => root.render(<CustomerIdentityProvider userId="customer"><Identity /></CustomerIdentityProvider>))
  await eventually(() => expect(node.querySelector('[data-name]')?.textContent).toBe('Saved Customer'))
  expect(await getCustomerDefaultAddress()).toEqual(address)
  session.actor = 'other'
  expect(await getCustomerDefaultAddress()).toBeNull()
})
it('saves displayed-page receipts through HTTP and restores the count on another visit', async () => {
  await createShipment(payload, crypto.randomUUID())
  expect(await getUnreadCount()).toBe(1)
  await act(async () => root.render(<MemoryRouter><CustomerNotificationsProvider userId="customer"><Unread /><CustomerNotificationsPage /></CustomerNotificationsProvider></MemoryRouter>))
  await eventually(() => expect(node.querySelector('.notification-item')).not.toBeNull())
  await eventually(() => expect(node.querySelector('[data-unread]')?.textContent).toBe('0'))
  await act(async () => root.render(<p>Another visit</p>))
  await act(async () => root.render(<CustomerNotificationsProvider userId="customer"><Unread /></CustomerNotificationsProvider>))
  await eventually(() => expect(node.querySelector('[data-unread]')?.textContent).toBe('0'))
  const receipts = await server.query('SELECT count(*)::int AS count FROM notification_read_receipts')
  expect(receipts.rows[0].count).toBe(1)
})
it('searches names and phones with ownership and keeps an older active order beyond twenty completed orders', async () => {
  const active = await createShipment(payload, crypto.randomUUID())
  for (let i = 0; i < 21; i++) {
    await server.query(`INSERT INTO shipments (id,"trackingCode","senderId","driverId",status,"pickupAddress","pickupLat","pickupLng", "deliveryAddress","deliveryLat","deliveryLng","recipientName","recipientPhone","createdAt","updatedAt")
      VALUES ($1,$2,$3,$4,'DELIVERED','144 Xuan Thuy',21,105,'1 Dai Co Viet',21,105,'Completed Bob','0909999999',clock_timestamp(),clock_timestamp())`,
      ['sh_' + String(i + 100).padStart(26, '0'), 'PF20261204' + String(i).padStart(6, '0'), userId(1), userId(3)])
  }
  session.actor = 'other'; await createShipment(payload, crypto.randomUUID()); session.actor = 'customer'
  for (const search of ['Alice', '0901234567']) {
    const result = await getShipments({ search, searchMode: 'query' })
    expect(result.data.map(order => order.id)).toEqual([active.id])
  }
  const overview = await getCustomerOverview()
  expect(overview.counts.total).toBe(22); expect(overview.counts.completed).toBe(21)
  expect(overview.activeShipments.data.map(order => order.id)).toEqual([active.id])
})
