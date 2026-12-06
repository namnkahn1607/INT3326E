# Nâng cấp sản phẩm ParcelFlow

Quyết định người dùng ngày 04/12/2026: mở rộng ứng dụng toàn diện, không giới hạn
ở đặc tả MVP cũ. Đặc tả cũ tiếp tục ghi nhận nền tảng đã có; các quyết định nâng cấp
được ghi tại đây và contract mới. Không thay quyền sở hữu đơn, Firebase/RBAC hoặc
luồng GPS bằng UI giả. Thay đổi schema cần migration và kiểm thử riêng.

## Phân công đang thực hiện

- Agent frontend phụ trách Customer overview, gộp Lịch sử vào Đơn hàng và bố cục
  Customer trong workspace chính. Backend không sửa các file này.
- Backend làm trong worktree riêng trên nhánh `tuan`. Đích tích hợp hiện tại là
  `develop1`. Không tự triển khai Cloud hoặc dùng chung phiên đăng nhập kiểm chứng.

## Các đợt nâng cấp

| Đợt | Kết quả sản phẩm | Trạng thái |
| --- | --- | --- |
| 1 | Hồ sơ khách hàng thật; tổng quan đếm toàn bộ đơn và tìm đúng đơn đang xử lý | Backend đã kiểm local; FE tiếp nhận, chưa Cloud |
| 2 | Sổ địa chỉ nhiều mục lưu backend, mặc định và đồng bộ nhiều thiết bị | Kế tiếp |
| 3 | Thông báo đã đọc và số chưa đọc đồng bộ backend | Kế tiếp; mở rộng SC07 cũ |
| 4 | Quên mật khẩu, xác minh email; giao diện hỗ trợ tài khoản mới | Chưa triển khai; dùng Firebase |
| 5 | Bằng chứng giao hàng bằng ảnh, tìm kiếm/lọc/xuất báo cáo | Cần chốt chi tiết lưu trữ, quyền và dữ liệu |
| 6 | Trạng thái làm việc Driver thật; sửa/hủy/giao lại theo nghiệp vụ | Cần chốt lifecycle và quyền |

Thống kê Admin toàn hệ thống cũng cần API tổng hợp riêng, không suy từ 20 đơn vừa
tải. Sổ địa chỉ, thông báo, KPI, ảnh giao nhận phải phân biệt dữ liệu local với dữ
liệu đã đồng bộ. Không thêm dữ liệu minh họa để lấp giao diện.

## Đợt 1: contract frontend có thể nối

Tất cả endpoint dưới đây yêu cầu Firebase ID token với role CUSTOMER và business
user hợp lệ. Backend tự suy Customer ID từ token qua BusinessUserGuard; không nhận
`customerId`/`uid` trong request. Admin/Driver gọi bị 403, thiếu/sai token 401,
chưa liên kết 409, lỗi DB 503, input sai 400 ProblemDetails. Response `no-store`.

### `GET /v1/customer/profile`

```json
{
  "id": "usr_01ARZ3NDEKTSV4RRFFQ69G5FAV",
  "name": "Khách hàng",
  "email": "customer@example.com",
  "phone": "0900000000",
  "createdAt": "2026-12-04T00:00:00.000Z",
  "updatedAt": "2026-12-04T00:00:00.000Z"
}
```

`id` là ID nghiệp vụ, khác Firebase UID đang dùng trong AuthContext. Frontend lấy
`name` từ profile để chào và hiển thị hồ sơ; giữ `/auth/me` làm contract xác thực.

### `PATCH /v1/customer/profile`

Body chỉ có `name` và/hoặc `phone`, ít nhất một trường. Tên trim 2–100 code point;
phone trim 9–15 chữ số, dấu `+` tùy chọn; `phone:null` xóa số điện thoại. Không
chấp nhận email, password, role, ID hoặc query. Trường không gửi giữ nguyên.
Trả 200 profile đã lưu, cập nhật `updatedAt`. Đây là patch profile nghiệp vụ,
không thay Firebase email/password/displayName hoặc Auth claim.

### `GET /v1/customer/overview?activeLimit=5`

`activeLimit` tùy chọn, số nguyên 1–20, mặc định 5. Không có query khác.

```json
{
  "generatedAt": "2026-12-04T00:00:00.000Z",
  "counts": {
    "total": 0,
    "CREATED": 0,
    "ASSIGNED": 0,
    "PICKED_UP": 0,
    "DELIVERED": 0,
    "DELIVERY_FAILED": 0,
    "active": 0,
    "completed": 0,
    "overdue": 0
  },
  "activeShipments": { "data": [], "hasMore": false, "limit": 5 }
}
```

Ví dụ trên là Customer mới chưa có đơn. Khi có dữ liệu, `data` chứa ShipmentResponse
chuẩn của API danh sách đơn, không phải API tracking. Đơn đang xử lý là CREATED, ASSIGNED,
PICKED_UP; `completed` gồm cả giao thành công và thất bại. `overdue` chỉ đếm đơn
đang xử lý có hạn giao trước giờ server. KPI tính trên toàn bộ đơn của Customer,
không giới hạn trang. Counter và danh sách cùng một câu SQL/MVCC snapshot.

Danh sách ưu tiên PICKED_UP → ASSIGNED → CREATED; trong mỗi nhóm: hạn giao sớm
trước (null cuối), ngày tạo mới trước, ID giảm dần để ổn định thứ tự. Có thể tìm
được đơn đang giao cũ hơn hàng trăm đơn đã kết thúc. `hasMore` báo còn đơn đang
xử lý ngoài `activeLimit`; mở trang đơn hàng để xem tiếp, không suy total từ data.
Không đính kèm GPS/ETA để tránh nặng response; mở chi tiết dùng API09 hiện có.

## Nghiệm thu

Đợt 1 không cần migration hoặc dependency mới. Kiểm Nest HTTP/PGlite, Firebase
fixture: quyền, Customer chéo, profile patch, input sai, total vượt 20 đơn và enum
Cloud riêng biệt. `npm run check` là gate toàn repo; Cloud là bước riêng sau deploy.
64 test chuyên biệt đã đạt. Gate chạy lại đạt 201 Worker/shared/load, 2 health,
595 API, 695 web (137 skipped theo điều kiện môi trường). Lượt đầu gặp timeout
ở test Worker LT06 có sẵn; chạy riêng 2/2 và gate lại đạt, không sửa test/timeout.
Kết quả integration và các bước frontend/Cloud xem [bàn giao API](customer-api-handoff.md).
