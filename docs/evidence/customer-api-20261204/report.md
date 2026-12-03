# Kiểm chứng Customer API — 04/12/2026

Nguồn yêu cầu: người dùng yêu cầu bổ sung BE phục vụ cổng Customer đã sửa,
tránh phần tự động gán đơn đang được giao cho agent khác.

## Phạm vi và môi trường

- Backend Nest HTTP thật trên loopback, SQL bằng PGlite/PostgreSQL engine;
  Firebase Auth là fixture. Không chạy trên Cloud hoặc PostgreSQL server riêng.
- Module `customer-account`: hồ sơ Customer, một địa chỉ lấy hàng mặc định,
  unread count và batch read receipts. Tìm đơn thêm filter `search` trong
  repository đọc; không sửa service/repository tạo đơn hay module phân công.
- SQL 003 chỉ tạo hai bảng mới. Hồ sơ dùng `users.name/phone` đã có.
  Không sửa SQL 001/002, Worker, GPS, dependencies hoặc lockfile.
- Frontend còn dùng adapter/localStorage cũ, chưa chuyển sang endpoint mới.

## Kiểm tra hành vi

- Tất cả 7 method/path Customer mới kiểm 401 thiếu/sai token, 403 Driver/Admin,
  409 chưa có liên kết nghiệp vụ và 400 khi query cố truyền customerId khác.
- Profile kiểm lưu/đọc, trim tên Unicode, PATCH riêng từng trường, phone:null,
  từ chối sửa email/UID/role và body sai; không ảnh hưởng hồ sơ Customer khác.
- Địa chỉ kiểm lưu/đọc/xóa idempotent, một dòng/tài khoản, tọa độ bằng 0,
  đủ khu vực, độ dài địa chỉ ghép dùng được cho tạo đơn và lỗi không ghi đè.
- Receipt kiểm đếm toàn bộ, giữ schema list cũ, trùng ID, retry giữ readAt đầu,
  batch trộn ID ngoài quyền/không tồn tại đều 404 và không có ghi từng phần.
  Gửi đồng thời không tạo receipt trùng hoặc phát sinh event đơn hàng.
- Search kiểm tên/mã không phân biệt hoa thường, SĐT có định dạng, wildcard
  và injection là chuỗi literal, kết hợp filter/cursor, phân trang không trùng,
  không đọc chéo Customer; Driver chỉ thấy đơn hiện đang được gán.
- Lỗi DB trước/sau bước xác thực trả 503, không lộ SQL hoặc thông tin private.

## Kết quả kiểm tra

- Lượt tập trung trước gate: 217 test đạt, 66 ca PostgreSQL riêng bỏ qua,
  gồm 75 Customer API, 16 notifications và 126 phân công/đọc đơn với PGlite
  text/enum. Sau đó bổ sung hai ca giới hạn địa chỉ ghép trong gate cuối.
- Kiểm OpenAPI bằng JSON Schema: 12 mẫu hợp lệ/không hợp lệ đạt, gồm response
  address:null, profile PATCH rỗng/field thừa và giới hạn batch; operationId duy nhất.
- Gate cuối `npm run check` đạt local: 201 Worker/shared/load, 2 health/e2e,
  608 API (gồm 77 Customer mới), 727 web; tổng 1.538 test đạt, 137 skipped.
  Lint/typecheck/build đạt. Giới hạn một worker qua `VITEST_MAX_WORKERS=1`,
  `VITEST_MAX_THREADS=1`, `VITEST_MIN_THREADS=1`, `VITEST_MAX_FORKS=1`, `VITEST_MIN_FORKS=1`.
- `npm run test:integration --workspace=@parcelflow/web` đạt 19/19 với
  `VITEST_MAX_WORKERS=1`, Nest HTTP/PGlite SQL và Firebase fixture, gồm tạo/
  đọc đơn, phân công hiện có, thông báo và ETA. Không đổi dữ liệu Cloud.

## Triển khai và giới hạn

- Chưa áp dụng SQL 003 trên database dùng chung/Cloud; không tự chạy migration.
  Khi triển khai, áp dụng 003 sau baseline hiện có rồi deploy API.
- Chưa nối frontend hoặc đồng bộ dữ liệu local cũ. Auth `/auth/me` giữ nguyên;
  FE lấy tên đầy đủ từ `/customers/me` khi cập nhật adapter.
- Chưa đo tải tìm kiếm/unread count trên Cloud. Kết quả local không nâng NFR
  hoặc các checkpoint Cloud trước đó.
