import { useCallback, useEffect, useRef, useState } from 'react'
import type { EvidenceKind } from '../../api/endpoints/driver-trust'
import { driverTrustError } from './useDriverTrust'

export function ProofCamera({ kind, label, onUse, onClose }: {
  kind: EvidenceKind; label: string; onUse: (blob: Blob, signal: AbortSignal) => Promise<void>; onClose: () => void
}) {
  const video = useRef<HTMLVideoElement>(null), stream = useRef<MediaStream | null>(null)
  const opening = useRef<AbortController | null>(null), active = useRef(false), previewUrl = useRef(''), capturing = useRef(false)
  const upload = useRef<AbortController | null>(null)
  const [phase, setPhase] = useState<'opening' | 'live' | 'preview' | 'uploading' | 'error'>('opening')
  const [blob, setBlob] = useState<Blob | null>(null), [url, setUrl] = useState(''), [error, setError] = useState('')
  const stop = useCallback(() => { stream.current?.getTracks().forEach(track => track.stop()); stream.current = null }, [])
  const open = useCallback(() => {
    opening.current?.abort()
    const controller = new AbortController(); opening.current = controller
    const request = window.isSecureContext && navigator.mediaDevices?.getUserMedia
      ? navigator.mediaDevices.getUserMedia({ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: { ideal: kind === 'PICKUP_SELFIE' ? 'user' : 'environment' } } })
      : Promise.reject(new Error('Camera unavailable'))
    return request.then(camera => {
      if (!active.current || controller.signal.aborted) { camera.getTracks().forEach(track => track.stop()); return }
      stop(); stream.current = camera
      if (video.current) { video.current.srcObject = camera; void video.current.play().catch(() => {}) }
      setPhase('live'); setError('')
    }).catch(() => {
      if (active.current && !controller.signal.aborted) { setPhase('error'); setError('Chưa mở được camera. Hãy cho phép dùng camera và mở ParcelFlow qua HTTPS hoặc localhost.') }
    })
  }, [kind, stop])
  useEffect(() => {
    active.current = true; void open()
    return () => { active.current = false; opening.current?.abort(); stop(); upload.current?.abort(); if (previewUrl.current) URL.revokeObjectURL(previewUrl.current) }
  }, [open, stop])
  async function capture() {
    if (capturing.current || phase !== 'live') return
    const camera = video.current
    if (!camera?.videoWidth || !camera.videoHeight) { setError('Camera chưa sẵn sàng. Vui lòng đợi rồi chụp lại.'); return }
    const canvas = document.createElement('canvas'), ratio = Math.min(1, 1600 / Math.max(camera.videoWidth, camera.videoHeight))
    canvas.width = Math.round(camera.videoWidth * ratio); canvas.height = Math.round(camera.videoHeight * ratio)
    const context = canvas.getContext('2d')
    if (!context) { setError('Trình duyệt chưa tạo được ảnh. Vui lòng thử lại.'); return }
    capturing.current = true
    try {
      context.drawImage(camera, 0, 0, canvas.width, canvas.height)
      const image = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, 'image/jpeg', .88))
      if (!active.current) return
      if (!image) throw new Error('Empty capture')
      const nextUrl = URL.createObjectURL(image)
      stop(); if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
      previewUrl.current = nextUrl; setBlob(image); setUrl(nextUrl); setPhase('preview'); setError('')
    } catch {
      if (active.current) setError('Chưa tạo được ảnh từ camera. Vui lòng thử chụp lại.')
    } finally { capturing.current = false }
  }
  function retake() {
    if (previewUrl.current) URL.revokeObjectURL(previewUrl.current)
    previewUrl.current = ''; setUrl(''); setBlob(null); setError(''); setPhase('opening'); void open()
  }
  async function save() {
    if (!blob || phase === 'uploading') return
    const controller = new AbortController(); upload.current = controller; setPhase('uploading'); setError('')
    try { await onUse(blob, controller.signal); if (active.current && !controller.signal.aborted) onClose() }
    catch (cause) { if (active.current && !controller.signal.aborted) { setPhase('preview'); setError(driverTrustError(cause)) } }
  }
  return <section className="trust-camera" aria-label={'Chụp ' + label} aria-busy={phase === 'opening' || phase === 'uploading'}>
    <h3>{label}</h3>
    <video ref={video} autoPlay playsInline muted hidden={!!url} aria-label={'Camera ' + label} />
    {url && <img src={url} alt={'Xem trước ' + label} />}
    {phase === 'opening' && <p role="status">Đang mở camera…</p>}
    {error && <p role="alert">{error}</p>}
    <div className="trust-actions">
      {phase === 'live' && <button type="button" className="btn btn-primary" onClick={() => void capture()}>Chụp ảnh</button>}
      {(phase === 'preview' || phase === 'uploading') && <>
        <button type="button" className="btn btn-primary" disabled={phase === 'uploading'} onClick={() => void save()}>{phase === 'uploading' ? 'Đang tải ảnh…' : 'Sử dụng ảnh'}</button>
        <button type="button" className="btn btn-outline" disabled={phase === 'uploading'} onClick={retake}>Chụp lại</button>
      </>}
      {phase === 'error' && <button type="button" className="btn btn-outline" onClick={retake}>Thử lại camera</button>}
      <button type="button" className="btn btn-outline" disabled={phase === 'uploading'} onClick={onClose}>Đóng camera</button>
    </div>
  </section>
}
