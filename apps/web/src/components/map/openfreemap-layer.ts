import { maplibreGL } from '@maplibre/maplibre-gl-leaflet'
import { setWorkerUrl } from 'maplibre-gl'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import 'maplibre-gl/dist/maplibre-gl.css'

// Worker được Vite đóng gói cùng app, không nạp JavaScript từ nguồn bên ngoài.
setWorkerUrl(workerUrl)

export const attribution = '<a href="https://openfreemap.org/">OpenFreeMap</a> © <a href="https://openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
export function createBaseLayer() {
  const layer = maplibreGL({ style: 'https://tiles.openfreemap.org/styles/liberty', attributionControl: false })
  layer.on('add', () => {
    const renderer = layer.getMaplibreMap()
    renderer.on('style.load', () => {
      // Ưu tiên tên Việt/tên địa phương, tránh hiển thị tên đường dịch sang tiếng Anh.
      for (const label of renderer.getStyle().layers) {
        if (label.type === 'symbol' && JSON.stringify(label.layout?.['text-field'])?.includes('"name_en"')) {
          renderer.setLayoutProperty(label.id, 'text-field', ['coalesce', ['get', 'name:vi'], ['get', 'name'], ['get', 'name_en']])
        }
      }
    })
  })
  return layer
}
