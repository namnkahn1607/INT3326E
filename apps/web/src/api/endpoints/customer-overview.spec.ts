import { afterEach, describe, expect, it, vi } from 'vitest'
import { shipmentFixture } from '../../features/customer/shipment-fixture'
import { getCustomerOverview } from './customer-overview'

afterEach(() => vi.unstubAllGlobals())
const snapshot = () => ({ generatedAt: '2026-12-04T00:00:00.000Z',
  counts: { total: 31, CREATED: 0, ASSIGNED: 0, PICKED_UP: 1, DELIVERED: 30, DELIVERY_FAILED: 0, active: 1, completed: 30, overdue: 0 },
  activeShipments: { data: [{ ...shipmentFixture, status: 'PICKED_UP', driverId: shipmentFixture.customerId }], limit: 1, hasMore: false } })
describe('Customer overview contract', () => {
  it('reads the active order snapshot independently of the newest completed orders', async () => {
    const fetcher = vi.fn().mockResolvedValue(Response.json(snapshot())); vi.stubGlobal('fetch', fetcher)
    const result = await getCustomerOverview()
    expect(String(fetcher.mock.calls[0][0])).toContain('/customer/overview?activeLimit=1')
    expect(result.activeShipments.data[0].status).toBe('PICKED_UP'); expect(result.counts.completed).toBe(30)
  })
  it.each(['counts', 'status', 'pagination'])('rejects a malformed %s snapshot', async change => {
    const value = snapshot()
    if (change === 'counts') value.counts.total = 99
    if (change === 'status') value.activeShipments.data[0].status = 'DELIVERED'
    if (change === 'pagination') value.activeShipments.hasMore = true
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json(value)))
    await expect(getCustomerOverview()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})
