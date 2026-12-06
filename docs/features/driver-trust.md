# Duyệt ảnh, minh chứng và xử lý phản ánh tài xế

Triển khai local ngày 04/12/2026 theo yêu cầu người dùng. Mặc định tắt bằng
`DRIVER_TRUST_ENABLED=false`. Không deploy, không đổi IAM và không chạy SQL Cloud.

## Hành vi

- Driver gửi ảnh đại diện mới trong menu tài khoản. Ảnh chờ duyệt không thay
  ảnh hiện tại. Gửi ảnh khác thay lần đang chờ; Admin không thể duyệt yêu cầu
  đã bị thay thế hoặc đã xử lý. Từ chối phải có lý do.
- Admin mở **Duyệt ảnh và báo cáo** để đối chiếu ảnh hiện tại với ảnh mới.
  Chỉ ảnh được duyệt mới đủ điều kiện nhận phân công mới, kể cả thủ công,
  đề nghị thủ công hoặc tự động. Mỗi lần phân công lưu phiên bản ảnh riêng;
  đổi ảnh về sau không đổi ảnh tham chiếu của đơn cũ.
- Tại chi tiết đơn Driver, bước lấy hàng yêu cầu selfie rõ mặt và ảnh kiện
  hàng. Bước giao thành công yêu cầu ảnh kiện hàng tại điểm giao. Mở camera
  trước/sau theo loại ảnh, cho xem lại và chụp lại, chỉ tải sau khi xác nhận.
  Camera được dừng khi đóng/rời trang, khi đã chụp hoặc khi quyền truy cập
  được cấp muộn sau khi rời trang. Không xin quyền microphone.
- Backend kiểm tra đủ ảnh trong cùng transaction đổi trạng thái. Ảnh đã xác
  nhận không được thay. Giao thất bại vẫn yêu cầu lý do theo hợp đồng cũ,
  không bị chặn bởi việc thiếu ảnh giao thành công.
- Chi tiết đơn Customer/Admin có **Ảnh minh chứng và tài xế**. Customer chỉ
  xem ảnh đã xác nhận của đơn mình, có thể báo cáo không giống ảnh sau khi
  có selfie lấy hàng. Báo cáo gắn lần phân công, không nhận ID Driver tùy ý.
  Một báo cáo đang mở cho mỗi Customer/lần phân công; không tự khóa tài xế.
- Admin xem ảnh, mô tả, lịch sử; chuyển đang xác minh/đã xử lý/không xác nhận
  vi phạm với ghi chú. Báo cáo đã kết thúc không sửa lại lịch sử.
- Admin khóa/mở tài khoản bằng thao tác xác nhận riêng, bắt buộc lý do;
  có thể liên kết báo cáo đúng tài xế. Khóa chặn API Driver và nhận đơn mới,
  dừng availability, hủy đề nghị đang chờ; đồng thời gọi Firebase disable và
  revoke refresh tokens. Mở khóa chỉ có hiệu lực khi Firebase xác nhận.
- Nếu Firebase lỗi quyền/kết nối, SQL giữ chặn và UI báo cần đồng bộ.
  Admin có nút thử lại; lỗi không làm tài khoản tự mở. Khóa/mở được tuần tự
  hóa bằng khóa hàng `users`, tránh phản hồi cũ ghi đè ý định mới.
- Khi cơ chế một phiên Driver đang bật, khóa/mở cũng thu hồi phiên ứng dụng
  trong cùng transaction. Sau mở khóa, Driver đăng nhập lại được ngay thay
  vì chờ lease cũ hết hạn; trình duyệt cũ không thể dùng phiên đã thu hồi.
- Khóa không hủy đơn, không đưa đơn đã lấy về trạng thái chưa lấy. Admin
  kiểm tra các đơn đang giữ và tổ chức bàn giao từng đơn sang Driver có ảnh
  được duyệt, không bị khóa. `PICKED_UP` giữ nguyên; Driver mới phải chụp
  selfie + kiện hàng và xác nhận nhận bàn giao trước khi giao thành công.
  Lưu sự kiện đổi tài xế, lý do riêng, tham chiếu ảnh mới và thông báo Customer.

## API và lưu trữ

Hợp đồng chi tiết tại [OpenAPI bổ sung](../contracts/driver-trust.openapi.json),
được tham chiếu từ [OpenAPI chung](../openapi.json). Tất cả route dưới `/v1`,
có Firebase Auth, role guard, liên kết business user và kiểm tra phạm vi.

| Nhóm | Route chính |
| --- | --- |
| Cấu hình | `GET /driver-trust/config` |
| Driver avatar | `GET /drivers/me/avatar-review`, `POST /drivers/me/avatar-submissions` |
| Ảnh phiên bản | `GET /driver-trust/avatars/:id/content` |
| Minh chứng | `GET /shipments/:id/evidence`, `PUT /shipments/:id/evidence/:kind`, `GET /shipments/:id/evidence/:photoId/content` |
| Nhận bàn giao | `POST /shipments/:id/handover-receipt` |
| Customer báo cáo | `POST /shipments/:id/driver-reports` |
| Admin duyệt | `GET /admin/driver-trust/avatar-submissions`, `POST /admin/driver-trust/avatar-submissions/:id/review` |
| Admin xác minh | `GET /admin/driver-trust/reports`, `GET/PATCH /admin/driver-trust/reports/:id` |
| Admin khóa | `GET /admin/driver-trust/drivers/:id`, `PATCH .../:id/access`, `POST .../:id/access-sync` |
| Admin bàn giao | `GET /admin/driver-trust/eligible-drivers`, `POST /admin/driver-trust/drivers/:id/handovers` |

Upload multipart chỉ nhận trường `file`. Avatar nhận JPG/PNG/WebP tối đa 2 MiB
đầu vào, chuẩn hóa WebP tối đa 512 KiB theo tiện ích avatar sẵn có. Minh chứng
nhận tối đa 8 MiB đầu vào, ảnh một frame, tối đa 24 triệu pixel; cạnh ngắn ít
nhất 240 px, cạnh dài ít nhất 320 px. Chuẩn hóa xoay đúng chiều, bỏ EXIF,
thu trong 1600 px, WebP tối đa 1 MiB, lưu SHA-256. Không tin MIME đầu vào
thay cho việc giải mã ảnh. Server không lưu tên file do người dùng cung cấp.

MVP lưu ảnh riêng tư bằng PostgreSQL `bytea`, tương thích cách lưu avatar hiện
có; chưa dùng Cloud Storage. Không nhúng byte ảnh vào API danh sách. Endpoint
ảnh kiểm quyền mỗi lần, trả `image/webp`, `private, no-store`, `nosniff`.
Frontend dùng blob URL trong phiên và thu hồi khi rời component. Danh sách
duyệt, báo cáo, tài xế và các lần phân công dùng cursor, mỗi trang tối đa 20.

## Chạy local và triển khai sau

1. Áp dụng migration `packages/database/sql/008-driver-trust.sql` **một lần**
   sau các migration phụ thuộc trong [database README](../../packages/database/README.md).
   Runtime cần quyền đọc/ghi các bảng mới; không cần quyền migration.
   Khi `DRIVER_SINGLE_SESSION_ENABLED=true` (mặc định trên develop1), cần cả
   migration 006 và quyền `DELETE` trên `driver_auth_sessions` để thu hồi phiên.
2. Bật `DRIVER_TRUST_ENABLED=true` trên API local. Frontend đọc config từ API;
   không có flag FE riêng và không tự mở tính năng khi config lỗi.
3. Thử bằng ba tài khoản Customer/Driver/Admin. Camera cần localhost hoặc
   HTTPS và quyền camera của trình duyệt. Local FE trỏ vào API Cloud đang
   tắt flag sẽ vẫn dùng hành vi cũ; đổi FE đơn thuần không bật được quy trình.
4. Khi triển khai Cloud sau này, người phụ trách cần xác nhận quyền runtime
   Firebase `firebaseauth.users.update` cho khóa/mở/revoke. Không tự cấp quyền
   trong lượt phát triển này. Thiếu quyền thì kiểm tra trạng thái đồng bộ trên
   Admin; chặn SQL vẫn có hiệu lực khi feature đang bật.
5. Không tự công nhận avatar cũ là đã duyệt. Yêu cầu gửi/duyệt ảnh trước khi
   chuyển traffic hoặc bật flag. Đơn trước thời điểm bật có reference đánh dấu
   `legacy`: không bịa ảnh bước đã qua. Driver của đơn cũ vẫn cần ảnh được
   duyệt để tạo reference khi tiếp tục thao tác; đơn đang giao vẫn cần ảnh giao.

Sau khi đã sử dụng khóa SQL, **không tắt feature flag để xử lý sự cố** nếu chưa
xác minh mọi tài khoản bị hạn chế đã đồng bộ Firebase. Flag tắt bỏ guard SQL
để tương thích runtime cũ; Firebase chưa đồng bộ có thể còn cho phép đăng nhập.
Giữ flag bật và khắc phục schema/quyền hoặc đồng bộ trạng thái.

## Kiểm tra và giới hạn

Các test mới dùng Nest HTTP thật + PGlite, Firebase fixture và UI mock.
Đã kiểm tra: ảnh chờ duyệt/ảnh cũ, duyệt lỗi thời, ảnh gắn lần phân công,
phân quyền ảnh, thiếu ảnh không đổi trạng thái, ảnh đã xác nhận không thay,
phát lại thao tác, báo cáo không tự khóa, loại Driver khỏi điều phối, lỗi
Firebase vẫn chặn, và bàn giao không lùi trạng thái. Test UI kiểm vòng đời
camera/thu hồi tài nguyên, gửi ảnh, gửi báo cáo và Admin xác nhận.

Kết quả local ngày 04/12/2026:

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run check` | Đạt: 201 Worker/shared/load, 2 health, 806 API, 846 web; 137 ca cần môi trường riêng bỏ qua |
| API minh chứng cùng một phiên Driver | 17/17 minh chứng + 7/7 phiên Driver đạt; bao gồm khóa/mở thu hồi lease cũ |
| UI/adapter/camera mới | 23/23 đạt; ca 500 poller cũ cũng đạt khi chạy cùng nhóm |
| Tích hợp từng suite trong tiến trình riêng | 26/26 đạt, UI → Nest HTTP → PGlite, Firebase fixture |
| Tham chiếu OpenAPI | 19 path và 193 tham chiếu hợp lệ |

Còn cảnh báo bundle >500 kB và lint có sẵn. Các lượt OOM/timeout đã được chạy
lại với ít worker; không tăng timeout hoặc giảm tải/đổi assertion. Chi tiết ở
`docs/coordination/week-11.md`. Không có ảnh chụp minh chứng theo yêu cầu
người dùng; không tuyên bố đã nghiệm thu Cloud hay camera vật lý.

Chưa kiểm khóa giữa nhiều connection trên PostgreSQL native/Cloud, nhiều
instance API hoặc Firebase IAM thật. PGlite tuần tự không chứng minh các ca
đồng thời này. Chưa có chính sách lưu/xóa ảnh và hạn mức số lần gửi/avatar
trên thời gian; bytea sẽ tăng dung lượng DB nếu sử dụng nhiều. Cần chốt retention,
rate limit và kế hoạch object storage trước khi mở rộng production.

Camera phía giao diện hướng người dùng chụp trực tiếp; API ảnh không chứng
minh nguồn camera hay người trong ảnh. Không nhận diện khuôn mặt tự động.
Admin vẫn phải đối chiếu, liên hệ xác minh trước khi kết luận vi phạm.

## Phối hợp

Phạm vi local chỉ gồm module `driver-trust`, component tương ứng và các điểm
cắm cần thiết. Không sửa năm lỗi Customer hoặc auth/session mà chat kia nhận.
Điểm giao nhỏ nằm ở eligibility của `AutoDispatchRepository` và DriverLayout.
Xem [ranh giới hai chat](../coordination/driver-trust-session-handoff-20261204.md).
