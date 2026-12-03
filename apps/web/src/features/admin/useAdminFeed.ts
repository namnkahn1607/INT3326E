import { useEffect, useRef, useState } from 'react'
import { ApiError } from '../../api/client'

interface Page<T> { data: T[]; pagination: { limit: number; hasMore: boolean; nextCursor: string | null } }
interface Result<T> { key: string; page?: Page<T>; error?: unknown; moreError?: unknown; loadingMore?: boolean }

export function useAdminFeed<T extends { id: string }>(load: (cursor: string | undefined, signal: AbortSignal) => Promise<Page<T>>, scope: string) {
  const [revision, setRevision] = useState(0), [result, setResult] = useState<Result<T>>()
  const key = JSON.stringify([scope, revision])
  const pending = useRef<{ key: string; controller: AbortController } | null>(null)
  const consumed = useRef(new Set<string>())
  const current = result?.key === key ? result : undefined
  useEffect(() => {
    const controller = new AbortController()
    pending.current = { key, controller }; consumed.current = new Set()
    load(undefined, controller.signal).then(page => {
      if (!controller.signal.aborted) setResult({ key, page })
    }).catch(error => { if (!controller.signal.aborted) setResult({ key, error }) }).finally(() => {
      if (pending.current?.controller === controller) pending.current = null
    })
    return () => {
      controller.abort()
      if (pending.current?.key === key) { pending.current.controller.abort(); pending.current = null }
    }
  }, [key, load])

  async function loadMore() {
    const cursor = current?.page?.pagination.nextCursor
    if (!current?.page || !cursor || !current.page.pagination.hasMore || pending.current?.key === key || consumed.current.has(cursor)) return
    const controller = new AbortController()
    pending.current = { key, controller }
    setResult(previous => previous?.key === key ? { ...previous, loadingMore: true, moreError: undefined } : previous)
    try {
      const page = await load(cursor, controller.signal)
      if (controller.signal.aborted) return
      if (page.pagination.hasMore && (page.pagination.nextCursor === cursor || consumed.current.has(page.pagination.nextCursor!))) throw new ApiError(0, 'INVALID_RESPONSE')
      consumed.current.add(cursor)
      setResult(previous => {
        if (previous?.key !== key || !previous.page) return previous
        const items = new Map(previous.page.data.map(item => [item.id, item]))
        for (const item of page.data) items.set(item.id, item)
        return { key, page: { data: [...items.values()], pagination: page.pagination } }
      })
    } catch (moreError) {
      if (!controller.signal.aborted) setResult(previous => previous?.key === key ? { ...previous, loadingMore: false, moreError } : previous)
    } finally { if (pending.current?.controller === controller) pending.current = null }
  }
  return { page: current?.page, error: current?.error, loading: !current, loadingMore: current?.loadingMore ?? false,
    moreError: current?.moreError, loadMore, refresh: () => setRevision(value => value + 1) }
}
