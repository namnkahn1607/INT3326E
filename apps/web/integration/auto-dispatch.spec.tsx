import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { AdminAssignmentPage } from '../src/features/admin/AdminAssignmentPage'
import { startServer, userId } from './fixture-client'

vi.mock('../src/features/auth/useAuth', () => ({ useAuth: () => ({ user: { id: 'admin', role: 'ADMIN' } }) }))
vi.mock('../src/features/auth/session', () => ({ readSessionToken: async () => 'admin' }))
let server: Awaited<ReturnType<typeof startServer>>, root: Root, node: HTMLDivElement
let shipment: { id: string; trackingNumber: string }
const request = async (path: string, token: string, body?: unknown) => fetch(server.base + path, { method: body ? 'POST' : 'GET',
  headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json', 'Idempotency-Key': crypto.randomUUID() }, ...(body ? { body: JSON.stringify(body) } : {}) })
beforeAll(async () => { server = await startServer(true) })
afterAll(async () => { await server?.close() })
beforeEach(async () => {
  await server.reset(); vi.stubEnv('VITE_API_URL', server.base); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const response = await request('/shipments', 'customer', { pickupAddress:'Pickup address',pickupLocation:{lat:21,lng:105},dropoffAddress:'Delivery address',dropoffLocation:{lat:21.1,lng:105.1},recipientName:'Recipient',recipientPhone:'0900000000' })
  expect(response.status).toBe(201); shipment = await response.json()
  await server.query(`INSERT INTO current_locations ("driverId",lat,lng,"clientTimestamp","receivedAt") VALUES ($1,21.001,105,clock_timestamp(),clock_timestamp())`, [userId(3)])
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })
async function ready(mode: 'AUTO' | 'CONFIRM') {
  expect((await fetch(server.base+'/driver/dispatch-availability', {method:'PATCH',headers:{Authorization:'Bearer driver1','Content-Type':'application/json'},body:JSON.stringify({mode,sharingLocation:true})})).status).toBe(200)
}
const mount = () => act(async () => root.render(<MemoryRouter><AdminAssignmentPage /></MemoryRouter>))
async function settle() {
  for (let i=0;i<80;i++) {
    await act(async () => { await new Promise(done => setTimeout(done,20)) })
    const control = node.querySelector('[role=switch]') as HTMLButtonElement | null
    if (control && control.getAttribute('aria-busy') === 'false') return
  }
  throw new Error('Admin automatic dispatch did not settle')
}
async function toggle() { await act(async () => (node.querySelector('[role=switch]') as HTMLButtonElement).click()); await settle() }
describe('Admin switch → Nest HTTP → isolated SQL, Firebase fixture; no Driver UI/GPS changes', () => {
  it('accepts through the common offer pipeline as soon as Admin turns it on', async () => {
    await ready('AUTO'); await mount(); await settle(); await toggle()
    expect(node.querySelector('[role=switch]')?.getAttribute('aria-checked')).toBe('true')
    expect((await server.query('SELECT status,"driverId" FROM shipments')).rows[0]).toEqual({status:'ASSIGNED',driverId:userId(3)})
    expect((await server.query('SELECT status,"responseSource" FROM auto_dispatch_offers')).rows[0]).toEqual({status:'ACCEPTED',responseSource:'AUTO'})
    expect((await server.query('SELECT * FROM notifications')).rows).toHaveLength(2)
  })
  it('keeps a confirmation offer unassigned until the real API receives acceptance', async () => {
    await ready('CONFIRM'); await mount(); await settle(); await toggle()
    expect((await server.query('SELECT status FROM shipments')).rows[0].status).toBe('CREATED')
    const offers=await (await request('/admin/auto-dispatch/offers','admin')).json()
    expect(offers.data[0].shipmentId).toBe(shipment.id)
    expect((await request('/driver/dispatch-availability/offers/'+offers.data[0].offerId+'/response','driver1',{accept:true})).status).toBe(200)
    expect((await server.query('SELECT status FROM shipments')).rows[0].status).toBe('ASSIGNED')
    expect((await server.query('SELECT "responseSource" FROM auto_dispatch_offers')).rows[0].responseSource).toBe('DRIVER')
  })
  it('cancels pending offers when switched off and preserves both main lists', async () => {
    await ready('CONFIRM'); await mount(); await settle(); await toggle(); await toggle()
    expect((await server.query('SELECT status FROM auto_dispatch_offers')).rows[0].status).toBe('CANCELLED')
    expect((await server.query('SELECT status FROM shipments')).rows[0].status).toBe('CREATED')
    expect(node.querySelector('.assignment-drivers')).not.toBeNull(); expect(node.querySelector('.assignment-orders')).not.toBeNull()
    expect(node.querySelector('#auto-dispatch-panel')).toBeNull()
  })
})
