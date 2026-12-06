import { act, useEffect } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAdminFeed } from './useAdminFeed'
import { ApiError } from '../../api/client'

type Row = { id: string; name: string }
const page = (data: Row[], nextCursor: string | null = null) => ({ data, pagination: { limit: 20, hasMore: !!nextCursor, nextCursor } })
const load = vi.fn<(cursor: string | undefined, signal: AbortSignal) => Promise<ReturnType<typeof page>>>()
let feed: ReturnType<typeof useAdminFeed<Row>>, root: Root, node: HTMLDivElement
function View({ scope }: { scope: string }) {
  const result = useAdminFeed(load, scope)
  useEffect(() => { feed = result }, [result])
  return <p>{result.page?.data.map(item => item.name).join(',')}</p>
}
const mount = (scope = 'a') => act(async () => root.render(<View scope={scope} />))
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); load.mockReset()
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })

it('loads one cursor at a time and merges overlapping IDs without dropping earlier rows', async () => {
  let finish!: (value: ReturnType<typeof page>) => void
  load.mockResolvedValueOnce(page([{ id: 'a', name: 'A' }], 'opaque+/='))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
  await mount()
  await act(async () => { void feed.loadMore(); void feed.loadMore() })
  expect(load).toHaveBeenCalledTimes(2)
  expect(load).toHaveBeenLastCalledWith('opaque+/=', expect.any(AbortSignal))
  await act(async () => finish(page([{ id: 'a', name: 'Updated A' }, { id: 'b', name: 'B' }])))
  expect(feed.page?.data).toEqual([{ id: 'a', name: 'Updated A' }, { id: 'b', name: 'B' }])
  await act(async () => feed.loadMore()); expect(load).toHaveBeenCalledTimes(2)
})
it('preserves earlier data on a tail error and retries only on an explicit request', async () => {
  load.mockResolvedValueOnce(page([{ id: 'a', name: 'A' }], 'next')).mockRejectedValueOnce(new ApiError(503, 'SERVICE_UNAVAILABLE'))
    .mockResolvedValueOnce(page([{ id: 'b', name: 'B' }]))
  await mount(); await act(async () => feed.loadMore())
  expect(feed.page?.data.map(row => row.id)).toEqual(['a']); expect(feed.moreError).toBeInstanceOf(ApiError)
  expect(feed.error).toBeUndefined(); expect(load).toHaveBeenCalledTimes(2)
  await act(async () => feed.loadMore())
  expect(feed.page?.data.map(row => row.id)).toEqual(['a', 'b']); expect(feed.moreError).toBeUndefined()
})
it('aborts a tail request and rejects its late result after the status scope changes', async () => {
  let finish!: (value: ReturnType<typeof page>) => void
  load.mockResolvedValueOnce(page([{ id: 'a', name: 'A' }], 'next'))
    .mockImplementationOnce(() => new Promise(resolve => { finish = resolve }))
    .mockResolvedValueOnce(page([{ id: 'c', name: 'C' }]))
  await mount(); await act(async () => { void feed.loadMore() })
  const signal = load.mock.calls[1][1]
  await mount('b'); expect(signal.aborted).toBe(true)
  await act(async () => finish(page([{ id: 'b', name: 'Old B' }])))
  expect(feed.page?.data.map(row => row.id)).toEqual(['c'])
})
it('blocks a repeating cursor instead of automatically looping through the same page', async () => {
  load.mockResolvedValueOnce(page([{ id: 'a', name: 'A' }], 'next'))
    .mockResolvedValueOnce(page([{ id: 'b', name: 'B' }], 'next'))
  await mount(); await act(async () => feed.loadMore())
  expect(feed.moreError).toMatchObject({ code: 'INVALID_RESPONSE' })
  expect(feed.page?.data.map(row => row.id)).toEqual(['a']); expect(load).toHaveBeenCalledTimes(2)
})
