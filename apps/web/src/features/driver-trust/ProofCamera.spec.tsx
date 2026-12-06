import { StrictMode, act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProofCamera } from './ProofCamera'

let root: Root, node: HTMLDivElement
const getCamera = vi.fn(), save = vi.fn(), close = vi.fn(), stops: ReturnType<typeof vi.fn>[] = []
function camera() { const stop = vi.fn(); stops.push(stop); return { getTracks: () => [{ stop }] } as unknown as MediaStream }
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true); vi.stubGlobal('isSecureContext', true)
  getCamera.mockReset().mockImplementation(async () => camera()); save.mockReset().mockResolvedValue(undefined); close.mockReset(); stops.length = 0
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: getCamera } })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined)
  vi.spyOn(HTMLVideoElement.prototype, 'videoWidth', 'get').mockReturnValue(640)
  vi.spyOn(HTMLVideoElement.prototype, 'videoHeight', 'get').mockReturnValue(480)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage: vi.fn() } as unknown as CanvasRenderingContext2D)
  vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(callback => callback(new Blob(['capture'], { type: 'image/jpeg' })))
  class CameraTestURL extends URL { static createObjectURL = vi.fn().mockReturnValue('blob:camera-test'); static revokeObjectURL = vi.fn() }
  vi.stubGlobal('URL', CameraTestURL)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals() })
async function render() { await act(async () => root.render(<StrictMode><ProofCamera kind="PICKUP_SELFIE" label="Ảnh rõ mặt tài xế" onUse={save} onClose={close} /></StrictMode>)) }
async function click(text: string) { await act(async () => [...node.querySelectorAll('button')].find(button => button.textContent === text)!.click()) }
describe('Camera proof capture lifecycle', () => {
  it('opens the front camera without a microphone and uploads only after explicit confirmation', async () => {
    await render(); expect(getCamera).toHaveBeenCalledWith(expect.objectContaining({ audio: false, video: expect.objectContaining({ facingMode: { ideal: 'user' } }) }))
    await click('Chụp ảnh'); expect(node.querySelector('img')?.getAttribute('alt')).toContain('Xem trước')
    expect(save).not.toHaveBeenCalled(); await click('Sử dụng ảnh')
    expect(save).toHaveBeenCalledOnce(); expect(save).toHaveBeenCalledWith(expect.any(Blob), expect.any(AbortSignal)); expect(close).toHaveBeenCalledOnce()
    expect(stops.every(stop => stop.mock.calls.length > 0)).toBe(true)
  })
  it('offers retry when camera permission is denied', async () => {
    getCamera.mockRejectedValue(new DOMException('denied', 'NotAllowedError'))
    await render(); expect(node.querySelector('[role=alert]')?.textContent).toContain('cho phép dùng camera')
    expect(node.textContent).toContain('Thử lại camera'); expect(save).not.toHaveBeenCalled()
  })
  it('retains a preview for retry when upload fails', async () => {
    save.mockRejectedValueOnce(new Error('unavailable')); await render(); await click('Chụp ảnh'); await click('Sử dụng ảnh')
    expect(node.querySelector('img')).not.toBeNull(); expect(node.querySelector('[role=alert]')).not.toBeNull()
    await click('Sử dụng ảnh'); expect(save).toHaveBeenCalledTimes(2)
  })
  it('allows another capture after the browser fails to encode an image', async () => {
    vi.mocked(HTMLCanvasElement.prototype.toBlob).mockImplementationOnce(callback => callback(null))
    await render(); await click('Chụp ảnh')
    expect(node.querySelector('[role=alert]')?.textContent).toContain('thử chụp lại')
    expect(save).not.toHaveBeenCalled(); await click('Chụp ảnh')
    expect(node.querySelector('img')).not.toBeNull()
  })
  it('stops a late camera grant after the account/page has gone away', async () => {
    const pending: ((value: MediaStream) => void)[] = []
    getCamera.mockImplementation(() => new Promise(resolve => pending.push(resolve)))
    await render(); await act(async () => root.render(null))
    await act(async () => pending.forEach(resolve => resolve(camera())))
    expect(stops.every(stop => stop.mock.calls.length > 0)).toBe(true); expect(save).not.toHaveBeenCalled()
  })
  it('aborts an in-flight upload when unmounted', async () => {
    save.mockImplementation(() => new Promise(() => {})); await render(); await click('Chụp ảnh'); await click('Sử dụng ảnh')
    const signal = save.mock.calls[0][1] as AbortSignal
    await act(async () => root.render(null)); expect(signal.aborted).toBe(true); expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:camera-test')
  })
})
