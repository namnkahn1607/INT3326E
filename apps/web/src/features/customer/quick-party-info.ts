import { findPhoneNumbersInText, parsePhoneNumberFromString } from 'libphonenumber-js/max'

export interface QuickPartyInfo { name: string; phone: string; address: string; details?: string }
const clean = (value: string) => value.replace(/^[\s,;|:\-–—]+|[\s,;|:\-–—]+$/gu, '').replace(/\s+/gu, ' ')
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/đ/g, 'd')

export function parseQuickPartyInfo(input: string): QuickPartyInfo {
  const text = input.normalize('NFC').replace(/\r\n?/g, '\n').trim()
  if (!text || text.length > 1200) throw new Error('Dán thông tin của một người, tối đa 1.200 ký tự.')
  const phones = findPhoneNumbersInText(text, 'VN')
  // Khi số điện thoại sát số nhà, bộ tìm trong văn bản có thể gom cả hai thành số quá dài.
  // Chỉ tách ranh giới ứng viên Việt Nam; thư viện vẫn quyết định số nào hợp lệ.
  const bounded = /(?<![\d+])(?:\+?84[ .()-]*|0)(?:[35789](?:[ .()-]*\d){8}|2(?:[ .()-]*\d){9})(?!\d)/gu
  for (const match of text.matchAll(bounded)) {
    const startsAt = match.index, endsAt = startsAt + match[0].length
    if (phones.some(phone => startsAt < phone.endsAt && endsAt > phone.startsAt)) continue
    const number = parsePhoneNumberFromString(match[0], 'VN')
    if (number?.country === 'VN' && number.isValid()) phones.push({ number, startsAt, endsAt })
  }
  phones.sort((a, b) => a.startsAt - b.startsAt)
  if (phones.length !== 1) throw new Error(phones.length ? 'Có nhiều số điện thoại. Hãy tách riêng thông tin từng người.' : 'Chưa nhận ra số điện thoại. Kiểm tra lại nội dung đã dán.')
  const found = phones[0]
  if (found.number.country !== 'VN' || found.number.ext) throw new Error('Nhập nhanh hiện hỗ trợ số Việt Nam không có máy lẻ. Số khác có thể nhập trực tiếp vào form.')

  // Nhãn giúp nhận nội dung nhiều dòng hoặc đảo thứ tự; không sửa chính tả tên người.
  const pattern = /(?:^|[\s,;|])((?:họ(?:\s+và)?\s+tên|ho(?:\s+va)?\s+ten|tên|ten)(?:\s+(?:người nhận|người gửi|nguoi nhan|nguoi gui))?|người nhận|người gửi|nguoi nhan|nguoi gui|name|sđt|sdt|số điện thoại|so dien thoai|điện thoại|dien thoai|phone|tel|địa chỉ|dia chi|address|ghi chú|ghi chu|chỉ dẫn|chi dan|notes?)\s*[:：]\s*/giu
  const markers = [...text.matchAll(pattern)].map(match => ({
    start: match.index, end: match.index + match[0].length,
    kind: /^(dia chi|address)$/.test(normalize(match[1])) ? 'address' : /^(ghi chu|chi dan|notes?)$/.test(normalize(match[1])) ? 'details'
      : /^(sdt|so dien thoai|dien thoai|phone|tel)$/.test(normalize(match[1])) ? 'phone' : 'name',
  }))
  const labelled = (kind: string) => {
    const matching = markers.filter(marker => marker.kind === kind)
    if (matching.length > 1) throw new Error('Có nhiều phần thông tin trùng nhau. Hãy dán riêng thông tin của một người.')
    const marker = matching[0]
    if (!marker) return undefined
    const index = markers.indexOf(marker)
    let end = markers[index + 1]?.start ?? text.length
    if (kind === 'name' && found.startsAt >= marker.end && found.startsAt < end) end = found.startsAt
    return clean(text.slice(marker.end, end))
  }
  const phoneLabel = markers.find(marker => marker.kind === 'phone' && marker.start < found.startsAt)
  const name = labelled('name') ?? clean(text.slice(0, phoneLabel?.start ?? found.startsAt))
  const address = labelled('address') ?? clean(text.slice(found.endsAt, markers.find(marker => marker.start >= found.endsAt && marker.kind === 'details')?.start))
  const details = labelled('details')
  if (address.includes(clean(text.slice(found.startsAt, found.endsAt)))) throw new Error('Số điện thoại đang lẫn trong địa chỉ. Hãy thêm nhãn SĐT và Địa chỉ riêng.')
  if (Array.from(name).length < 2 || Array.from(name).length > 100 || /^\d|@|https?:\/\//iu.test(name)) {
    throw new Error('Chưa tách rõ họ tên. Dùng dạng: Tên người, số điện thoại, địa chỉ; hoặc thêm nhãn Tên / SĐT / Địa chỉ.')
  }
  if (Array.from(address).length < 5 || Array.from(address).length > 255) throw new Error('Địa chỉ cần từ 5 đến 255 ký tự. Kiểm tra lại phần địa chỉ đã dán.')
  if (details && Array.from(details).length > 150) throw new Error('Chỉ dẫn cho tài xế tối đa 150 ký tự.')
  // Chuẩn hóa +84 về đầu 0 để dễ đối chiếu; không gửi cả chuỗi dán cho geocoder.
  return { name, phone: '0' + found.number.nationalNumber, address, ...(details ? { details } : {}) }
}
