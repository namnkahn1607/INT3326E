import { ApiError, apiClient } from '../../api/client'

export interface AddressSuggestion {
  id: string
  label: string
  reference?: string
  point?: { lat: number; lng: number }
  bounds?: [[number, number], [number, number]]
  address?: { street: string; area: string; regions?: string[] }
}
export interface AddressMatch extends AddressSuggestion { point: { lat: number; lng: number } }

export class AddressSearchError extends Error {}

const cache = new Map<string, { results: AddressSuggestion[]; at: number }>()
let lastRequest: number | null = null
let inFlight = false
let requestDone: Promise<void> = Promise.resolve()
const object = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value)
const finite = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value)
const text = (value: unknown) => typeof value === 'string' ? value.trim() : ''
const hanoi = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^thanh pho\s+/, '').replace(/\s+/g, '') === 'hanoi'

function parseResults(value: unknown, operation: 'search' | 'reverse' | 'place'): AddressSuggestion[] {
  let items: unknown[]
  if (operation === 'search') {
    if (!Array.isArray(value)) throw new AddressSearchError('Dữ liệu địa chỉ không hợp lệ.')
    items = value
  } else if (operation === 'reverse') {
    if (!object(value) || !Object.hasOwn(value, 'result') || (value.result !== null && !object(value.result))) throw new AddressSearchError('Dữ liệu địa chỉ không hợp lệ.')
    items = value.result === null ? [] : [value.result]
  } else {
    if (!object(value)) throw new AddressSearchError('Dữ liệu địa chỉ không hợp lệ.')
    items = [value]
  }
  return items.flatMap((item): AddressSuggestion[] => {
    if (!object(item) || !object(item.address) || !Array.isArray(item.address.regions)) return []
    const regions = item.address.regions.filter((name): name is string => typeof name === 'string')
    if (!regions.some(hanoi)) return []
    const label = text(item.label), id = text(item.id), reference = text(item.reference)
    const location = object(item.point) ? item.point : null
    const point = location && finite(location.lat) && finite(location.lng) && Math.abs(location.lat) <= 90 && Math.abs(location.lng) <= 180
      ? { lat: location.lat, lng: location.lng } : undefined
    if (!id || !label || (item.point !== undefined && !point) || (operation !== 'search' && !point)) return []
    return [{ id, label, ...(reference ? { reference } : {}), ...(point ? { point } : {}),
      address: { street: text(item.address.street), area: text(item.address.area), regions } }]
  }).slice(0, 5)
}

export async function searchAddress(query: string, signal?: AbortSignal): Promise<AddressSuggestion[]> {
  const normalized = query.trim().replace(/\s+/g, ' ')
  if (normalized.length < 3 || normalized.length > 255) throw new AddressSearchError('Nhập tên đường/tòa nhà và khu vực từ 3 đến 255 ký tự để tìm.')
  const key = normalized.toLocaleLowerCase('vi')
  return fetchAddress('search', { query: normalized }, key, signal)
}

export async function reverseAddress(point: { lat: number; lng: number }, signal?: AbortSignal): Promise<AddressMatch | null> {
  if (!finite(point.lat) || !finite(point.lng) || Math.abs(point.lat) > 90 || Math.abs(point.lng) > 180) {
    throw new AddressSearchError('Điểm được chọn không hợp lệ.')
  }
  const selected = { lat: Number(point.lat.toFixed(6)), lng: Number(point.lng.toFixed(6)) }
  const results = await fetchAddress('reverse', selected, 'reverse:' + JSON.stringify(selected), signal, true)
  const result = results.find((match): match is AddressMatch => !!match.point)
  return result ?? null
}

export async function resolveAddressSuggestion(match: AddressSuggestion, signal?: AbortSignal): Promise<AddressMatch> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (match.point) return { ...match, point: match.point }
  if (!match.reference) throw new AddressSearchError('Chưa lấy được vị trí địa chỉ.')
  const results = await fetchAddress('place', { reference: match.reference }, 'place:' + match.reference, signal, true)
  const result = results.find((item): item is AddressMatch => !!item.point)
  if (!result) throw new AddressSearchError('Chưa lấy được vị trí địa chỉ.')
  return result
}

function waitFor(promise: Promise<void>, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'))
  return new Promise((resolve, reject) => {
    const abort = () => {
      signal?.removeEventListener('abort', abort)
      reject(new DOMException('Aborted', 'AbortError'))
    }
    signal?.addEventListener('abort', abort, { once: true })
    promise.then(resolve, reject).finally(() => signal?.removeEventListener('abort', abort))
  })
}

async function fetchAddress(operation: 'search' | 'reverse' | 'place', body: Record<string, string | number>, key: string, signal?: AbortSignal, waitForSlot = false): Promise<AddressSuggestion[]> {
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  const saved = cache.get(key)
  if (saved && Date.now() - saved.at < 300_000 && Date.now() >= saved.at) return saved.results
  if (waitForSlot) while (inFlight) await waitFor(requestDone, signal)
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
  if (inFlight || (!waitForSlot && lastRequest !== null && Date.now() - lastRequest < 1200)) {
    throw new AddressSearchError('Vui lòng chờ một nhịp trước khi tìm địa chỉ tiếp theo.')
  }
  inFlight = true
  let release!: () => void
  requestDone = new Promise(resolve => { release = resolve })
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  let delay: ReturnType<typeof setTimeout> | undefined
  let timeout: ReturnType<typeof setTimeout> | undefined
  try {
    const pause = waitForSlot && lastRequest !== null ? Math.max(0, 1200 - (Date.now() - lastRequest)) : 0
    if (pause) await waitFor(new Promise(resolve => { delay = setTimeout(resolve, pause) }), controller.signal)
    if (signal?.aborted || controller.signal.aborted) throw new DOMException('Aborted', 'AbortError')
    lastRequest = Date.now()
    timeout = setTimeout(() => controller.abort(), 12_000)
    const value = await apiClient<unknown>('/geocoding/' + operation, { method: 'POST', body: JSON.stringify(body),
      signal: controller.signal, timeoutMs: 12000, expectedStatus: 200 })
    const results = parseResults(value, operation)
    if (controller.signal.aborted) throw new DOMException('Aborted', 'AbortError')
    if (cache.size >= 30) cache.delete(cache.keys().next().value!)
    cache.set(key, { results, at: Date.now() })
    return results
  } catch (error) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError')
    if (error instanceof AddressSearchError) throw error
    if (error instanceof ApiError && error.status === 401) throw new AddressSearchError('Phiên đăng nhập hết hạn. Vui lòng đăng nhập lại.')
    if (error instanceof ApiError && error.status === 403) throw new AddressSearchError('Tài khoản không có quyền tra địa chỉ.')
    if (error instanceof ApiError && [423, 429].includes(error.status)) throw new AddressSearchError('Đã đạt giới hạn tra địa chỉ. Vui lòng thử lại sau.')
    if (error instanceof ApiError && error.code === 'INVALID_RESPONSE') throw new AddressSearchError('Dữ liệu địa chỉ không hợp lệ.')
    throw new AddressSearchError('Chưa kết nối được dịch vụ địa chỉ. Vui lòng thử lại.')

  } finally {
    clearTimeout(delay); clearTimeout(timeout); signal?.removeEventListener('abort', abort); inFlight = false; release()
  }
}
