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

## Một phiên Driver

Khóa phía API theo Driver bằng một hàng SQL và credential ngẫu nhiên 256 bit;
chỉ lưu SHA-256. Phiên đầu thắng, phiên thứ hai nhận 409 `DRIVER_SESSION_ACTIVE`.
Guard toàn cục kiểm sau Firebase/Roles, áp dụng cả GPS và các API Driver hiện có;
`auth/me` và ba thao tác quản lý phiên được miễn kiểm khóa nhưng vẫn xác thực.
Không sửa xử lý GPS, avatar hay minh chứng của agent khác.

Với API có endpoint phiên, web chỉ mở UI Driver sau khi claim thành công và thêm
`X-Driver-Session` theo đúng token/tài khoản khi khóa được bật. Heartbeat 30 giây,
TTL máy chủ 120 giây. Đăng xuất giải phóng phiên của tài xế. Nếu đóng trình
duyệt hoặc mất mạng, phiên tự hết hạn.
Web Locks ngăn tab nhân bản dùng lại sessionStorage. Trình duyệt không hỗ trợ
Web Locks dùng credential mới mỗi lần tải trang, cần chờ TTL khi reload.
Đây là khóa phiên ứng dụng, không thay cơ chế thu hồi/disabled của Firebase.

Khi chạy web mới với API cũ, web chỉ tiếp tục sau khi `/auth/me` xác minh tài xế
và POST `/auth/driver-session` trả `404 RESOURCE_NOT_FOUND`. Nếu CORS chặn header
phiên, web kiểm lại endpoint với Bearer token. Lỗi mạng, 401, xung đột phiên và
lỗi dịch vụ vẫn chặn đăng nhập. Web thử claim lại khi Firebase làm mới token.

### Triển khai (chưa thực hiện trên Cloud)

1. Chạy `packages/database/sql/006-driver-auth-sessions.sql` sau 001 bằng schema owner.
2. Cấp SELECT/INSERT/UPDATE/DELETE bảng `driver_auth_sessions` cho role SQL của API.
3. Chạy migration/cấp quyền trước khi deploy API mới và web mới.
   `DRIVER_SINGLE_SESSION_ENABLED` và `AUTO_DISPATCH_ENABLED` mặc định `true`;
   `.env.example` cũng khai báo rõ cả hai. Biến môi trường đã đặt `false` vẫn
   ghi đè mặc định và cần đổi thành `true` khi deploy. Khai báo `false` chỉ dùng
   để chủ động tắt runtime; khi tắt phiên, endpoint trả `enforced:false`.
4. Kiểm hai trình duyệt đăng nhập cùng Driver, logout, reload và chờ hết hạn.

API: POST/PATCH `/v1/auth/driver-session` không body/query, header credential,
HTTP 200 `{enforced:true,expiresAt}`; DELETE cùng đường dẫn/header trả 204.
Header thiếu/sai/phiên hết hạn: 401; phiên khác đang giữ: 409; DB lỗi: 503.
Customer/Admin không bị giới hạn phiên và không được gọi các endpoint này.

### Đăng nhập nhận 503 khi tạo phiên Driver

Nếu `GET /v1/auth/me` thành công và `POST /v1/auth/driver-session` trả 503,
đối chiếu log của revision đang nhận request. Bản API cũ ghi
`Driver session database unavailable` nếu truy vấn phiên thất bại. Bản có
chẩn đoán mới ghi `dependency_failure` với `stage: driver.session` và mã lỗi
được phép ghi. Kiểm tra cả `users.lookup` nếu liên kết tài khoản nghiệp vụ thất bại.

- `42P01` trên truy vấn phiên. Kiểm tra migration 006 và schema mà API sử dụng.
- `42501`. Đối chiếu quyền SQL của role runtime theo bước triển khai trên.
- `DATABASE_URL_MISSING` hoặc lỗi kết nối. Kiểm tra cấu hình kết nối và trạng
  thái Cloud SQL.

Sau khi khắc phục, kiểm tra POST trả 200 với `enforced: true` và thử mở cổng
Driver từ cùng phiên. Lần ghi nhận ngày 04/12/2026 thấy 503 trên Cloud Run từ
web local. Nguyên nhân SQL cụ thể và kết quả khôi phục Cloud còn chờ người
có quyền xem log và kiểm tra DB.

Client Driver ngoài web (Postman, script hoặc công cụ tải) cũng phải claim phiên
và gửi header khi bật flag. Các công cụ chỉ gửi Bearer chưa đủ; phối hợp cập nhật
fixture trước khi chạy tải trên môi trường đã bật khóa phiên. Không ghi credential
phiên vào Git. Triển khai API có endpoint phiên để bật khóa trên Cloud.

## Kết quả kiểm tra rộng — 04/12/2026

Trước khi đổi mặc định runtime, `npm run check` kết thúc exit 0 trên nhánh này,
môi trường local:

| Phần | Đạt | Bỏ qua do môi trường |
| --- | ---: | ---: |
| Worker/shared/load | 201 | 8 |
| Health E2E | 2 | 0 |
| API | 787 | 129 |
| Web | 823 | 0 |
| Tổng gate | 1813 | 137 |

Lint, typecheck và build API/Worker/web đạt. Còn cảnh báo lint có sẵn và bundle
web chính khoảng 587 kB; không nới rule hoặc tăng ngưỡng để giấu cảnh báo.
137 ca PostgreSQL/Firebase Emulator hoặc cấu hình riêng không được coi là đã đạt.

Tích hợp web → Nest HTTP → SQL PGlite (Firebase fixture): 23 ca có sẵn đạt;
3 ca Customer mới đạt sau khi sửa seed SQL thiếu timestamp/Driver của đơn đã giao.
Ca mới kiểm tên/địa chỉ server, biên nhận qua HTTP và đơn active cũ nằm ngoài
20 đơn hoàn tất. Không dùng mạng Cloud hoặc ảnh minh chứng.

Gate đầu tìm ra một probe test vi phạm tính thuần của render và ba fixture cũ
không còn khớp yêu cầu server; đã sửa tối thiểu, giữ các kịch bản và kiểm tra cách ly.
Không xóa/nới test. Rà soát phiên thêm kiểm token đổi khi claim đang chờ, logout,
tab nhân bản, TTL và lỗi heartbeat; bind credential theo token mới trước khi mở UI.
Khi flag tắt, không giữ Web Lock của tab.

Log local (không commit): `.full-check-customer-session-final.log`,
`.customer-session-integration.log`, `.customer-session-integration-retry.log`.
Chưa nghiệm thu Cloud, chưa áp dụng migration, đổi secret/IAM hoặc bật Cloud SQL.

Theo yêu cầu merge develop1, hai runtime được đổi mặc định thành true. Fixture
nghiệp vụ cũ khai báo false rõ ràng để không chạy scanner hoặc đòi bảng/credential
phiên ngoài phạm vi; các bộ test phân công/phiên bật provider thật, và test cấu
hình kiểm mặc định true, true/false ghi đè và từ chối giá trị sai. Policy tự gán
trong SQL giữ quyền bật/tắt của Admin, không tự bật policy hay sửa dữ liệu Cloud.

Sau thay đổi runtime: 90 test API liên quan và 6 ca tích hợp Customer/phân công
đạt; typecheck, build API và lint các file sửa đạt. Không chạy lại toàn bộ gate
cho thay đổi cấu hình này. Node từng OOM lúc biên dịch PGlite WASM; chạy tuần tự
với `--wasm-num-compilation-tasks=1` đã đạt, không đổi assertion hoặc timeout.
