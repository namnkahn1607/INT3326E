# @parcelflow/database

## 009 — báo giá giao hàng (04/12/2026)

`sql/009-shipment-pricing.sql` bổ sung `shipment_quotes`, `shipment_pricing` và
`shipment_routing_budget`, không đổi dữ liệu đơn cũ. Chạy sau 001 bằng schema
owner trước API bắt buộc báo giá. API role cần SELECT/INSERT/UPDATE trên quotes,
SELECT/INSERT trên pricing, SELECT/UPDATE trên budget. Chi tiết cấu hình Google,
giá chốt và nghiệm thu tại [bàn giao](../../docs/features/shipment-pricing.md).

`sql/006-driver-auth-sessions.sql` bổ sung khóa phiên đăng nhập Driver. Chạy sau
001 bằng schema owner; role SQL của API cần SELECT/INSERT/UPDATE/DELETE trên
`driver_auth_sessions`. API mặc định bật `DRIVER_SINGLE_SESSION_ENABLED=true`;
phải chạy migration/cấp quyền trước khi deploy API/web mới. Chi tiết tại
[bàn giao](../../docs/features/customer-session-fixes.md).

SQL tạo bảng PostgreSQL cho API và Worker. Không có ORM, không có migration tự chạy khi khởi động; API và Worker truy vấn bằng `pg`.

| File | Bảng | Đặc tả |
| --- | --- | --- |
| `sql/001-create-shipment.sql` | `users`, `shipments`, `shipment_status_events`, `notifications`, `idempotency_requests` | DATA01/02/03/06/07 |
| `sql/002-create-gps-locations.sql` | `location_history`, `current_locations` | DATA04/05 |
| `sql/003-auto-dispatch.sql` | Policy, availability, offer và audit tự động phân công | Nhánh tự động phân công |
| `sql/003-customer-account.sql` | `customer_default_addresses`, `notification_read_receipts` | Bổ sung Customer ngày 04/12/2026 |
| `sql/004-customer-profile-settings.sql` | `customer_profile_settings` | Tên cửa hàng, ảnh đại diện riêng tư của Customer |
| `sql/005-manual-dispatch-offers.sql` | Mở rộng `auto_dispatch_offers` cho đề nghị thủ công | Phản hồi 30 giây |
| `sql/005-driver-avatars.sql` | `driver_avatars` | Ảnh đại diện riêng tư của Driver |

## 005 — Ảnh đại diện Driver

Áp dụng `sql/005-driver-avatars.sql` một lần trước khi triển khai API đổi ảnh.
Bảng tham chiếu `users` của 001, lưu một ảnh WebP tối đa 512 KiB cho mỗi tài xế.
Cấp cho tài khoản cơ sở dữ liệu của API quyền `SELECT`, `INSERT`, `UPDATE`
trên bảng `driver_avatars`.

## Bổ sung Customer ngày 04/12/2026

Database mới áp dụng 001, 002, `003-auto-dispatch.sql`, `003-customer-account.sql`,
rồi `004-customer-profile-settings.sql`, `005-manual-dispatch-offers.sql` và
`005-driver-avatars.sql`. Các file trùng số được phát triển độc lập,
tạo các bảng khác nhau; cần đối chiếu theo tên file đầy đủ khi triển khai.
Database đã có 001/002 chỉ áp dụng từng file bổ sung chưa chạy một lần theo
quy trình triển khai SQL hiện có. Không chạy lại 001 trên dữ
liệu hiện có; ứng dụng không tự chạy migration khi khởi động.

003 tạo hai bảng mới trong transaction, không đổi bảng/luồng phân công, trạng
thái đơn hoặc GPS. Hồ sơ Customer dùng `users.name` và `users.phone` sẵn có.
Thông báo có trước migration đều là chưa đọc cho đến khi có receipt tương ứng.
Chưa áp dụng migration này trên Cloud trong lượt phát triển local.

004 thêm tên cửa hàng và một ảnh WebP đã chuẩn hóa cho mỗi Customer. Giới hạn
ảnh lưu 512 KiB; xóa ảnh giữ nguyên tên cửa hàng. Không lưu tên file hoặc EXIF.
Thông tin cá nhân vẫn dùng `users`; địa chỉ/tọa độ vẫn dùng bảng của 003.
Chưa áp dụng 004 trên Cloud; phải triển khai trước khi bật trang hồ sơ mới.

Chạy theo thứ tự số (002 tham chiếu `users` của 001). Mỗi file chỉ tạo bảng mới và **báo lỗi nếu bảng đã tồn tại**, để không che giấu schema lệch hay ghi đè dữ liệu. Với Cloud SQL đang có dữ liệu, kiểm tra bảng nào đã có trước khi chạy; không chạy lại cả file. Bảng hoặc cột mới thì thêm file đánh số tiếp, không sửa file đã chạy trên Cloud.

## Quy ước

- Tên cột camelCase có ngoặc kép (`"driverId"`, `"clientTimestamp"`), đúng tên Worker ghi và API đọc.
- Người dùng và đơn hàng dùng ULID dạng chuỗi có tiền tố (`usr_`, ...); ID sự kiện và thông báo là UUID.
- Lưu trữ `trackingCode/senderId/delivery*` ánh xạ sang JSON `trackingNumber/customerId/dropoff*`.
- GPS: `UNIQUE ("driverId", "clientTimestamp")`, mẫu đầu tiên thắng; `current_locations` chỉ cập nhật khi mẫu mới hơn.

## Kiểm tra

Test API áp dụng 001 lên schema tạm trong PGlite hoặc DB test loopback. Test Worker trên PostgreSQL thật (bỏ qua khi chưa đặt biến):

```sh
WORKER_TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5432/parcelflow_worker_test npm test
```

Bộ test áp dụng 001 và 002 lên schema tạm, kiểm tra giữ bản ghi đầu tiên, không đưa `current_locations` lùi về mẫu cũ, mẫu chỉ lưu lịch sử và rollback transaction.

## Lịch sử

Bản nháp Prisma (cột snake_case) đã bỏ ngày 14/11/2026 vì không app nào dùng và mâu thuẫn với SQL đang chạy; xem lại trong lịch sử git (`git show 0626fd0:packages/database/prisma/schema.prisma`). Bối cảnh merge nhánh GPS: [gps-branch-merge](../../docs/history/gps-branch-merge.md).

## 003 — điều phối tự động

`sql/003-auto-dispatch.sql` tạo policy (mặc định tắt), availability có mode/lease, offers và audit decisions. Áp dụng một lần sau 001/002, cấp quyền app role theo [bàn giao](../../docs/features/auto-dispatch.md). Không tự chạy migration khi API khởi động. Chưa áp dụng Cloud trong lượt này.

## Đề nghị phân công thủ công

Áp dụng `005-manual-dispatch-offers.sql` sau `003-auto-dispatch.sql` và trước khi
triển khai API mới. Các đề nghị đã có nhận nguồn `AUTO` khi nâng cấp. Đề nghị
`MANUAL` dùng cùng bảng và lưu phiên bản đơn tại thời điểm gửi. Kiểm tra quyền
SELECT/INSERT/UPDATE của tài khoản API trên bảng này theo [bàn giao điều phối](../../docs/features/auto-dispatch.md).
