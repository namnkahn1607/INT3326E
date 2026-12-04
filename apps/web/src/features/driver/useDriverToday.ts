import { useEffect, useState } from 'react'
import { getShipments } from '../../api/endpoints/shipments'
import type { ShipmentResponse } from '../../types/shipment-api'
import { driverShipmentError } from './driver-shipment-error'
import { watchDriverResume } from './driver-resume'

export type ActiveStatus = 'PICKED_UP' | 'ASSIGNED'

export type DriverTodayState = {
  groups: { delivering: ShipmentResponse[]; awaitingPickup: ShipmentResponse[] } | null
  error: string
}

function deadline(shipment: ShipmentResponse) {
  return shipment.expectedDeliveryAt === null ? Number.MAX_SAFE_INTEGER : Date.parse(shipment.expectedDeliveryAt)
}

async function readActiveShipments(status: ActiveStatus, signal: AbortSignal) {
  const shipments = new Map<string, ShipmentResponse>()
  let cursor: string | undefined
  do {
    const page = await getShipments({ status, limit: 100, cursor, driverView: 'active' }, signal)
    signal.throwIfAborted()
    for (const shipment of page.data) {
      if (shipment.status === status) shipments.set(shipment.id, shipment)
    }
    cursor = page.pagination.nextCursor ?? undefined
  } while (cursor)
  return [...shipments.values()].sort((a, b) => deadline(a) - deadline(b))
}

export function useDriverToday(reload: number, enabled: boolean) {
  const [today, setToday] = useState<DriverTodayState>({ groups: null, error: '' })

  useEffect(() => {
    if (!enabled) return
    let pending: AbortController | null = null
    async function refresh() {
      if (pending) return
      const controller = new AbortController()
      pending = controller
      const { signal } = controller
      try {
        const [delivering, assigned] = await Promise.all([
          readActiveShipments('PICKED_UP', signal), readActiveShipments('ASSIGNED', signal),
        ])
        if (signal.aborted) return
        // A pickup between the two reads can put the same shipment in both responses.
        const deliveringIds = new Set(delivering.map(shipment => shipment.id))
        const awaitingPickup = assigned.filter(shipment => !deliveringIds.has(shipment.id))
        setToday({ groups: { delivering, awaitingPickup }, error: '' })
      } catch (cause) {
        if (signal.aborted) return
        setToday({ groups: null, error: driverShipmentError(cause) })
        controller.abort()
      } finally {
        pending = null
      }
    }

    const stopWatching = watchDriverResume(refresh)
    void refresh()
    return () => { stopWatching(); pending?.abort() }
  }, [enabled, reload])

  return today
}
