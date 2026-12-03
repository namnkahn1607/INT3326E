# Hồ sơ Customer — 04/12/2026

Trang `/customer/profile` dùng layout chung, không có hero hoặc breadcrumb.
Hai card 4/8 trên desktop; xếp chồng trên mobile, menu thành tab ngang.
Sidebar chỉ có Thông tin cá nhân và Đổi mật khẩu & Bảo mật. Địa chỉ mặc định
nằm trong phần Thông tin cá nhân, quản lý qua dialog chọn địa chỉ/bản đồ.

## Giao diện và dữ liệu

- Tên, email, SĐT, tên cửa hàng, số đơn đã tạo và năm tham gia lấy từ API.
  Email chỉ đọc; tên/SĐT/cửa hàng lưu khi thay đổi, báo thành công sau response.
- Đổi/xóa ảnh đại diện qua API riêng tư. Navbar cập nhật tên/ảnh ngay;
  đổi tài khoản hủy request cũ và thu hồi object URL của ảnh.
- Địa chỉ và tọa độ lưu/xóa trên server theo tài khoản. Khi lỗi giữ dialog
  và dữ liệu đang nhập; không tự tải địa chỉ local cũ lên server.
- Đổi mật khẩu xác thực lại bằng Firebase, kiểm tra tài khoản không đổi trước
  khi ghi. Badge xác thực SĐT chỉ hiện khi khớp số đã xác thực trên Firebase.
- Chuyển tab hỗ trợ bàn phím, trạng thái focus và giảm chuyển động. Footer có
  điều khiển tạm dừng nền động. Không dùng dữ liệu mẫu của ảnh trong production.

## Backend và triển khai

[Hợp đồng](../contracts/api-contract.md) · [OpenAPI](../openapi.json).
Áp dụng SQL 003 rồi 004 trước khi bật giao diện mới trên database hiện có.
004 chỉ tạo `customer_profile_settings`; không sửa bảng đơn hoặc phân công.
Ảnh JPG/PNG/WebP ≤2 MiB được xử lý bằng `sharp`, lưu WebP 256×256 trong SQL,
không lưu EXIF/tên file. Lockfile gốc và API đều có dependency native tương ứng.
Docker tiếp tục dùng `npm ci --workspaces=false`, không copy node_modules từ Windows.

## Kiểm tra và giới hạn

Kiểm tra local bằng Vitest web và Nest HTTP/PGlite với Firebase fixture;
không nghiệm thu Firebase Auth hoặc Cloud SQL thật. Chi tiết kết quả nằm ở
mục hồ sơ trong danh sách tính năng và điều phối tuần 11. Chỉ chạy kiểm tra
liên quan theo yêu cầu người dùng; lượt kiểm tổng thể sẽ chạy khi được yêu cầu.
Kiểm bố cục bằng DOM, không tạo ảnh minh chứng.

Trang địa chỉ cũ và prefill tạo đơn hiện vẫn dùng lưu trữ trên trình duyệt;
thông báo và adapter tìm kiếm cũ cũng chưa được chuyển trong phạm vi hồ sơ.
Không tự đồng bộ hai nguồn hoặc ghi đè dữ liệu local.
