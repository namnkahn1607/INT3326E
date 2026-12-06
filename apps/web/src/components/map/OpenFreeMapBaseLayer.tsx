import { useEffect, useState } from 'react'
import { DomEvent } from 'leaflet'
import { useMap } from 'react-leaflet'

export function OpenFreeMapBaseLayer() {
  const map = useMap()
  const [revision, setRevision] = useState(0)
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading')
  useEffect(() => {
    let live = true
    let dispose: (() => void) | undefined
    const timer = setTimeout(() => { if (live) setStatus('error') }, 12_000)
    // Chỉ tải bộ vẽ khi bản đồ xuất hiện; GPS mới không khởi tạo lại bản đồ.
    import('./openfreemap-layer').then(({ createBaseLayer, attribution }) => {
      if (!live) return
      const layer = createBaseLayer()
      map.attributionControl.addAttribution(attribution)
      dispose = () => { layer.remove(); map.attributionControl.removeAttribution(attribution) }
      layer.addTo(map)
      const renderer = layer.getMaplibreMap()
      renderer.on('load', () => { if (live) { clearTimeout(timer); setStatus('ready') } })
      renderer.on('error', () => { if (live) { clearTimeout(timer); setStatus('error') } })
    }).catch(() => { if (live) { clearTimeout(timer); setStatus('error') } })
    return () => { live = false; clearTimeout(timer); dispose?.() }
  }, [map, revision])

  if (status === 'ready') return null
  return <div className="interactive-map-status" role="status" data-map-provider="OpenFreeMap"
    ref={element => { if (element) { DomEvent.disableClickPropagation(element); DomEvent.disableScrollPropagation(element) } }}>
    <span>{status === 'loading' ? 'Đang tải bản đồ…' : 'Chưa tải được bản đồ. Kiểm tra mạng và hỗ trợ WebGL của trình duyệt.'}</span>
    {status === 'error' && <button type="button" onClick={() => { setStatus('loading'); setRevision(value => value + 1) }}>Thử tải lại</button>}
  </div>
}
