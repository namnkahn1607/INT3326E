import { Icon } from '../../components/ui/Icon'

export function DriverPendingStats({ count }: { count: number | null }) {
  const hasPending = count !== null && count > 0
  const state = count === null ? 'loading' : hasPending ? 'pending' : 'empty'
  const note = count === null
    ? 'Đang kiểm tra đề nghị phân công…'
    : hasPending
      ? 'Chấp nhận hoặc từ chối trong 30 giây trước khi hết hạn.'
      : 'Hiện chưa có đề nghị mới đang chờ bạn phản hồi.'

  return <section className="driver-pending-stats" aria-label="Thống kê đơn chờ phản hồi">
    <div className="driver-stat-card driver-pending-card" data-tone="pending" data-state={state}
      aria-label={`Đơn chờ phản hồi: ${count === null ? 'đang tải' : `${count} đơn`}`}>
      <span className="driver-stat-icon" aria-hidden="true"><Icon name="clock" /></span>
      <span className="driver-stat-label">
        <span>Chờ phản hồi</span>
        {hasPending && <span className="driver-stat-pill">Cần xác nhận</span>}
      </span>
      <span className="driver-stat-note">{note}</span>
      <span className="driver-stat-metric">
        <strong className="driver-stat-value">{count === null ? '—' : count}</strong>
        {count !== null && <span className="driver-stat-unit" aria-hidden="true">đơn</span>}
      </span>
    </div>
  </section>
}
