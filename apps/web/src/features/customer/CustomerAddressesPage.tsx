import { useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/useAuth'
import { ShipmentAddressModal, type ShipmentAddressValue } from './ShipmentAddressModal'
import { defaultAddressKey, emptyDefaultAddress, readDefaultAddress } from './customer-address'
import './customer-api.css'

export function CustomerAddressesPage() {
  const { user } = useAuth()
  return <Addresses key={user?.id} userId={user?.id} />
}

function Addresses({ userId }: { userId?: string }) {
  const [address, setAddress] = useState(() => readDefaultAddress(userId))
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState(false)
  function save(value: ShipmentAddressValue) {
    if (!userId) return
    try {
      localStorage.setItem(defaultAddressKey(userId), JSON.stringify(value))
      setAddress(value); setError(false)
    } catch { setError(true) }
    setEditing(false)
  }
  function remove() {
    if (!userId) return
    try { localStorage.removeItem(defaultAddressKey(userId)); setAddress(null); setError(false) }
    catch { setError(true) }
  }
  return <div className="page-container customer-api-page">
    <div className="page-header"><h1 className="page-title">Sổ địa chỉ mặc định</h1></div>
    <section className="customer-result">
      <h2>Địa chỉ lấy hàng mặc định</h2>
      {address ? <p>{[address.details, address.street, address.area].filter(Boolean).join(', ')}</p>
        : <p>Chưa có địa chỉ mặc định. Thêm địa chỉ để tạo đơn nhanh hơn.</p>}
      <p className="customer-helper">Địa chỉ được lưu cho tài khoản của bạn trên trình duyệt này và điền sẵn khi tạo đơn mới.</p>
      {error && <p role="alert" className="customer-error">Chưa lưu được thay đổi. Hãy cho phép trình duyệt lưu dữ liệu rồi thử lại.</p>}
      <div className="form-actions">
        <button type="button" className="btn btn-primary" disabled={!userId} onClick={() => setEditing(true)}>{address ? 'Sửa địa chỉ' : 'Thêm địa chỉ'}</button>
        {address && <><button type="button" className="btn btn-outline" onClick={remove}>Xóa địa chỉ</button><Link className="btn btn-outline" to="/customer/create">Tạo đơn mới</Link></>}
      </div>
    </section>
    {editing && <ShipmentAddressModal kind="pickup" value={address ?? emptyDefaultAddress} onSave={save} onClose={() => setEditing(false)} />}
  </div>
}
