import { beforeEach, describe, expect, it, vi } from 'vitest'
import { apiClient } from '../client'
import { getDriverProfile } from './driver-profile'

vi.mock('../client', async original => ({ ...await original<object>(), apiClient: vi.fn() }))

beforeEach(() => vi.mocked(apiClient).mockReset())

describe('Driver profile API endpoint', () => {
  it('reads the signed-in driver profile and trims name and phone', async () => {
    vi.mocked(apiClient).mockResolvedValue({
      id: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      fullName: ' Nguyễn Văn An ',
      email: 'driver@example.test',
      phone: ' 0901234567 ',
      createdAt: '2026-12-01T08:00:00.000Z',
    })
    const signal = new AbortController().signal
    await expect(getDriverProfile(signal)).resolves.toEqual({
      id: 'usr_01ARZ3NDEKTSV4RRFFQ69G5FAV',
      fullName: 'Nguyễn Văn An',
      email: 'driver@example.test',
      phone: '0901234567',
      createdAt: '2026-12-01T08:00:00.000Z',
    })
    expect(apiClient).toHaveBeenCalledWith('/drivers/me', { signal, expectedStatus: 200 })
  })

  it.each([
    null,
    {},
    { id: 'usr_1', fullName: '   ', email: 'a@b.c', phone: null, createdAt: '2026-12-01T08:00:00.000Z' },
    { id: 'usr_1', fullName: 'An', email: 'a@b.c', phone: 901234567, createdAt: '2026-12-01T08:00:00.000Z' },
    { id: 'usr_1', fullName: 'An', email: 'a@b.c', phone: null, createdAt: 'not-a-date' },
  ])('rejects malformed profile payload %j', async payload => {
    vi.mocked(apiClient).mockResolvedValue(payload)
    await expect(getDriverProfile()).rejects.toMatchObject({ code: 'INVALID_RESPONSE' })
  })
})
