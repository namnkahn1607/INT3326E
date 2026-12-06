import { calculateHaversineDistance } from '@parcelflow/types'
import type { Coordinates, ShipmentResponse } from '../../types/shipment-api'

export function sortAssignmentOrders<T extends Pick<ShipmentResponse, 'pickupLocation'>>(orders: T[], location: Coordinates | null): T[] {
  if (!location) return orders
  return orders.map((order, index) => ({ order, index, distance: calculateHaversineDistance(location, order.pickupLocation) }))
    .sort((a, b) => a.distance - b.distance || a.index - b.index).map(item => item.order)
}
