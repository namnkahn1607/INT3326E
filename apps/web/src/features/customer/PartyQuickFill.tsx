import { useId, useState } from 'react'
import { parseQuickPartyInfo, type QuickPartyInfo } from './quick-party-info'

export function PartyQuickFill({ kind, disabled, onApply, compact = false }: {
  kind: 'pickup' | 'dropoff'; disabled: boolean; onApply: (info: QuickPartyInfo) => void; compact?: boolean
}) {
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const party = kind === 'pickup' ? 'bên gửi' : 'bên nhận'
  function apply() {
    if (disabled) return
    try { const value = parseQuickPartyInfo(text); onApply(value); setError(''); setText('') }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'Chưa tách được thông tin. Kiểm tra lại nội dung đã dán.') }
  }
  return <details className={'shipment-quick-fill' + (compact ? ' shipment-quick-fill--compact' : '')}>
    <summary aria-label={'Nhập nhanh ' + party}>{compact ? 'Dán nhanh' : 'Nhập nhanh ' + party}</summary>
    <div className="shipment-quick-fill-body">
      <label htmlFor={id}>Dán tên, số điện thoại và địa chỉ từ tin nhắn</label>
      <textarea id={id} name={kind + 'QuickInfo'} rows={3} maxLength={1200} disabled={disabled} value={text}
        placeholder="Nguyễn Văn An 0912345678 Đại học UET Kiều Mai"
        aria-invalid={!!error} aria-describedby={id + '-hint' + (error ? ' ' + id + '-error' : '')}
        onChange={event => { setText(event.target.value); setError('') }} />
      <p className="customer-field-hint" id={id + '-hint'}>Có thể dán một dòng hoặc nhiều dòng có nhãn Tên, SĐT, Địa chỉ, Ghi chú. Sau khi điền, kiểm tra địa chỉ và xác nhận vị trí trên bản đồ.</p>
      {error && <p className="customer-field-error" role="alert" id={id + '-error'}>{error}</p>}
      <button type="button" className="btn btn-outline" disabled={disabled || !text.trim()} onClick={apply}>Tách và điền {party}</button>
    </div>
  </details>
}
