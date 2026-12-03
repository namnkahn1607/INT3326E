import { act, StrictMode, useState } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { AuthContext, type AuthContextType } from './context'
import { StartupExperience } from './StartupExperience'

let root: Root, node: HTMLDivElement, auth: AuthContextType
function Content() { const [value, setValue] = useState(''); return <><h1>Đăng nhập</h1><input aria-label="Email" value={value} onChange={event => setValue(event.target.value)} /></> }
async function render() { await act(async () => root.render(<StrictMode><AuthContext.Provider value={auth}><MemoryRouter initialEntries={['/login']}>
  <StartupExperience><Content /></StartupExperience></MemoryRouter></AuthContext.Provider></StrictMode>)) }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); sessionStorage.clear()
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
  auth = { user: null, token: null, loading: false, error: null, login: vi.fn(), logout: vi.fn(), refresh: vi.fn() }
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals(); sessionStorage.clear() })
it('opens the form immediately on a first visit without any intro or inert cover', async () => {
  await render(); expect(node.querySelector('h1')?.textContent).toBe('Đăng nhập')
  expect(node.querySelector('[data-testid=startup-intro]')).toBeNull(); expect(node.querySelector('[inert]')).toBeNull()
  expect(node.querySelector('.app-experience')?.getAttribute('data-theme')).toBe('light'); expect(sessionStorage.length).toBe(0)
})
it('waits for the initial session check and then shows the page without playing an intro', async () => {
  auth.loading = true; await render(); expect(node.querySelector('[role=status]')?.textContent).toContain('Đang kiểm tra phiên')
  expect(node.querySelector('h1')).toBeNull()
  auth = { ...auth, loading: false }; await render()
  expect(node.querySelector('h1')).not.toBeNull(); expect(node.querySelector('[data-testid=startup-intro]')).toBeNull()
})
it('keeps an existing form mounted during later authentication checks instead of replaying startup', async () => {
  await render(); const input = node.querySelector<HTMLInputElement>('input')!
  await act(async () => { Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(input, 'draft@example.test'); input.dispatchEvent(new Event('input', { bubbles: true })) })
  auth = { ...auth, loading: true }; await render()
  expect(node.querySelector('input')).toBe(input); expect(input.value).toBe('draft@example.test')
  expect(node.querySelector('.auth-session-loading')).toBeNull()
})
