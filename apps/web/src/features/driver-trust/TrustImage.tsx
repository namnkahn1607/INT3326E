import { useEffect, useState } from 'react'
import { getEvidenceImage, getTrustAvatarImage } from '../../api/endpoints/driver-trust'
import './driver-trust.css'

export function TrustImage({ id, shipmentId, label, avatar = false }: { id: string; shipmentId?: string; label: string; avatar?: boolean }) {
  const key = `${shipmentId ?? 'avatar'}:${id}`
  const [state, setState] = useState({ key: '', url: '', failed: false })
  const [revision, setRevision] = useState(0)
  useEffect(() => {
    const controller = new AbortController()
    let url = ''
    void (shipmentId ? getEvidenceImage(shipmentId, id, controller.signal) : getTrustAvatarImage(id, controller.signal)).then(blob => {
      if (controller.signal.aborted) return
      if (blob.type !== 'image/webp') throw new Error('Unexpected image format')
      url = URL.createObjectURL(blob); setState({ key, url, failed: false })
    }).catch(() => { if (!controller.signal.aborted) setState({ key, url: '', failed: true }) })
    return () => { controller.abort(); if (url) URL.revokeObjectURL(url) }
  }, [key, id, shipmentId, revision])
  const current = state.key === key ? state : null
  return <figure className={'trust-photo' + (avatar ? ' trust-photo--avatar' : '')}>
    {current?.url ? <a href={current.url} target="_blank" rel="noreferrer" aria-label={'Mở ảnh ' + label}><img src={current.url} alt={label} /></a>
      : current?.failed ? <div className="trust-image-placeholder"><p>Chưa tải được ảnh.</p><button type="button" className="btn btn-outline" onClick={() => setRevision(value => value + 1)}>Tải lại ảnh</button></div>
        : <div className="trust-image-placeholder" role="status">Đang tải ảnh…</div>}
    <figcaption>{label}</figcaption>
  </figure>
}
