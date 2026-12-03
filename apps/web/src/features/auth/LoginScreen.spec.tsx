import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LoginScreen, type LoginScreenProps } from './LoginScreen'

let node: HTMLDivElement, root: Root, callbacks: LoginScreenProps
const originalShow = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'showModal')
const originalClose = Object.getOwnPropertyDescriptor(HTMLDialogElement.prototype, 'close')
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', { configurable: true, value(this: HTMLDialogElement) { this.open = true } })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', { configurable: true, value(this: HTMLDialogElement) { this.open = false } })
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  callbacks = { onLogin: vi.fn().mockResolvedValue(undefined), onGoogleLogin: vi.fn().mockResolvedValue(undefined),
    onFacebookLogin: vi.fn().mockResolvedValue(undefined), onForgotPassword: vi.fn().mockResolvedValue(undefined), onNavigateRegister: vi.fn() }
})
afterEach(async () => {
  await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals()
  if (originalShow) Object.defineProperty(HTMLDialogElement.prototype, 'showModal', originalShow); else Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal')
  if (originalClose) Object.defineProperty(HTMLDialogElement.prototype, 'close', originalClose); else Reflect.deleteProperty(HTMLDialogElement.prototype, 'close')
})
async function render() { await act(async () => root.render(<LoginScreen {...callbacks} />)) }
async function fill(id: string, value: string) {
  await act(async () => { const input = node.querySelector<HTMLInputElement>('#' + id)!
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true })) })
}
async function click(text: string) { await act(async () => [...node.querySelectorAll<HTMLButtonElement>('button')].find(button => button.textContent === text)!.click()) }
it('submits trimmed email, preserves password whitespace, and delegates the selected remember policy', async () => {
  await render(); await fill('auth-email', ' person@example.test '); await fill('auth-password', ' 123456 ')
  await act(async () => node.querySelector<HTMLInputElement>('[type=checkbox]')!.click()); await click('Đăng nhập')
  expect(callbacks.onLogin).toHaveBeenCalledWith({ email: 'person@example.test', password: ' 123456 ', remember: true })
})
it('blocks other authentication actions during an unresolved social callback and keeps a failed form editable', async () => {
  let fail!: (cause: Error) => void
  callbacks.onGoogleLogin = vi.fn(() => new Promise<void>((_resolve, reject) => { fail = reject }))
  await render(); await fill('auth-email', 'person@example.test'); await click('Google'); await click('Facebook')
  expect(callbacks.onGoogleLogin).toHaveBeenCalledWith(false); expect(callbacks.onFacebookLogin).not.toHaveBeenCalled()
  expect(node.querySelector<HTMLInputElement>('#auth-email')!.readOnly).toBe(true)
  await act(async () => fail(new Error('Cửa sổ đã đóng.')))
  expect(node.querySelector('[role=alert]')?.textContent).toContain('Cửa sổ đã đóng')
  expect(node.querySelector<HTMLInputElement>('#auth-email')!.value).toBe('person@example.test')
  expect(node.querySelector<HTMLInputElement>('#auth-email')!.readOnly).toBe(false)
})
it('uses the Facebook callback independently', async () => {
  await render(); await click('Facebook'); expect(callbacks.onFacebookLogin).toHaveBeenCalledWith(false)
  expect(callbacks.onLogin).not.toHaveBeenCalled(); expect(callbacks.onGoogleLogin).not.toHaveBeenCalled()
})
it('validates password reset independently, prevents duplicate sends and acknowledges only after the callback succeeds', async () => {
  let finish!: () => void; callbacks.onForgotPassword = vi.fn(() => new Promise<void>(resolve => { finish = resolve }))
  await render(); await click('Quên mật khẩu?'); await click('Gửi hướng dẫn')
  expect(callbacks.onForgotPassword).not.toHaveBeenCalled(); expect(document.activeElement?.id).toBe('reset-email')
  await fill('reset-email', 'person@example.test'); await click('Gửi hướng dẫn')
  await act(async () => node.querySelector('dialog form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })))
  expect(callbacks.onForgotPassword).toHaveBeenCalledTimes(1); expect(node.querySelector('dialog [role=status]')).toBeNull()
  await act(async () => finish()); expect(node.querySelector('dialog [role=status]')?.textContent).toContain('Nếu email này')
  await click('Quay lại đăng nhập'); expect(node.querySelector('dialog')).toBeNull()
})
it('focuses password for mobile Next and submits for desktop Enter, while respecting IME composition', async () => {
  vi.stubGlobal('matchMedia', () => ({ matches: true }))
  await render(); await fill('auth-email', 'person@example.test'); await fill('auth-password', '123456')
  async function enter(composing = false) { await act(async () => node.querySelector('#auth-email')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true, isComposing: composing }))) }
  await enter(); expect(document.activeElement?.id).toBe('auth-password'); expect(callbacks.onLogin).not.toHaveBeenCalled()
  vi.stubGlobal('matchMedia', () => ({ matches: false })); await enter(true); expect(callbacks.onLogin).not.toHaveBeenCalled()
  await enter(); expect(callbacks.onLogin).toHaveBeenCalledOnce()
})
it('delegates registration navigation without submitting credentials', async () => {
  await render(); await act(async () => node.querySelector<HTMLAnchorElement>('a[href="/register"]')!.click())
  expect(callbacks.onNavigateRegister).toHaveBeenCalledOnce(); expect(callbacks.onLogin).not.toHaveBeenCalled()
})
