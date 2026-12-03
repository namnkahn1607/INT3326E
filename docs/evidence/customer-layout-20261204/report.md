# Kiểm tra layout Customer — 04/12/2026

Môi trường: local; HTTP/Auth fixture cho browser và unit, Nest HTTP/PGlite
cho integration. Không deploy Cloud, không sửa API/schema hoặc dữ liệu Cloud.

## Routing và hành vi

- Tất cả route Customer có một layout và navbar ba tab, kể cả tạo đơn,
  chi tiết, thông báo, hồ sơ và địa chỉ mặc định.
- `/customer/history` redirect replace tới `/customer/shipments`, giữ query;
  Back quay về trang trước đường dẫn cũ. Guard vẫn chặn sai role/chưa đăng nhập.
- Badge dựa trên thông báo API thật; đếm qua phân trang, giới hạn hiển thị `99+`,
  đánh dấu trang đã xem, cô lập tài khoản, hủy request cũ khi đổi tài khoản/rời trang.
- Địa chỉ mặc định lưu/xóa theo tài khoản, điền sẵn form tạo đơn, giữ điểm bản đồ
  và khu vực để sửa lại. Không gửi đơn khi lưu địa chỉ. Dữ liệu lưu sai hoặc
  trình duyệt từ chối lưu không gây báo thành công giả.
- Dropdown có ba mục, đóng bằng Escape, chuyển trang, bấm/focus ra ngoài.
- Tiếng Việt thay nội dung quảng bá tiếng Anh và thông báo kỹ thuật;
  lịch sử Customer giữ vai trò, trạng thái, thời gian và lý do, ẩn ID tài khoản.

## Kiểm chứng giao diện

- Chrome local fixture, 1440×1000: nền computed `rgb(255,255,255)`, viền navbar
  `rgb(229,231,235)`, CTA `rgb(24,24,27)`, ba tab và badge `3`, không tràn ngang.
  Đã xem ảnh chụp toàn trang qua công cụ trình duyệt.
- 390×844: đã xem dropdown đủ ba mục trong viewport. Sau điều chỉnh khoảng
  cách/font mobile, DOM xác nhận logo, CTA và avatar cùng hàng; CTA cao 44px,
  menu avatar cao 44px, không tràn ngang. Navbar nằm ở hàng thứ hai.
- Đã xác nhận Escape trả focus về avatar; bấm ra ngoài đóng dropdown.
- Reduced motion bật khi kiểm browser. Unit xác nhận pause trang Tổng quan
  giữ qua điều hướng và giao diện vẫn mở được khi localStorage bị chặn.
- Browser xác nhận badge `3` trước khi mở Thông báo; sau khi ba thông báo
  được hiển thị thì badge ẩn. Dấu đã đọc lưu đủ ba ID trong tài khoản fixture.

## Trang Tổng quan theo ảnh tham chiếu

- 1366×768, 768×1024 và 390×844, Chrome local với Auth/HTTP fixture và reduced motion:
  lời chào “Xin chào, Minh Anh”, đúng nội dung hero tiếng Việt, nút tìm kiếm
  computed `rgb(24,24,27)`, ảnh kiện hàng/đường nét đứt và bốn bước giao hàng.
- Không tràn ngang ở cả ba kích thước. Mobile xếp card dưới hero, giữ thanh
  tiến trình ngang; icon copy 44×44px có tên truy cập “Sao chép mã vận đơn”.
- Clipboard fixture nhận đúng `PF20261018ABC234`; UI hiện “Đã sao chép mã vận đơn”.
  Unit kiểm thêm lỗi quyền clipboard, bấm lặp, đổi tài khoản khi đang chờ,
  tự ẩn phản hồi và không phát sinh request lấy đơn thêm khi copy.
- Ảnh đã xem và lưu: [desktop 1366px](overview-1366.webp), [mobile 390px](overview-390.webp).
  Các ảnh là fixture local, không dùng làm bằng chứng Cloud.

## Lệnh kiểm tra

- `npm run check` đạt local: 201 Worker/shared/load, 2 health/e2e, 531 API,
  727 web; tổng 1.461 test đạt và 137 ca cần môi trường riêng bỏ qua.
  Lint, typecheck và build đều đạt. Chạy với `VITEST_MAX_WORKERS=1`,
  `VITEST_MAX_THREADS=1`, `VITEST_MIN_THREADS=1` để giới hạn tải local.
- 47 test tập trung cho Tổng quan, profile parser và lifecycle đã đạt trước
  gate cuối; gồm clipboard và fallback tên, không chỉ snapshot giao diện.
- `npm run test:integration --workspace=@parcelflow/web` đạt 19/19 với
  `VITEST_MAX_WORKERS=1`, chạy riêng sau gate. Dùng Nest HTTP/PGlite SQL,
  Firebase và chọn địa chỉ fixture, không thay nghiệm thu Cloud.

## Giới hạn

- Thông báo đã đọc và địa chỉ mặc định chỉ lưu ở trình duyệt hiện tại; chưa
  đồng bộ server/thiết bị. Hồ sơ chỉ hiển thị thông tin tài khoản đã có.
- Tên đầy đủ chỉ hiển thị khi API cung cấp `fullName`; thiếu thì dùng “bạn”.
  Placeholder tìm kiếm đúng thiết kế, nhưng logic truy vấn vẫn theo mã vận đơn
  hiện có; tìm tên/SĐT chờ phần Customer API được giao riêng cho agent BE.
- Các thay đổi riêng của cửa sổ khác và file local có sẵn được giữ nguyên;
  không đưa vào commit layout Customer.
- Chưa nghiệm thu Hosting/Firebase thật hoặc điện thoại thật. Các ca cần
  PostgreSQL/Firebase emulator chưa cấu hình sẽ được liệt kê là skipped.
