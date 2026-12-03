import { useAuth } from '../auth/useAuth'
import './customer-api.css'

export function CustomerProfilePage() {
  const { user } = useAuth()
  return <div className="page-container customer-api-page">
    <div className="page-header"><h1 className="page-title">Hồ sơ cá nhân</h1></div>
    <section className="customer-result" aria-label="Thông tin cá nhân">
      <dl className="customer-detail-grid">
        <div><dt>Họ và tên</dt><dd>{user?.displayName || 'Chưa có thông tin'}</dd></div>
        <div><dt>Email</dt><dd>{user?.email || 'Chưa có thông tin'}</dd></div>
      </dl>
      <p className="customer-helper">Liên hệ bộ phận hỗ trợ nếu bạn cần cập nhật thông tin cá nhân.</p>
    </section>
  </div>
}
