import { getShipments, type ShipmentQuery } from '../../api/endpoints/shipments'
import type { ShipmentResponse } from '../../types/shipment-api'

function shipmentDeadline(shipment: ShipmentResponse) {
  return shipment.expectedDeliveryAt ? Date.parse(shipment.expectedDeliveryAt) : Number.MAX_SAFE_INTEGER
}

export async function readActiveShipments(query: ShipmentQuery, signal: AbortSignal) {
  const shipments = new Map<string, ShipmentResponse>()
  let cursor: string | undefined
  do {
    const page = await getShipments({ ...query, cursor, limit: 100 }, signal)
    signal.throwIfAborted()
    for (const shipment of page.data) {
      if (shipment.status === 'ASSIGNED' || shipment.status === 'PICKED_UP') shipments.set(shipment.id, shipment)
    }
    cursor = page.pagination.nextCursor ?? undefined
  } while (cursor)
  // The API paginates by creation time, so deadline priority requires all matching active pages.
  return [...shipments.values()].sort((a, b) => Number(b.status === 'PICKED_UP') - Number(a.status === 'PICKED_UP') ||
    shipmentDeadline(a) - shipmentDeadline(b))
}
