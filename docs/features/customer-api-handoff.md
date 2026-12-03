# Bàn giao API Customer — 04/12/2026

## Phạm vi đã triển khai

Backend trên nhánh `tuan`, worktree `D:/Cloud/INT3326E/.vitest/customer-registration`.
Không sửa file frontend. Agent frontend tiếp nhận API và nối vào giao diện đang làm.
Đích tích hợp theo người dùng là `develop1`; không thay thế workspace `tuan-frontend`
đang có sửa đổi. Không thao tác chung phiên đăng nhập hoặc cấu hình Cloud.

| API | Cách frontend dùng |
| --- | --- |
| `GET /v1/customer/profile` | Đọc họ tên, email, điện thoại và ID nghiệp vụ; dùng `name` thay việc lấy email làm tên |
| `PATCH /v1/customer/profile` | Gửi các trường thay đổi trong `{name?, phone?}`; trả lại profile đã lưu |
| `GET /v1/customer/overview?activeLimit=5` | Dùng `counts` cho số liệu đầy đủ; `activeShipments.data` cho các thẻ đơn đang xử lý |

Contract chi tiết, ví dụ response, null và thứ tự sắp xếp tại
[product-upgrade.md](product-upgrade.md#đợt-1-contract-frontend-có-thể-nối) và
[OpenAPI](../openapi.json). DTO backend ở
`apps/api/src/modules/customer/customer.dto.ts`.

## Lưu ý tích hợp

- Dùng apiClient hiện có với Firebase Bearer; không truyền Customer ID trong query
  hoặc body. `profile.id` là business ID, không thay Firebase UID trong AuthContext.
- Chỉ Customer truy cập các API này. Giữ `/auth/me` nguyên contract hiện tại.
- Tải profile và overview độc lập để một lỗi không làm mất nội dung còn lại.
- `counts` là tổng toàn bộ đơn; `activeShipments.data.length` chỉ là số thẻ giới hạn,
  không dùng làm tổng. Customer mới có counter 0 và mảng trống; DB lỗi trả 503,
  không giả số 0. Có loading/empty/error/retry rõ ràng.
- `active` gồm CREATED, ASSIGNED, PICKED_UP. `completed` gồm cả DELIVERED và
  DELIVERY_FAILED. `overdue` chỉ tính đơn chưa kết thúc và quá hạn giao theo giờ server.
- Data trong overview là ShipmentResponse chuẩn. Lấy GPS/ETA qua API tracking khi
  cần; không tự tính ETA từ overview. `hasMore` dẫn tới trang đơn hàng.
- PATCH profile ít nhất một trường; tên trim 2–100 code point; phone 9–15 chữ số
  với `+` tùy chọn, `null` để xóa. Không gửi email, role, UID hoặc toàn bộ object
  AuthContext. Không sửa danh tính Firebase bằng API này.
- Việc bỏ tab Lịch sử chỉ thay navigation: tiếp tục dùng `/shipments` và các trạng
  thái kết thúc, giữ timeline trong `/shipments/:id`. Không có migration xóa lịch sử.

## Triển khai

Không có dependency hoặc migration mới. Module `CustomerModule` đã được import
trong AppModule. SQL dùng `users` và `shipments` hiện có; runtime database role cần
SELECT các bảng liên quan và UPDATE `users.name`, `users.phone`, `users.updatedAt`.
Chỉ TV5/người được giao triển khai xác nhận quyền và deploy API. Chưa deploy Cloud;
Hosting trỏ API cũ có thể trả 404 cho endpoint mới.

## Kiểm tra và giới hạn

64 test Customer đã đạt với Nest HTTP và SQL PGlite, Firebase fixture; chạy cả
schema text và status/action enum riêng biệt. Bao gồm profile patch/clear-phone,
không sửa danh tính/role, quyền chéo, provisioning, input/query sai, lỗi DB, đơn
đang giao cũ hơn 25 đơn kết thúc, counter/ordering/hasMore.

Lượt gate đầu dừng ở test Worker LT06 có sẵn do timeout 5 giây. Chạy riêng bộ đó
lại đạt 2/2; không sửa timeout hoặc test. `npm run check` chạy lại đạt: lint,
typecheck, build và 201 Worker/shared/load, 2 health, 595 API, 695 web; 137 ca
phụ thuộc môi trường riêng skipped theo điều kiện có sẵn. Cảnh báo bundle web
trên 500kB vẫn còn. Integration UI → Nest HTTP → PGlite hiện có đạt 19/19,
không sửa frontend để chạy qua bộ test. JSON OpenAPI và operation IDs đã kiểm hợp lệ.
Chưa chạy PostgreSQL server hoặc Firebase/Cloud thật cho API mới.

## Để lượt sau

Sổ địa chỉ backend, trạng thái đã đọc thông báo, Firebase reset-password/email
verification, thống kê Admin và bằng chứng giao hàng bằng ảnh chưa thuộc bàn giao
này. Roadmap lưu tại [nâng cấp sản phẩm](product-upgrade.md). Theo yêu cầu người
dùng, kết thúc lượt này và dừng, không triển khai tiếp các hạng mục đó.
