import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ShipmentPriceDetails } from './ShipmentPriceDetails'
import { priceFixture } from '../../features/customer/pricing-fixture'
import { shipmentFixture } from '../../features/customer/shipment-fixture'

const mocks = vi.hoisted(() => ({ role: 'CUSTOMER', price: vi.fn() }))
vi.mock('../../features/auth/useAuth', () => ({ useAuth: () => ({ user: { id: 'customer', role: mocks.role } }) }))
vi.mock('../../api/endpoints/pricing', () => ({ getShipmentPrice: mocks.price }))
let node: HTMLDivElement, root: Root
beforeEach(() => {
  mocks.role = 'CUSTOMER'; mocks.price.mockReset().mockResolvedValue(priceFixture)
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  node = document.createElement('div'); document.body.append(node); root = createRoot(node)
})
afterEach(async () => { await act(async () => root.unmount()); node.remove(); vi.unstubAllGlobals() })
async function render() { await act(async () => root.render(<ShipmentPriceDetails shipmentId={shipmentFixture.id} />)) }
it('shows the confirmed fare and road measurements to Customer without a payout claim', async () => {
  await render()
  expect(node.textContent).toContain('21.000')
  expect(node.textContent).toContain('2,5 km')
  expect(node.textContent).not.toContain('80%')
  expect(node.textContent).toContain('Chưa có thanh toán')
})
it.each(['ADMIN', 'DRIVER'])('shows the stored 20/80 split to %s', async role => {
  mocks.role = role; await render()
  expect(node.textContent).toContain('20%')
  expect(node.textContent).toContain('16.800')
  expect(node.textContent).toContain('80%')
})
it('keeps legacy prices unknown instead of showing zero', async () => {
  mocks.price.mockResolvedValue(null); await render()
  expect(node.textContent).toContain('chưa có cước đã xác nhận')
  expect(node.querySelector('.shipment-price-total')).toBeNull()
})
it('allows retry after a price read error', async () => {
  mocks.price.mockRejectedValueOnce(new Error('unavailable')); await render()
  expect(node.querySelector('[role=alert]')).not.toBeNull()
  await act(async () => node.querySelector('button')!.click())
  expect(node.textContent).toContain('21.000')
})
it('supports a compact driver summary with expandable fare breakdown', async () => {
  mocks.role = 'DRIVER'
  await act(async () => root.render(<ShipmentPriceDetails shipmentId={shipmentFixture.id} compact />))
  expect(node.querySelector('.shipment-price-breakdown--compact')).not.toBeNull()
  expect(node.textContent).toContain('16.800')
  expect(node.textContent).toContain('21.000')
  const disclosure = node.querySelector('details.shipment-price-disclosure')
  expect(disclosure).not.toBeNull()
  expect(disclosure?.textContent).toContain('20%')
})
