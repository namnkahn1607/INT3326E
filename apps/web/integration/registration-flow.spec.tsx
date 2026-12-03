import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterAll, afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest'
import { apiClient } from '../src/api/client'
import { AuthContext } from '../src/features/auth/context'
import { RegisterPage } from '../src/features/auth/RegisterPage'
import { LoginPage } from '../src/features/auth/LoginPage'
import { startServer } from './fixture-client'

const sdk = vi.hoisted(() => ({ create: vi.fn(), token: 'register-unassigned', auth: { currentUser: null } }))
vi.mock('../src/features/auth/firebase', () => ({ getClientAuth: () => sdk.auth }))
vi.mock('firebase/auth', () => ({ createUserWithEmailAndPassword: sdk.create, signInWithEmailAndPassword: vi.fn() }))
let server: Awaited<ReturnType<typeof startServer>>, node: HTMLDivElement, root: Root
const nativeFetch = globalThis.fetch
beforeAll(async () => { server = await startServer() })
afterAll(async () => { await server?.close() })
beforeEach(async () => {
  await server.reset(); sdk.token = 'register-unassigned'
  sdk.create.mockResolvedValue({ user: { uid: 'register-customer', email: 'register@customer.test', getIdToken: async (force: boolean) => {
    if (force) sdk.token = 'register-customer'; return sdk.token
  } } })
  vi.stubEnv('VITE_API_URL', server.base); vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
    if (new URL(String(input)).origin !== new URL(server.base).origin) throw new Error('Only isolated local API is allowed')
    return nativeFetch(input, init)
  })
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })
it('registers through the real UI → apiClient → Nest → PGlite, then creates a shipment using the provisioned Customer', async () => {
  const logout = vi.fn().mockResolvedValue(undefined)
  await act(async () => root.render(<AuthContext.Provider value={{ user: null, token: null, loading: false, error: null,
    login: vi.fn(), logout, refresh: vi.fn() }}><MemoryRouter initialEntries={['/register']}><Routes>
      <Route path="/register" element={<RegisterPage />} /><Route path="/login" element={<LoginPage />} />
    </Routes></MemoryRouter></AuthContext.Provider>))
  for (const [key, value] of Object.entries({ name: 'Khách hàng mới', phone: '0900000000', email: 'register@customer.test', password: 'Valid-password', confirmation: 'Valid-password' })) {
    await act(async () => { const input = node.querySelector<HTMLInputElement>('#register-' + key)!
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
      input.dispatchEvent(new Event('input', { bubbles: true })) })
  }
  await act(async () => { node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  const deadline = Date.now() + 5000
  while (!node.querySelector('.registration-success') && Date.now() < deadline) await act(async () => { await new Promise(resolve => setTimeout(resolve, 25)) })
  expect(node.querySelector('.registration-success')).not.toBeNull(); expect(logout).toHaveBeenCalledOnce()
  const rows = await server.query('SELECT * FROM users WHERE "firebaseUid" = $1', ['register-customer'])
  expect(rows.rows).toHaveLength(1); expect(rows.rows[0]).toMatchObject({ name: 'Khách hàng mới', phone: '0900000000', role: 'CUSTOMER' })
  expect(await apiClient('/auth/me', { token: sdk.token })).toMatchObject({ uid: 'register-customer', role: 'CUSTOMER' })
  const shipment = await apiClient<{ id: string }>('/shipments', { method: 'POST', token: sdk.token, expectedStatus: 201,
    headers: { 'Idempotency-Key': crypto.randomUUID() }, body: JSON.stringify({ pickupAddress: '144 Xuan Thuy', pickupLocation: { lat: 21, lng: 105 },
      dropoffAddress: '1 Dai Co Viet', dropoffLocation: { lat: 21.1, lng: 105.1 }, recipientName: 'Recipient', recipientPhone: '0900000000' }) })
  expect(shipment.id).toMatch(/^sh_/)
  const created = await server.query('SELECT "senderId" FROM shipments WHERE id = $1', [shipment.id])
  expect(created.rows[0].senderId).toBe(rows.rows[0].id)
})
