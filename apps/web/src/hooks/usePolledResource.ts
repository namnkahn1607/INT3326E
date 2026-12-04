import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../api/client'

interface Result<T> { key: string; data: T | null; error: unknown; refreshing: boolean; updatedAt: number | null }
export function usePolledResource<T>(load: (signal: AbortSignal) => Promise<T>, scope: string | undefined,
  intervalMs = 5000, shouldStop?: (data: T) => boolean, visibleOnly = false) {
  const [revision, setRevision] = useState(0)
  const key = JSON.stringify([scope, revision])
  const [result, setResult] = useState<Result<T>>()
  const refresh = useCallback(() => setRevision(value => value + 1), [])
  useEffect(() => {
    if (scope === undefined) return
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout> | undefined
    let reading = false, stopped = false
    async function read() {
      if (reading || stopped || controller.signal.aborted || (visibleOnly && document.visibilityState === 'hidden')) return
      reading = true
      setResult(previous => ({ key, data: previous?.key === key ? previous.data : null,
        updatedAt: previous?.key === key ? previous.updatedAt : null, error: null, refreshing: true }))
      try {
        const data = await load(controller.signal)
        if (controller.signal.aborted) return
        stopped = shouldStop?.(data) ?? false
        setResult({ key, data, updatedAt: Date.now(), error: null, refreshing: false })
      } catch (error) {
        if (controller.signal.aborted) return
        stopped = error instanceof ApiError && ([401, 403, 404].includes(error.status) ||
          ['INVALID_RESPONSE', 'INVALID_SHIPMENT_ID', 'USER_NOT_PROVISIONED'].includes(error.code))
        setResult({ key, data: null, updatedAt: null, error, refreshing: false })
      } finally { reading = false }
      if (!controller.signal.aborted && !stopped) timer = setTimeout(() => void read(), Math.max(5000, intervalMs))
    }
    const resume = () => { if (document.visibilityState !== 'hidden') { clearTimeout(timer); void read() } }
    if (visibleOnly) document.addEventListener('visibilitychange', resume)
    void read()
    return () => { controller.abort(); clearTimeout(timer); if (visibleOnly) document.removeEventListener('visibilitychange', resume) }
  }, [load, scope, key, intervalMs, shouldStop, visibleOnly])
  const current = scope !== undefined && result?.key === key ? result : undefined
  return { data: current?.data ?? null, error: current?.error ?? null, loading: scope !== undefined && (!current || (!current.data && current.refreshing)),
    refreshing: current?.refreshing ?? false, updatedAt: current?.updatedAt ?? null, refresh }
}
