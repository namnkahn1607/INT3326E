import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter, Route, Routes } from 'react-router'
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextType } from './context'
import { RegisterPage } from './RegisterPage'
import { LoginPage } from './LoginPage'
import { setLoginTheme } from './login-theme'
const register = vi.hoisted(() => vi.fn())
vi.mock('./customer-registration', async importOriginal => ({ ...await importOriginal<typeof import('./customer-registration')>(), registerCustomer: register }))
let root: Root, node: HTMLDivElement, auth: AuthContextType
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); localStorage.clear(); setLoginTheme('dark')
  register.mockReset().mockResolvedValue(undefined)
  auth = { user: null, token: null, loading: false, error: null, login: vi.fn(), logout: vi.fn().mockResolvedValue(undefined), refresh: vi.fn() }
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })
const tree = () => <AuthContext.Provider value={auth}><MemoryRouter initialEntries={['/register']}><Routes>
  <Route path="/register" element={<RegisterPage />} /><Route path="/login" element={<LoginPage />} />
  <Route path="*" element={<p>Protected home</p>} /></Routes></MemoryRouter></AuthContext.Provider>
async function render() { await act(async () => root.render(tree())) }
async function change(name: string, value: string) {
  await act(async () => { const input = node.querySelector<HTMLInputElement>('#register-' + name)!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true })) })
}
async function fill() { for (const [key, value] of Object.entries({ name: 'Khách hàng', phone: '0900000000', email: 'new@customer.test', password: 'Valid-password', confirmation: 'Valid-password' })) await change(key, value) }
const submit = () => node.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
describe('Customer registration form', () => {
  it('provides labelled fields, password-manager autocomplete, login link and no role selector', async () => {
    await render(); expect(node.querySelectorAll('label[for]')).toHaveLength(5)
    expect(node.querySelector('[name=password]')?.getAttribute('autocomplete')).toBe('new-password')
    expect(node.querySelector('a[href="/login"]')).not.toBeNull(); expect(node.querySelector('select')).toBeNull()
  })
  it('validates before Firebase, focuses the first invalid field and revalidates confirmation after password changes', async () => {
    await render(); await act(async () => { submit() })
    expect(register).not.toHaveBeenCalled(); expect(document.activeElement?.id).toBe('register-name')
    expect(node.querySelectorAll('[aria-invalid=true]')).toHaveLength(5)
    await fill(); expect(node.querySelectorAll('[aria-invalid=true]')).toHaveLength(0)
    await change('password', 'Another-password'); expect(node.querySelector('#register-confirmation-error')).not.toBeNull()
  })
  it('toggles each password independently without submitting and keeps both screens light', async () => {
    await render(); await fill()
    await act(async () => node.querySelector<HTMLButtonElement>('[aria-label="Hiện mật khẩu"]')!.click())
    expect(node.querySelector<HTMLInputElement>('[name=password]')!.type).toBe('text'); expect(register).not.toHaveBeenCalled()
    expect(node.querySelector<HTMLInputElement>('[name=confirmation]')!.type).toBe('password')
    expect(node.querySelector('.registration-theme')).toBeNull()
    expect(node.querySelector('main')?.dataset.theme).toBe('light')
    await act(async () => node.querySelector<HTMLAnchorElement>('a[href="/login"]')!.click())
    expect(node.querySelector('main')?.dataset.theme).toBe('light')
  })
  it('blocks duplicate submission and opens login with a success message only after provisioning and sign-out', async () => {
    let finish!: () => void; register.mockReturnValue(new Promise<void>(resolve => { finish = resolve }))
    await render(); await fill(); await act(async () => { submit(); submit() })
    expect(register).toHaveBeenCalledTimes(1); expect(auth.logout).not.toHaveBeenCalled()
    expect(node.querySelector<HTMLButtonElement>('[type=submit]')?.disabled).toBe(true)
    await act(async () => finish())
    expect(auth.logout).toHaveBeenCalledTimes(1)
    expect(node.querySelector('.registration-success')?.textContent).toContain('Đã tạo tài khoản')
    expect(node.querySelector('#auth-email')).not.toBeNull()
  })
  it('keeps form values and supports retry after partial provisioning; ignores observer errors from the role-less token', async () => {
    register.mockRejectedValueOnce(new Error('private Firebase error'))
    auth.error = 'Account has no role yet'
    await render(); await fill(); await act(async () => { submit() })
    expect(node.querySelector('#register-email')).not.toBeNull(); expect(node.textContent).not.toContain('private')
    expect(document.activeElement?.getAttribute('role')).toBe('alert')
    expect(node.querySelector<HTMLInputElement>('#register-email')?.value).toBe('new@customer.test')
    await act(async () => { submit() }); expect(register).toHaveBeenCalledTimes(2)
  })
  it('does not navigate into Customer when observer resolves a profile while registration itself is failing', async () => {
    register.mockImplementation(async () => { throw new Error('SQL unavailable') })
    await render(); await fill(); await act(async () => { submit() })
    auth = { ...auth, user: { id: 'uid', role: 'CUSTOMER', email: 'new@customer.test', displayName: 'Test' } }
    await render(); expect(node.querySelector('#register-email')).not.toBeNull()
  })
  it('returns an existing Admin session to its own area without registering it', async () => {
    auth.user = { id: 'admin', role: 'ADMIN', email: 'admin@customer.test', displayName: 'Admin' }
    await render(); expect(node.textContent).toBe('Protected home'); expect(register).not.toHaveBeenCalled()
  })
})
