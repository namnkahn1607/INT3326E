import { useSyncExternalStore } from 'react'

type LoginTheme = 'dark' | 'light'
const key = 'parcelflow:login-theme'
const changeEvent = 'parcelflow:login-theme-change'
let memory: LoginTheme = 'dark'
let storageFailed = false

function readTheme(): LoginTheme {
  if (storageFailed) return memory
  try { return window.localStorage.getItem(key) === 'light' ? 'light' : 'dark' }
  catch { return memory }
}

export function setLoginTheme(theme: LoginTheme) {
  memory = theme
  try { window.localStorage.setItem(key, theme); storageFailed = false }
  catch { storageFailed = true }
  window.dispatchEvent(new Event(changeEvent))
}

function subscribe(notify: () => void) {
  window.addEventListener(changeEvent, notify)
  window.addEventListener('storage', notify)
  return () => {
    window.removeEventListener(changeEvent, notify)
    window.removeEventListener('storage', notify)
  }
}

export function useLoginTheme() {
  const theme = useSyncExternalStore(subscribe, readTheme, () => 'dark' as const)
  return { theme, toggleTheme: () => setLoginTheme(theme === 'dark' ? 'light' : 'dark') }
}
