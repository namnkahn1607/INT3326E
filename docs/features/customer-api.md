# Customer API — 04/12/2026

Theo yêu cầu bổ sung của người dùng, cung cấp API còn thiếu cho cổng Customer,
độc lập với phần tự động gán đơn đang được giao riêng.

## Đã triển khai

- Hồ sơ: đọc tên đầy đủ/email/SĐT; sửa riêng tên/SĐT của Customer hiện tại.
- Một địa chỉ lấy hàng mặc định theo tài khoản, lưu/đọc/xóa bền vững trong SQL;
  giữ cấu trúc địa chỉ, tọa độ và khu vực mà dialog frontend đang sử dụng.
- Đếm thông báo chưa đọc trên mọi trang; lưu batch receipt idempotent và atomic,
  không ghi một phần khi trộn thông báo ngoài quyền. Schema danh sách cũ giữ nguyên.
- Tìm kiếm mã vận đơn, tên hoặc SĐT trong quyền đọc hiện có, giữ cursor cũ và
  buộc cursor mới vào từ khóa. Không dùng ký tự wildcard hoặc nối SQL từ client.

[Hợp đồng và ví dụ](../contracts/api-contract.md#customer-tự-phục-vụ--yêu-cầu-bổ-sung-04122026)
· [OpenAPI](../openapi.json).

## Lưu trữ và triển khai

Áp dụng `packages/database/sql/003-customer-account.sql` sau schema hiện có.
003 chỉ thêm `customer_default_addresses` và `notification_read_receipts`.
Profile dùng cột `users.name/phone` sẵn có. Không sửa 001/002, dữ liệu GPS,
worker, hợp đồng tạo đơn hoặc module/logic phân công. Không tự chạy SQL trên Cloud.

Các route mới trong module `customer-account`, chỉ CUSTOMER có business linkage
hợp lệ. Query thừa/field lạ bị từ chối; không nhận UID/customerId/role từ client.
Email/Firebase identity không đổi khi cập nhật hồ sơ. Lỗi DB không trả SQL hoặc
chi tiết riêng tư ra HTTP.

## Bàn giao frontend

- Lấy tên/hồ sơ từ `GET /customers/me`, sửa bằng PATCH cùng path; response dùng
  `fullName` tương thích với kiểu frontend đã có. Auth `/auth/me` giữ nguyên.
- Địa chỉ server dùng `/customers/me/default-address`, GET có thể trả address:null.
- Navbar có thể dùng `/notifications/unread-count` thay vì quét tất cả trang;
  sau khi trang thông báo hiển thị, PUT ID trang đó tới `/notifications/read-receipts`.
- Ô tìm kiếm mới gửi `search`; filter mã chính xác `trackingNumber` vẫn hỗ trợ.
- Lượt này triển khai backend. Frontend còn dùng localStorage và truy vấn mã
  chính xác cho đến khi thay adapter. Không tự tải dữ liệu local lên server
  hoặc giả thành đã đồng bộ; không xóa dữ liệu local cũ.

## Kiểm chứng

Test dùng Nest HTTP, PGlite SQL và Firebase fixture; có hồi quy quyền
Driver/Admin và phân công hiện có. Chưa nghiệm thu Cloud.
`npm run check` đạt local: 201 Worker/shared/load, 2 health/e2e, 608 API
(gồm 77 ca Customer mới), 727 web; 137 ca cần môi trường riêng bỏ qua.
Lint, typecheck, test và build đều đạt; OpenAPI qua 12 mẫu kiểm JSON Schema.
Hồi quy `npm run test:integration --workspace=@parcelflow/web` đạt 19/19
qua Nest HTTP/PGlite với Firebase fixture.
[Kết quả và giới hạn môi trường](../evidence/customer-api-20261204/report.md).
