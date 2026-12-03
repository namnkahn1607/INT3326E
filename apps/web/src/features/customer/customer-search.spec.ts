import { describe, expect, it } from 'vitest'
import { customerSearch } from './customer-search'

describe('Customer search routing', () => {
  it('normalizes a complete tracking code and clears free-text search', () => {
    expect(customerSearch(' pf20261018abc234 ')).toEqual({ trackingNumber: 'PF20261018ABC234', search: '' })
  })
  it.each(['Nguyễn Văn An', '090 123 4567', 'PF2026'])('routes %s to recipient search rather than invalid tracking', text => {
    expect(customerSearch(text)).toEqual({ trackingNumber: '', search: text })
  })
  it('clears both filters for an empty search', () => expect(customerSearch('   ')).toEqual({ trackingNumber: '', search: '' }))
})
