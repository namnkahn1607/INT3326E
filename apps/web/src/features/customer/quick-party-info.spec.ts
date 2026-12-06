import { expect, it, vi } from 'vitest'
import { parseQuickPartyInfo } from './quick-party-info'

it('splits an unlabelled Vietnamese contact and keeps the public address intact', () => {
  expect(parseQuickPartyInfo('Nguyễn Văn An 0912345678 Đại học UET Kiều Mai')).toEqual({
    name: 'Nguyễn Văn An', phone: '0912345678', address: 'Đại học UET Kiều Mai',
  })
})
it.each(['0912345678', '0912 345 678', '0912.345.678', '+84 912 345 678'])('handles %s immediately before a numbered street address', phone => {
  expect(parseQuickPartyInfo(`Nguyễn Văn An ${phone} 144 Xuân Thủy, Hà Nội`)).toEqual({
    name: 'Nguyễn Văn An', phone: '0912345678', address: '144 Xuân Thủy, Hà Nội',
  })
})
it('handles uppercase labels, reordered lines and private delivery instructions', () => {
  expect(parseQuickPartyInfo('ĐỊA CHỈ: 144 Xuân Thủy, Hà Nội\nSĐT: 0912345678\nHọ và tên: Nguyễn Văn An\nGhi chú: Tầng 2, cổng sau')).toEqual({
    name: 'Nguyễn Văn An', phone: '0912345678', address: '144 Xuân Thủy, Hà Nội', details: 'Tầng 2, cổng sau',
  })
})
it('recognizes common unaccented labels on one line', () => {
  expect(parseQuickPartyInfo('Ten: Nguyen Van An | SDT: 0912345678 | Dia chi: 144 Xuan Thuy, Ha Noi')).toEqual({
    name: 'Nguyen Van An', phone: '0912345678', address: '144 Xuan Thuy, Ha Noi',
  })
})
it('keeps an explicitly labelled shop name with digits', () => {
  expect(parseQuickPartyInfo('Tên: Shop 24h; SĐT: 0912345678; Địa chỉ: 144 Xuân Thủy')).toMatchObject({ name: 'Shop 24h' })
})
it.each([
  '', 'Nguyễn Văn An không có số điện thoại 144 Xuân Thủy',
  'Nguyễn Văn An 0912345678 0987654321 144 Xuân Thủy',
  '0912345678 144 Xuân Thủy', 'Nguyễn Văn An 0912345678',
  'Nguyễn Văn An +1 415 555 2671 144 Xuân Thủy',
  'Tên: An; Tên: Bình; SĐT: 0912345678; Địa chỉ: 144 Xuân Thủy',
  'x'.repeat(1201),
  'Tên: Nguyễn Văn An; Địa chỉ: Đại học UET 0912345678',
])('rejects ambiguous or incomplete text before changing the form: %s', text => {
  expect(() => parseQuickPartyInfo(text)).toThrow()
})
it('does not perform any network lookup while splitting private contact information', () => {
  const fetcher = vi.fn(); vi.stubGlobal('fetch', fetcher)
  try {
    const result = parseQuickPartyInfo('Tên: Nguyễn Văn An\nSĐT: 0912345678\nĐịa chỉ: 144 Xuân Thủy\nGhi chú: Tầng 2')
    expect(result.address).not.toContain('Tầng 2'); expect(result.address).not.toContain('0912345678')
    expect(fetcher).not.toHaveBeenCalled()
  } finally { vi.unstubAllGlobals() }
})
