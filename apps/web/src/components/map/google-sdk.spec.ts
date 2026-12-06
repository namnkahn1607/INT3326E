import { afterEach, beforeEach, expect, it, vi } from 'vitest'

type Browser = Window & { google?: unknown; __parcelFlowMapsReady?: () => void; gm_authFailure?: () => void }
const browser = window as Browser
beforeEach(() => { vi.resetModules(); vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', 'browser-test-key') })
afterEach(() => {
  vi.useRealTimers(); vi.unstubAllEnvs()
  document.querySelectorAll('script[src*="maps.googleapis.com"]').forEach(script => script.remove())
  delete browser.google; delete browser.__parcelFlowMapsReady; delete browser.gm_authFailure
})
it('does not contact Google when the browser key is absent', async () => {
  vi.stubEnv('VITE_GOOGLE_MAPS_API_KEY', '')
  const { loadGoogleMaps } = await import('./google-sdk')
  await expect(loadGoogleMaps()).rejects.toThrow('not configured')
  expect(document.querySelector('script[src*="maps.googleapis.com"]')).toBeNull()
})
it('shares a single SDK load between multiple maps and subsequent GPS renders', async () => {
  const { loadGoogleMaps } = await import('./google-sdk')
  const first = loadGoogleMaps(), second = loadGoogleMaps()
  expect(first).toBe(second)
  expect(document.querySelectorAll('script[src*="maps.googleapis.com"]')).toHaveLength(1)
  const script = document.querySelector<HTMLScriptElement>('script[src*="maps.googleapis.com"]')!
  expect(new URL(script.src).searchParams.get('key')).toBe('browser-test-key')
  const sdk = { marker: { AdvancedMarkerElement: class {} } }
  browser.google = { maps: sdk }; browser.__parcelFlowMapsReady!()
  expect(await first).toBe(sdk)
  expect(await loadGoogleMaps()).toBe(sdk)
  expect(document.querySelectorAll('script[src*="maps.googleapis.com"]')).toHaveLength(1)
})
it('allows an explicit retry after load failure and reports authentication failures', async () => {
  const { loadGoogleMaps, onGoogleMapFailure } = await import('./google-sdk')
  const failed = expect(loadGoogleMaps()).rejects.toThrow('unavailable')
  document.querySelector('script[src*="maps.googleapis.com"]')!.dispatchEvent(new Event('error'))
  await failed
  const onFailure = vi.fn(), off = onGoogleMapFailure(onFailure)
  const retry = expect(loadGoogleMaps()).rejects.toThrow('unavailable')
  browser.gm_authFailure!(); await retry
  expect(onFailure).toHaveBeenCalledTimes(1)
  off()
})
