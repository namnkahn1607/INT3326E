# Ranh giới hai chat ngày 04/12/2026

Người dùng yêu cầu hai chat phối hợp, tự làm local trong lúc người dùng nghỉ.
Chat triển khai minh chứng (root workspace D:/Cloud/INT3326E) nhận:

- Avatar Driver phải được Admin duyệt; giữ ảnh đã duyệt khi có yêu cầu đổi mới.
- Selfie + kiện hàng khi lấy; ảnh kiện hàng khi giao; Customer xem/báo cáo.
- Admin duyệt, xem báo cáo, khóa/mở Driver và xử lý đơn đang giữ.
- Migration 008-driver-trust.sql; module API driver-trust; component riêng ở
  features/driver-trust và api/endpoints/driver-trust; cắm vào DriverLayout,
  DriverShipmentDetailPage, CustomerShipmentDetailPage, AdminDriversPage/App.
- Feature flag DRIVER_TRUST_ENABLED. Dùng bảng driver_restrictions với
  driverId PK, suspended, desiredSuspended, firebaseSynced, reason,
  updatedAt, updatedByUserId. Chặn qua guard/module riêng; cố tránh auth/session.

Chat còn lại nhận năm fix Customer (địa chỉ/tìm kiếm/overview/thông báo/identity)
và yêu cầu mới nhất: chỉ một phiên đăng nhập Driver. Ưu tiên worktree riêng,
không checkout root vì có thay đổi local chưa commit. Tránh số migration 008.
Điểm giao nhỏ: AutoDispatchRepository cần loại Driver bị khóa; chat minh chứng
thêm helper eligibility, chat session sửa ownership phiên; ghép thủ công ở cuối.

Cập nhật theo yêu cầu mới nhất: toàn bộ UI chọn chế độ nhận đơn và các thay
đổi standby GPS/adapter/gia hạn lease do chat minh chứng thêm trước đó đã gỡ.
Thành viên khác phụ trách phần này; không đưa vào phạm vi Driver trust.

Không cần Cloud SQL; test PGlite/local. Không thay Cloud/IAM. Người dùng cho phép
test rộng/toàn repo và không cần hỏi lại. Phần minh chứng giữ local chưa commit/
push theo chỉ dẫn chat này. Các thay đổi tài liệu, .env.example và load scripts
có từ trước phải được bảo toàn, không stage/commit chung.

Đã thử gửi tool send_message_to_thread tới chat 01a107b4-02df-70e2-8a13-ae4a508ee10c
nhưng tool trả "already has an active writer". File này ghi ranh giới trong lúc
chờ kênh nhắn khả dụng, không thay quyền/phạm vi người dùng giao cho chat kia.

Theo yêu cầu push `tuan` và merge `develop1` tiếp theo, đã ghép nền
`develop1@2473b08` trong worktree riêng, không checkout workspace gốc.
Giữ nguyên năm sửa Customer và mã claim/renew Driver session của thành viên
khác. Driver trust bổ sung thu hồi lease khi Admin khóa/mở tài khoản, với
17 test minh chứng bật cả khóa phiên và 7 test phiên hiện có cùng đạt.
Không đưa UI chọn chế độ nhận đơn hoặc các thay đổi local ngoài phạm vi vào commit.
