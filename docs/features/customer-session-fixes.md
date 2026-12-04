# Sửa tính nhất quán Customer và phiên Driver

Nhánh `tuan-customer-session-fixes`, từ develop1 `27156b9`, ngày 04/12/2026.
Không cần Cloud SQL; dùng SQL/PGlite local. Không triển khai Cloud hoặc chụp ảnh.

## Phạm vi và phối hợp

Nhánh này xử lý tìm kiếm, tổng quan, địa chỉ mặc định, read receipts, khôi phục
tên/ảnh Customer và một phiên đăng nhập Driver. Agent khác phụ trách duyệt
avatar, ảnh minh chứng, báo cáo/khóa Driver; không đổi các luồng đó ở đây.
Phiên Driver được tách module riêng, giữ Firebase disabled/role checks hiện có.

## Tìm kiếm Customer

Từ Tổng quan hoặc danh sách, mã vận đơn đầy đủ được chuẩn hóa và dùng
trackingNumber; tên/SĐT dùng search. Đổi từ khóa xóa cursor, giữ trạng thái,
chip cho phép bỏ riêng. Customer dùng GET /shipments?search=... theo backend
đang có. Driver giữ POST /shipments/search để không thay đổi luồng của agent kia.

Kiểm local: 124 test liên quan đạt, gồm hợp đồng GET Customer, tìm kiếm, điều
hướng và hồi quy các API vận đơn.

## Tổng quan

Đọc `/customer/overview?activeLimit=1`, dùng danh sách active do backend ưu tiên,
không lọc từ 20 đơn mới nhất. Kiểm tra chặt counts, trạng thái và phân trang.
Polling 10 giây, dừng khi trang ẩn, cập nhật khi hiện lại, một request tại một
thời điểm và hủy khi đổi tài khoản. Local 44 test hợp đồng/polling/trang đạt.

## Địa chỉ mặc định

Form tạo đơn đọc địa chỉ server, không dùng cache localStorage cũ. Phản hồi muộn
không ghi đè địa chỉ đã mở/sửa trong modal. Đổi tài khoản hủy request cũ; tạo
đơn khác đọc lại mặc định. Lỗi tải không khóa nhập thủ công, có nút thử lại.
Local 23 test hành trình tạo đơn đạt.

## Danh tính Customer

Provider của toàn khu vực Customer tải tên/ảnh từ settings ngay khi mở trang,
không phải chờ vào Hồ sơ. Hủy theo tài khoản, thu hồi object URL và bỏ phản hồi
cũ nếu hồ sơ vừa được cập nhật. Không đổi avatar Driver của agent kia.
Local 52 test provider/hồ sơ/tổng quan đạt.

## Thông báo đã đọc

Badge đọc `/notifications/unread-count`; mở trang gửi các ID đang hiển thị tới
`PUT /notifications/read-receipts`. Chỉ cập nhật sau ACK, lỗi giữ số chưa đọc
và cho thử lại. Polling đồng bộ thay đổi từ thiết bị khác, không lấy localStorage
làm nguồn dữ liệu. Giữ các kịch bản phân trang cũ và bổ sung kiểm tra ACK lỗi.
Local: 23 test thông báo và hợp đồng biên nhận đạt.
