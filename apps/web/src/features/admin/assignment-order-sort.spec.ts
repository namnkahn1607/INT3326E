import { expect, it } from 'vitest'
import { sortAssignmentOrders } from './assignment-order-sort'

it('orders by pickup distance, supports zero coordinates, and changes with the driver point', () => {
  const rows = [
    { id: 'far', pickupLocation: { lat: 1, lng: 0 }, dropoffLocation: { lat: 0, lng: 0 } },
    { id: 'near', pickupLocation: { lat: 0, lng: 0 }, dropoffLocation: { lat: 10, lng: 10 } },
  ]
  expect(sortAssignmentOrders(rows, { lat: 0, lng: 0 }).map(row => row.id)).toEqual(['near', 'far'])
  expect(sortAssignmentOrders(rows, { lat: 1, lng: 0 }).map(row => row.id)).toEqual(['far', 'near'])
  expect(rows.map(row => row.id)).toEqual(['far', 'near'])
})
it('keeps equal-distance orders stable', () => {
  const rows = [{ id: 'a', pickupLocation: { lat: .01, lng: 0 } }, { id: 'b', pickupLocation: { lat: -.01, lng: 0 } }]
  expect(sortAssignmentOrders(rows, { lat: 0, lng: 0 }).map(row => row.id)).toEqual(['a', 'b'])
})
it('keeps the server order without a usable driver point', () => {
  const rows = [{ id: 'a', pickupLocation: { lat: 1, lng: 0 } }, { id: 'b', pickupLocation: { lat: 0, lng: 0 } }]
  expect(sortAssignmentOrders(rows, null)).toBe(rows)
})
