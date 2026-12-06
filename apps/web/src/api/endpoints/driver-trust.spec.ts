import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../client'
import { createDriverReport, getDriverTrustConfig, getShipmentEvidence, reviewDriverAvatar, submitDriverAvatar, uploadShipmentEvidence } from './driver-trust'
import { trustPending, trustReference, trustSelfie, trustShipmentId, trustSummary } from '../../features/driver-trust/trust-fixtures.test-helper'

vi.mock('../client', async original => ({ ...await original<object>(), apiClient: vi.fn() }))
beforeEach(() => vi.mocked(apiClient).mockReset())
describe('Driver trust API contracts', () => {
  it('validates feature configuration instead of treating malformed responses as disabled', async () => {
    vi.mocked(apiClient).mockResolvedValue({ enabled: false }); expect(await getDriverTrustConfig()).toEqual({ enabled: false })
    vi.mocked(apiClient).mockResolvedValue({ enabled: 'false' }); await expect(getDriverTrustConfig()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('uploads an avatar only as a pending submission', async () => {
    vi.mocked(apiClient).mockResolvedValue(trustPending)
    const file = new File(['image'], 'portrait.jpg', { type: 'image/jpeg' })
    const result = await submitDriverAvatar(file)
    expect(result.status).toBe('PENDING')
    const [path, options] = vi.mocked(apiClient).mock.calls[0]
    expect(path).toBe('/drivers/me/avatar-submissions'); expect(options?.method).toBe('POST')
    expect((options?.body as FormData).get('file')).toBe(file)
  })
  it('binds proof uploads to a shipment and an explicit evidence kind without supplying actor IDs', async () => {
    vi.mocked(apiClient).mockResolvedValue(trustSelfie)
    await uploadShipmentEvidence(trustShipmentId, 'PICKUP_SELFIE', new Blob(['capture'], { type: 'image/jpeg' }))
    const [path, options] = vi.mocked(apiClient).mock.calls[0]
    expect(path).toBe(`/shipments/${trustShipmentId}/evidence/PICKUP_SELFIE`)
    expect([...((options?.body as FormData).keys())]).toEqual(['file'])
  })
  it.each([{ ...trustSummary, shipmentId: 'wrong' }, { ...trustSummary, references: [{}] }, { ...trustSummary, evidence: [{ ...trustSelfie, kind: 'OTHER' }] }])('rejects malformed or wrong-scope proof metadata %j', async value => {
    vi.mocked(apiClient).mockResolvedValue(value)
    await expect(getShipmentEvidence(trustShipmentId)).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('does not accept a different photo kind after upload', async () => {
    vi.mocked(apiClient).mockResolvedValue(trustSelfie)
    await expect(uploadShipmentEvidence(trustShipmentId, 'DELIVERY_PARCEL', new Blob())).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
  it('reports against a recorded assignment instead of accepting a Driver supplied by Customer', async () => {
    const report = { id: '40a00000-0000-4000-8000-000000000001', referenceId: trustReference.id, state: 'OPEN', description: 'Cần xác minh tài xế', resolution: null, createdAt: '2026-12-04T00:05:00Z', updatedAt: '2026-12-04T00:05:00Z' }
    vi.mocked(apiClient).mockResolvedValue(report)
    await createDriverReport(trustShipmentId, trustReference.id, report.description)
    expect(JSON.parse(String(vi.mocked(apiClient).mock.calls[0][1]?.body))).toEqual({ referenceId: trustReference.id, description: report.description })
  })
  it('approves precisely the photo being reviewed', async () => {
    vi.mocked(apiClient).mockResolvedValue({ ...trustPending, status: 'APPROVED', reviewedAt: '2026-12-04T00:06:00Z' })
    await reviewDriverAvatar(trustPending.id, 'APPROVED', '')
    expect(apiClient).toHaveBeenCalledWith(`/admin/driver-trust/avatar-submissions/${trustPending.id}/review`, expect.objectContaining({ body: JSON.stringify({ decision: 'APPROVED' }) }))
  })
})
