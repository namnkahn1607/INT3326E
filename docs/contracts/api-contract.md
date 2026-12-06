# Hợp đồng API

## Cập nhật bản đồ local — 04/12/2026

VIETMAP v4 thay Google cho địa chỉ và tuyến xe máy; OpenFreeMap thay Maps JS/Embed.
Search trả gợi ý có `reference`, có thể chưa có `point`; Place resolve tọa độ sau khi
chọn. Giữ DTO geocoding và các kiểm tra Hà Nội. Bản giá mới dùng
`VIETMAP_MOTORCYCLE`; bản giá Google đã lưu vẫn đọc được.

`POST /v1/shipments/:id/directions`, chỉ DRIVER đã liên kết user nghiệp vụ và
được gán đơn; body đúng `{lat, lng}` là điểm xuất phát. Điểm đến do server lấy từ
SQL theo ASSIGNED/PICKED_UP. Trả `{distanceMeters,durationSeconds,points:[{lat,lng}]}`.
Cache-Control: no-store. 400 dữ liệu sai, 401 chưa xác thực, 403 sai quyền/sở hữu,
404 không có đơn, 409 trạng thái kết thúc, 429 hết lượt/đang giới hạn, 503 provider/DB.
Dùng ngân sách SQL chung với báo giá; không nhận key/URL/điểm đến từ client.
[Bàn giao local](../features/vietnam-maps.md). Các ghi chép Google phía dưới là lịch sử.


## Báo giá và Google — nâng cấp 04/12/2026

Customer gọi `POST /v1/shipments/quotes` với dữ liệu đơn, cân thực và kích thước;
server tính cước từ Google Routes, trả báo giá 10 phút. Xác nhận bằng
`POST /v1/shipments` body `{quoteId}` + Idempotency-Key. Mặc định bắt buộc báo giá;
body cũ chỉ dùng khi cờ pricing tắt rõ ràng. Response đơn cũ giữ nguyên.
`GET /v1/shipments/:id/pricing` trả cước chốt và chia 20%/80%, null cho đơn cũ;
kiểm quyền Customer sở hữu/Admin/Driver hiện hành hoặc có đề nghị còn hạn.
Không có thanh toán. Geocoding giữ endpoint/DTO nhưng chuyển provider sang Google;
frontend gọi proxy có xác thực, không gọi provider trực tiếp.
[Hợp đồng chi tiết và rollout](../features/shipment-pricing.md).

Khóa phiên Driver bổ sung POST/PATCH/DELETE `/v1/auth/driver-session` và header
`X-Driver-Session` trên API Driver khi bật `DRIVER_SINGLE_SESSION_ENABLED`.
Hợp đồng máy đọc tại OpenAPI; migration 006 và kế hoạch rollout được ghi trong
[bàn giao Customer/phiên](../features/customer-session-fixes.md). Chưa triển khai Cloud.

## Hồ sơ và ảnh đại diện Driver — cập nhật 05/12/2026

Các endpoint dưới base `/v1` yêu cầu Firebase, role DRIVER và BusinessUserGuard.
Dữ liệu thuộc tài xế của phiên hiện tại, từ chối query thừa và trả với
`Cache-Control: no-store`.

| Method/path | Request | Response |
| --- | --- | --- |
| `GET /drivers/me` | Không query | 200 `{id,fullName,email,phone,createdAt}` |
| `GET /drivers/me/avatar` | Không query | 200 binary `image/webp`; 404 khi chưa có ảnh |
| `PUT /drivers/me/avatar` | Multipart duy nhất field `file` | 200 binary `image/webp` đã lưu |

`GET /drivers/me` đọc hồ sơ nghiệp vụ từ bảng `users` (tên và số điện thoại chỉ đọc); trả 404 nếu chưa có bản ghi tài xế.
Hai endpoint ảnh trả thêm `X-Content-Type-Options: nosniff`, nhận JPG, PNG hoặc WebP đến 2 MiB và chuẩn hóa về WebP 256×256, bỏ metadata.
Lỗi nội dung trả 400, vượt dung lượng 413, MIME không hỗ trợ 415.
API ảnh cần SQL `005-driver-avatars.sql`. [OpenAPI](../openapi.json).

## Hồ sơ và ảnh đại diện Customer — bổ sung 04/12/2026

Base `/v1`, Firebase + CUSTOMER + BusinessUserGuard như các API tự phục vụ.
Không nhận tham số chọn tài khoản khác; query thừa bị từ chối. Các response
thành công có `Cache-Control: no-store`. Hợp đồng `/customers/me` cũ giữ nguyên.

| Method/path | Request | Response |
| --- | --- | --- |
| `GET /customers/me/settings` | Không query | 200 `{fullName,email,phone,companyName,createdAt,shipmentCount,avatarVersion}` |
| `PATCH /customers/me/settings` | Ít nhất một trong `fullName`, `phone`, `companyName` | 200 settings sau cập nhật |
| `GET /customers/me/avatar` | Không query | 200 binary `image/webp`; 404 khi chưa có ảnh |
| `PUT /customers/me/avatar` | Multipart duy nhất field `file` | 200 `{avatarVersion: UUID}` |
| `DELETE /customers/me/avatar` | Không query | 204, kể cả khi đã xóa |

`companyName` trim tối đa 100 Unicode code point, null/chuỗi trắng để xóa.
Quy tắc tên/SĐT như hồ sơ cũ; không sửa email, role hoặc Firebase identity.
`createdAt` là thời điểm tạo user; `shipmentCount` đếm đơn do Customer tạo;
`avatarVersion` null nếu chưa có ảnh. Không trả bytes ảnh trong JSON settings.

Ảnh đầu vào JPG/PNG/WebP tối đa 2 MiB; từ chối file giả, ảnh động/nhiều trang,
ảnh quá 16.777.216 pixel, field/file multipart thừa. Backend đọc ảnh thực,
xoay theo hướng ảnh và crop thành WebP 256×256; bỏ metadata/EXIF và tên file.
Lỗi nội dung 400, kích thước 413, MIME không hỗ trợ 415; lỗi không thay ảnh cũ.
GET ảnh chỉ theo tài khoản hiện tại, có `X-Content-Type-Options: nosniff`.
SQL 004 lưu ảnh đã xử lý, tên cửa hàng và phiên bản; không thay luồng gán đơn.

Địa chỉ lấy hàng dùng `/customers/me/default-address` của SQL 003, gồm tọa độ
đã chọn trong dialog. Đổi mật khẩu dùng Firebase reauthentication và
`updatePassword`, không gửi mật khẩu tới API Nest. Nhãn xác thực chỉ theo
Firebase; SĐT liên hệ trong SQL không tự được đánh dấu đã xác thực.

## Customer tự phục vụ — yêu cầu bổ sung 04/12/2026

Nguồn: yêu cầu người dùng bổ sung API phục vụ layout Customer/Tổng quan.
Đây là phần mở rộng sau MVP; không thay quy trình phân công hoặc tự động gán đơn.
Base `/v1`; mọi endpoint sau qua FirebaseAuthGuard, RolesGuard và liên kết
business user. ID người dùng lấy từ phiên đã xác minh, không nhận từ client.
Chi tiết schema trong [OpenAPI](../openapi.json).

| Method/path | Request | Response |
| --- | --- | --- |
| `GET /customers/me` | Không query | 200 `{fullName,email,phone}` từ `users.name/email/phone` của Customer hiện tại |
| `PATCH /customers/me` | Ít nhất một trong `fullName`, `phone` | 200 hồ sơ sau cập nhật; không sửa email, UID hoặc role |
| `GET /customers/me/default-address` | Không query | 200 `{address: object|null}`; null khi chưa lưu |
| `PUT /customers/me/default-address` | `{street,area,details,point,divisions?}` | 200 `{address}`; thay thế một địa chỉ lấy hàng mặc định |
| `DELETE /customers/me/default-address` | Không query | 204 không body, kể cả khi đã xóa |
| `GET /notifications/unread-count` | Không query | 200 `{unreadCount}` chính xác trên tất cả các trang |
| `PUT /notifications/read-receipts` | `{notificationIds: UUID[]}` từ 1–100 phần tử | 200 `{markedCount}` số receipt mới tạo |

- Các endpoint tự phục vụ chỉ cho CUSTOMER. Không đăng nhập 401, sai role 403,
  chưa provision/mismatch liên kết 409, input/query không hợp lệ 400, DB lỗi 503.
  Tất cả response thành công có `Cache-Control: no-store`.
- Hồ sơ: `fullName` trim, 2–100 Unicode code point; `phone` trim, 9–15 chữ số
  có thể bắt đầu `+`, hoặc null để xóa. Từ chối field lạ và patch rỗng.
- Địa chỉ: `street` trim 1–255, `area` trim 0–255, `details` trim 0–500 ký tự;
  `point` có đúng `lat/lng` hữu hạn trong [-90,90]/[-180,180]. `divisions`
  null hoặc đủ `province/district/ward`, mỗi mục `{code: số nguyên dương,name: 1–100 ký tự}`.
  Địa chỉ ghép `details, street, area` cần 5–255 ký tự để có thể dùng ngay khi tạo đơn.
  PUT idempotent, không tạo đơn, không sửa đơn đã có, không tự gán tài xế.
- Receipt: khử UUID trùng, dùng thời điểm server, giữ thời điểm đọc đầu tiên.
  Mọi ID trong batch phải thuộc Customer hiện tại; ID không tồn tại hoặc ngoài
  quyền đều 404 `RESOURCE_NOT_FOUND` và không có ghi từng phần. Gửi lại batch
  đã đọc trả `markedCount:0`. `GET /notifications` giữ nguyên schema SC07 và cursor.
- Lưu bền vững qua SQL 003. Thông báo cũ chưa có receipt được tính chưa đọc.
  Không tự chuyển dấu đã đọc/localStorage hoặc địa chỉ local lên server.
  `GET /auth/me` giữ nguyên hợp đồng; frontend có thể lấy tên đầy đủ từ `/customers/me`.

### Tìm kiếm đơn theo mã, tên hoặc SĐT

`GET /v1/shipments?search=...` bổ sung filter tùy chọn, trim 1–100 Unicode code
point. Khớp chuỗi con literal của mã vận đơn/tên người nhận không phân biệt
hoa thường; SĐT có thể nhập dấu `+`, khoảng trắng, `().-` và được đối chiếu theo
chữ số. Giữ dấu tiếng Việt, không tự bỏ dấu. `%`, `_`, dấu nháy là ký tự thường.

Kết hợp `search` với `status`, `trackingNumber`, `limit`, `cursor`; tất cả điều
kiện cùng áp dụng. Phạm vi đọc vẫn là Customer chủ đơn, Driver hiện hành hoặc
Admin. Cursor buộc vào tài khoản/role và bộ lọc; đổi `search` phải bỏ cursor.
Các request/cursor cũ không có `search` vẫn hoạt động. Đây chỉ là truy vấn đọc,
không thay trạng thái hoặc tự động phân công đơn.

Tài liệu gồm quyết định hợp đồng qua nhiều mốc; đoạn ghi "ở mốc …" là lịch sử. Trạng thái triển khai hiện tại xem [danh sách tính năng](../features.md).

## TV1 tuần 7 — Tài xế lấy hàng, giao hàng và lịch sử trạng thái

Đã triển khai và kiểm thử local hai API chuyển trạng thái cho `DRIVER`:
`POST /v1/shipments/:id/pickup` (`ASSIGNED → PICKED_UP`) và
`POST /v1/shipments/:id/deliver` (`PICKED_UP → DELIVERED`), đồng bộ cùng chuỗi
lịch sử `statusHistory` của `GET /v1/shipments/:id` và `GET /v1/shipments`.

- Chỉ `DRIVER` hiện đang được phân công (`shipment.driverId === actor.userId`)
  mới được gọi; không nhận `driverId`/`actorId` từ body hoặc query.
- Thứ tự kiểm tra bắt buộc dưới khóa dòng `SELECT ... FOR UPDATE OF s`:
  `401` xác thực → `403` role/provisioning (`409 USER_NOT_PROVISIONED`) →
  `404 SHIPMENT_NOT_FOUND` → `403 FORBIDDEN_RESOURCE` (không phải tài xế hiện tại,
  kể cả khi đơn đã ở trạng thái đích) → `200 OK` No-op tự nhiên nếu đơn đã ở
  trạng thái đích → `409 INVALID_STATUS_TRANSITION` nếu sai trạng thái nguồn.
- Ghi nguyên tử trong một giao dịch SQL: cập nhật `shipments` (lấy thời điểm từ
  `clock_timestamp()`, giữ `proofOfDeliveryNotes` chỉ khi `DELIVERED`), thêm dòng
  `shipment_status_events` (`previousDriverId = driverId`, `newDriverId = driverId`)
  và thêm dòng `notifications` cho Customer (`senderId`).
- `pickup` chỉ chấp nhận body rỗng hoặc `{}`. `deliver` chấp nhận body rỗng, `{}`
  hoặc `{ proofOfDeliveryNotes?: string | null }` (trim khoảng trắng hai đầu,
  tối đa 255 ký tự Unicode, chuỗi rỗng sau trim chuẩn hóa thành `null`).
- `POST /v1/shipments/:id/fail` (`API07`, tuần 9) và `GET /v1/shipments/:id/tracking` (`API09`, tuần 8) đã được triển khai và kiểm thử local (`assignments.postgres`, `shipment-flow`, `tracking.postgres`). Chưa chạy nghiệm thu đầy đủ trên Cloud SQL.

## Tích hợp GPS — 02/11/2026

`POST /v1/locations` của Na đã được tích hợp local, dùng DRIVER và
BusinessUserGuard, publish EVT01 canonical rồi mới trả 202. Chưa nghiệm thu
Pub/Sub Cloud hoặc Worker SQL. Xem [bàn giao merge](../history/gps-branch-merge.md).
Các nhận định GPS chưa có handler trong snapshot cũ bên dưới là lịch sử.


## TV1 tuần 6 — Đọc đơn và phân công tài xế

Đã triển khai và kiểm thử trên máy ba API: `GET /v1/shipments`,
`GET /v1/shipments/:id` và `POST /v1/shipments/:id/assign` chỉ dành cho ADMIN.
Dùng schema SQL hiện có, giữ tên cột camelCase có dấu nháy kép.
Customer chỉ xem đơn mình tạo, Driver chỉ xem đơn hiện được gán; chi tiết và
lịch sử lấy từ cùng một phiên bản dữ liệu. Phân công khóa dòng đơn rồi ghi
trạng thái, lịch sử và thông báo trong cùng giao dịch. Gán lại đúng tài xế hiện
tại không ghi thêm dữ liệu. Khi mất phản hồi, client đọc lại chi tiết để đối chiếu.

Xem [hướng dẫn TV1 tuần 6](../history/assignment-api-week6.md) để chạy test và tích hợp.
Chưa thay schema production, IAM hoặc triển khai lên Cloud. Các mục có ngày
bên dưới giữ kết quả tại thời điểm bàn giao trước đó.

`POST /v1/shipments/search` dành cho DRIVER và chỉ đọc đơn được phân công.
Gửi `{ "search": "..." }` trong body để giữ tên và địa chỉ ngoài URL. Từ khóa
có 1–255 ký tự sau khi bỏ khoảng trắng hai đầu. API so khớp một phần mã vận đơn,
địa chỉ lấy, địa chỉ giao hoặc tên người nhận, bỏ qua dấu
tiếng Việt và hoa thường. Dùng `status`, `trackingNumber`, `limit` và `cursor`
với cấu trúc phân trang của `GET /v1/shipments`. Cursor của yêu cầu POST chỉ
dùng lại với cùng tài xế, bộ lọc và từ khóa đã chuẩn hóa. Tham số hoặc body sai
trả `400`, role khác trả `403`.

## Tích hợp mã hóa địa lý VIETMAP — 2026-10-25

Phần dưới là quyết định lịch sử, được thay thế trên nhánh nâng cấp 04/12/2026
bởi Google Geocoding qua proxy có xác thực và Maps JavaScript. Các endpoint/DTO
`/geocoding` vẫn giữ; search nay trả tọa độ đã resolve để tránh gọi thêm place.
Key server dùng `GOOGLE_MAPS_SERVER_API_KEY`, không còn key VietMap ở frontend.
Xem [bản chuyển đổi Google](../features/shipment-pricing.md).

Phương án thay Photon đã được người dùng duyệt. Bản demo frontend đang dùng gọi VIETMAP
Autocomplete/Place/Reverse v4 trực tiếp, không qua proxy mã hóa địa lý của ParcelFlow.
Bản demo dùng `VITE_VIETMAP_API_KEY` từ cấu hình local đã được bỏ qua trong Git. Cách này làm lộ
key Services trên trình duyệt theo quyết định tạm thời rõ ràng của người dùng, là ngoại lệ với
quy tắc không đưa bí mật vào FE ở mục IV của constitution. Hạn chế quyền/đổi key demo và chuyển các lời gọi
về proxy trước khi dùng cho production. Không commit giá trị key hay ghi URL nhà cung cấp vào log.
Token Firebase và chỉ dẫn/thông tin liên hệ riêng cho tài xế không được gửi đến VIETMAP.
Không đổi nghiệp vụ đơn hàng, auth, database hay GPS; không tự động deploy gì.

Customer/Admin giữ Leaflet với các ô bản đồ raster nhẹ, dùng CARTO Voyager
khi đã cấu hình `VITE_CARTO_API_KEY`, nếu không thì dùng OSM. Ghi nguồn CARTO và OSM
vẫn hiển thị. Không cần key Tilemap hay WebGL SDK. Tra cứu địa chỉ độc lập
với tải ô bản đồ. Cache frontend giữ năm phút (30 mục), request
có thể hủy, timeout 12 giây và cửa sổ giới hạn tần suất chung 1.2 giây.

Proxy hiện có bên dưới vẫn được giữ để dùng sau, không nằm trên luồng frontend
hiện tại. Proxy giữ `VIETMAP_API_KEY` trên server và dùng Firebase guard hiện có
cho cả ba role, không cần liên kết SQL. Bản demo frontend không cần thông tin xác thực
Firebase Admin local hay một lần deploy Cloud mới để tra cứu địa chỉ.

Các endpoint `POST` chỉ đọc dưới `/v1/geocoding` dùng body để tránh đưa truy vấn
địa chỉ công khai/tọa độ vào URL request. Từ chối trường lạ trong body/query.

| Endpoint | Nội dung body | HTTP 200 |
| --- | --- | --- |
| `/search` | `{ query: string }` (3–255 ký tự) | Tối đa năm gợi ý có `reference`, `label`, `id`, `address`; tọa độ tùy chọn |
| `/place` | `{ reference: string }` (1–2048 ký tự) | Một kết quả đã xác định với `point: { lat, lng }` |
| `/reverse` | `{ lat: number, lng: number }` | `{ result: match \| null }` |

`address` chứa `street`, `area`, `regions: string[]`. Search gọi VIETMAP
Autocomplete v4 ưu tiên Hà Nội và dùng `display_type=2`; chỉ những tham chiếu đã chọn
mới gọi Place v4, kế thừa vùng theo định dạng cũ. Reverse v4 cũng dùng
`display_type=2`. Chỉ nhận kết quả ở Hà Nội. ID của nhà cung cấp không phải mã danh mục: frontend
đối chiếu tên trả về với danh mục tỉnh/huyện/xã cũ hiện có.
Cấp nào không khớp thì để trống, không đoán. Chỉ dẫn và thông tin liên hệ cho tài xế
không có trong request đến nhà cung cấp; token Firebase chỉ gửi đến ParcelFlow.

Lỗi: 400 kiểm tra dữ liệu, 401 xác thực, 429 giới hạn local, 503 `GEOCODING_UNAVAILABLE`
(thiếu/key không hợp lệ, hạn mức/lỗi nhà cung cấp, timeout). Không trả thông tin chẩn đoán thô từ nhà cung cấp.
Giới hạn mỗi instance API: 30 request/tài khoản/phút, tổng 300/phút, bốn lời gọi
đến nhà cung cấp đang chạy; cache năm phút tối đa 300 mục, timeout gọi nhà cung cấp
tám giây, không tự thử lại với nhà cung cấp. Đây không phải cơ chế kiểm soát ngân sách
phân tán/toàn Cloud. Phản hồi dùng `Cache-Control: no-store`. Không tự đổi
key, thay đổi thanh toán, migration hay deploy Cloud.

## Triển khai tạo đơn trên nhánh test — 2026-10-24

`POST /v1/shipments` hiện triển khai PF SPEC 01 v1.3 FR01/API01/SC02 trong
`apps/api/src/modules/shipments`. Chỉ CUSTOMER đã xác thực Firebase và
được cấp danh tính nghiệp vụ `usr_ULID` mới được tạo; các trường chủ thể không bao giờ lấy từ body.
Từ chối trường/query lạ và ép kiểu. JSON giữ `dropoff*`,
`trackingNumber`, `customerId`; lưu trữ ánh xạ sang `delivery*`, `trackingCode`, `senderId`.
Các trường tùy chọn notes/packageDescription/weight/deadline trong request được chuẩn hóa khi thiếu/null;
văn bản được trim, timestamp được kiểm tra múi giờ/ngày hợp lệ rồi cắt về UTC ms.

`Idempotency-Key` là một UUID v4 duy nhất, có phạm vi chủ thể + CREATE_SHIPMENT + key.
Cửa sổ gửi lại mặc định **24h**, cấu hình bằng `SHIPMENT_IDEMPOTENCY_TTL_SECONDS`
(số nguyên 1..31536000, mặc định 86400). SHA256 ổn định của payload chuẩn hóa được so sánh
khi giữ khóa dòng PostgreSQL. Cùng key/hash trả body 201 gốc, kể cả khi
trạng thái/deadline đơn đã đổi; payload khác→409 IDEMPOTENCY_KEY_CONFLICT.
Hết hạn được xử lý dưới khóa đó; ngoài cửa sổ có thể tạo đơn mới.
Key không hợp lệ/thiếu→400 IDEMPOTENCY_KEY_MISSING. Chỉ request mới kiểm tra deadline tương lai.

Một transaction/client commit đơn CREATED, sự kiện CREATED, thông báo Customer
và snapshot 201 bất biến. Mọi lần ghi rollback khi lỗi; lỗi DB→503, không lộ SQL thô
hay thông tin xác thực. Mã theo dõi là PFYYYYMMDD+6 Crockford Base32 (ngày UTC, không dấu gạch nối),
duy nhất với tối đa năm lần sinh. Không thử lại khi chưa rõ kết quả commit;
client giữ key của mình. Mọi key SC02 đều tường minh, gồm cả trường nullable.

Đây là **bản triển khai trên nhánh test, chưa phải nghiệm thu Cloud SQL đã deploy**.
Mốc SQL nền tảng yêu cầu schema rỗng; xem [an toàn DB](../../packages/database/README.md)
và [bàn giao tạo đơn hàng](../features/create-shipment-handoff.md).
Ở mốc 24/10, danh sách/chi tiết, phân công và GPS chưa được triển khai.
Danh sách/chi tiết/phân công hiện đã có trên máy như mô tả ở trên; phần tiếp nhận GPS đã tích hợp local như mô tả ở trên. Các nhận định nháp lịch sử bên dưới được giữ lại, không phải yêu cầu
tạo đơn hiện tại. Không tự chạy migration, seed, thay đổi IAM, deploy hay auth.

Các endpoint đọc hiện tại của Admin: `GET /v1/drivers` (API11/SC06) và
`GET /v1/admin/customers` (phạm vi chỉ đọc của TV6 được yêu cầu ngày 23/10/2026).
Cả hai yêu cầu ADMIN và người dùng nghiệp vụ đã được cấp. Xem
[danh mục Admin](../features/admin-directory.md) để biết phân trang, phụ thuộc database,
quyền riêng tư và chi tiết tích hợp; xem [kế hoạch test QA](../qa/test-plan.md) để nghiệm thu.
Các nhận định nháp lịch sử tuần 1/2 bên dưới không mô tả các handler mới này.

Các trường request/event GPS theo PF SPEC 01 v1.3, VI.API00/API08/EVT01. Hợp đồng
hiện tại là [hợp đồng sự kiện GPS](gps-event-contract.md); vẫn chờ người phụ trách
pipeline GPS review độc lập. `POST /v1/locations` đã triển khai từ tuần 6.
Các quyết định và đề xuất tuần 1 còn lại bên dưới được giữ nguyên.

## Phạm vi và nguồn

`docs/openapi.json` là bản nháp hợp đồng của TV1 để triển khai sau.
Tuần 1 chỉ chạy `GET /healthz`; các thao tác khác được đánh dấu `draft`.
Phạm vi bám theo luồng đơn hàng đơn lẻ trong README và quyết định của nhóm
ngày 09/10/2026 giữ Admin để điều phối.

| Chủ đề | Mốc nền tảng / bản nháp tuần 1 |
| --- | --- |
| Role | `CUSTOMER`, `DRIVER`, `ADMIN`; Admin điều phối và giám sát vận hành |
| Trạng thái đơn hàng | `CREATED → ASSIGNED → PICKED_UP → DELIVERED / DELIVERY_FAILED` |
| Tiền tố nghiệp vụ | `/v1`; kiểm tra tiến trình công khai vẫn là `/healthz` |
| Bản nháp endpoint GPS | `POST /v1/locations`, `202 Accepted`, theo OpenAPI hiện tại của TV1 |
| Địa chỉ | Bản nháp REST dùng `dropoffAddress/dropoffLocation`; bản nháp UI/dùng chung của TV3 dùng `deliveryAddress/deliveryLocation` |
| Phản hồi danh sách | Bản nháp REST trả `data` và `pagination { limit, hasMore, nextCursor }` |
| Định danh | Bản nháp REST dùng ID có tiền tố và `trackingNumber`; bản nháp TV3 dùng UUID và `trackingCode` |

Bản nháp REST là tài liệu tham khảo để review triển khai API, chưa phải thỏa thuận
tích hợp hoàn chỉnh. TV3/TV4 phải xác nhận trước khi nối UI hay bộ phát
GPS. Tên trong UI/lưu trữ không cần khớp từng chữ với tên JSON: phải có ánh xạ
rõ ràng khi bắt đầu triển khai. Tuần 1 không thêm adapter, migration hay
handler runtime.

## Các đề xuất giữ lại để nhóm review

- `CANCELLED` và `POST /shipments/{id}/cancel` mở rộng mốc nền tảng năm trạng thái.
  Thao tác hủy và schema request ban đầu được giữ dưới
  `x-proposals.cancellation` trong OpenAPI, không phải thao tác nháp đang áp dụng.
  Không thêm trạng thái đó vào enum dùng chung hay database trước khi được duyệt.
- Request GPS bắt buộc có `lat`, `lng`, `clientTimestamp`; `sessionId` (UUID) và
  `seq` là dữ liệu chẩn đoán tùy chọn. API lấy `driverId`
  từ danh tính đã xác thực và thêm `eventId`, `receivedAt`. Số thứ tự dùng
  để chẩn đoán; độ mới dùng `clientTimestamp`, còn khử trùng lịch sử dùng
  `(driverId, clientTimestamp)`. Nội dung này không hàm ý endpoint runtime hay hành vi DB đã có.
- Issue #2 đề xuất ghi database trực tiếp thay cho Pub/Sub. Vẫn cần
  quyết định của nhóm trước khi triển khai nghiệp vụ GPS; đề xuất không bỏ
  mốc Pub/Sub Hello World tuần 1.
- Lưu role, chuyển lỗi sang ProblemDetails, ánh xạ trường/định danh database
  và mã hóa địa lý (#3) vẫn là các quyết định tích hợp cho những tuần sau.
  Phản hồi lỗi Nest hiện có của Auth giữ nguyên trong khung này.

## Role và frontend

Tên role trong OpenAPI, enum Auth, `UserRole` dùng chung và `Role` Prisma đều
chỉ có `CUSTOMER`, `DRIVER`, `ADMIN`. `failedByRole` dùng tên Admin
thay cho tên Dispatcher cũ; phân quyền thao tác vẫn là bản nháp.
Frontend giữ `Admin*` và `/admin`; PR này không đổi UI của TV3.

Schema Prisma và file index kiểu dùng chung giữ bản nháp miền nghiệp vụ
năm trạng thái hiện có của TV3; chỉ loại role cũ. Các trường khác là
thiết kế nháp, chưa phải database đã sinh. Kiểu và kiểm tra dữ liệu GPS hiện theo
hợp đồng sự kiện tuần 2; schema lưu trữ vẫn cần đồng bộ sau.

## Review trước khi triển khai các phần sau

TV1 phụ trách hợp đồng API và bản nháp dữ liệu/dùng chung; TV3/TV4 review các trường client,
phân trang và dữ liệu đo; TV6 review Auth/RBAC; TV5 xác nhận tên tài nguyên
thực tế. Ghi mọi thay đổi được duyệt vào OpenAPI và tài liệu này trong cùng PR.
Test health và các test Auth/Admin của TV6 có thể chạy ngay mà không gọi Firebase.

## TV6 Auth tuần 2 — 17/10/2026

Bổ sung API đã triển khai `GET /v1/auth/me` (ba role) và `GET /v1/admin/me` (ADMIN). Mọi handler mặc định được guard bảo vệ; health public. API nghiệp vụ còn lại vẫn là draft. Custom claims Firebase là nguồn role, có kiểm tra revocation/account hiện tại; không có role Dispatcher riêng hoặc public API cấp quyền. Xem [bàn giao Auth và RBAC](../tv6/auth-rbac-handoff.md) cho claims CLI, cấu hình frontend/runtime, kiểm thử và trạng thái cloud chưa nghiệm thu.


### Review bổ sung Auth tuần 2

API hiện trả ProblemDetails cho lỗi qua ApiExceptionFilter; không còn dùng lỗi Nest mặc định ở runtime AppModule. 401/403 giữ ý nghĩa xác thực/quyền; Firebase/SQL tạm lỗi hoặc chưa cấu hình trả 503. BusinessUserGuard trên vùng Shipment dùng UsersService để nối Firebase UID với user nghiệp vụ; thiếu/lệch linkage trả 409 USER_NOT_PROVISIONED. /auth/me và /admin/me không bắt buộc user SQL. OpenAPI đã ghi nhận các lỗi này. CORS cho Idempotency-Key. Xem docs/contracts/auth-rbac.md mục 12.6 về mapping schema, seed và cloud acceptance còn mở.

## Nâng cấp tự động phân công (04/12/2026)

ADMIN `/v1/admin/auto-dispatch` và DRIVER `/v1/driver/dispatch-availability` giữ Firebase Auth/RBAC, business mapping và ProblemDetails. Một luồng offer/decision, không thêm trạng thái shipment. API Driver bàn giao để agent khác nối UI/GPS. Xem [hợp đồng chi tiết](../features/auto-dispatch.md) và OpenAPI. Runtime mặc định bật (`AUTO_DISPATCH_ENABLED=true`), policy do Admin bật/tắt; cần migration 003 trước khi deploy, chưa nghiệm thu Cloud.

### Đề nghị phân công 30 giây

| Endpoint | Quyền và kết quả |
| --- | --- |
| `POST /v1/shipments/:id/assignment-offers` | Admin gửi `{ "driverId": "usr_…" }`. HTTP 200 trả `offerId`, `shipmentId`, `driverId`, `trackingNumber`, `expiresAt`. Lặp cùng tài xế khi còn chờ trả đề nghị đang có, giữ nguyên hạn. |
| `GET /v1/shipments/:id/assignment-offers` | Admin đối chiếu xác nhận gửi với `{offer: ...}`. `offer` bằng `null` khi không có đề nghị thủ công còn hiệu lực. |
| `GET /v1/driver/dispatch-availability/offers?view=pending\|history` | Driver đọc tối đa 20 lượt của mình. Bộ lọc tùy chọn `cursor` (UUID `nextCursor`) và `trackingNumber` (mã đầy đủ). Mỗi lượt có `offerId`, `shipmentId`, `trackingNumber`, `status`, `expiresAt`, `serverNow`, `resolvedAt`, `pickupAddress`, `dropoffAddress`. Địa chỉ chỉ có trong lượt đang chờ. |
| `POST /v1/driver/dispatch-availability/offers/search?view=pending\|history` | Driver gửi `{ "search": "..." }` (1–255 ký tự) trong body để tìm theo một phần mã vận đơn, địa chỉ lấy/giao hoặc tên người nhận (không phân biệt dấu và hoa thường); hỗ trợ `cursor` và trả cùng cấu trúc `DriverDispatchOfferPage`. |
| `POST /v1/driver/dispatch-availability/offers/:offerId/response` | Driver gửi `{"accept":true}` hoặc `{"accept":false}`. Cùng quyết định có thể lặp an toàn. Lượt hết hạn, bị thay thế hoặc không còn hợp lệ trả 409, lượt của tài xế khác trả 404. |

`GET /v1/shipments?driverView=active\|history` dành cho Driver. `active` gồm
`ASSIGNED` và `PICKED_UP`, `history` gồm `DELIVERED` và `DELIVERY_FAILED`.
Cursor gắn với lựa chọn này. API04 `POST /shipments/:id/assign` giữ hợp đồng
phân công trực tiếp cho các tích hợp cũ. Cổng Admin dùng endpoint đề nghị mới.

`GET /v1/shipments/history-summary` chỉ dành cho DRIVER đã liên kết với người
dùng nghiệp vụ. Trả `{ "delivered": 24, "failed": 3 }` theo trạng thái
`DELIVERED` và `DELIVERY_FAILED` của đơn đang thuộc tài xế xác thực. Đếm toàn
bộ lịch sử, không gồm lượt đề nghị phân công. Endpoint không nhận tham số
truy vấn và trả `Cache-Control: no-store`. Lịch sử rỗng trả hai số 0.

## Bổ sung Driver trust — 04/12/2026 (local)

Hợp đồng [Driver trust OpenAPI](driver-trust.openapi.json) được nối vào
`docs/openapi.json`: duyệt avatar, ảnh minh chứng riêng tư theo lần phân công,
báo cáo Customer, Admin xác minh/khóa/mở và bàn giao đơn. Mặc định tắt bằng
`DRIVER_TRUST_ENABLED=false`; [hướng dẫn](../features/driver-trust.md) ghi thứ
tự migration, quyền và giới hạn nghiệm thu. Khi bật, pickup cần hai ảnh,
deliver cần ảnh giao; body các API pickup/deliver hiện tại giữ nguyên. Backend
tìm ảnh đã tải theo đơn/lần phân công trong cùng transaction, không nhận URL
ảnh hoặc Driver ID từ client để quyết định quyền. PUT avatar trực tiếp cũ trả
409 `AVATAR_REVIEW_REQUIRED`; dùng API gửi duyệt. Driver bị khóa nhận 401 khi
Firebase/phiên ứng dụng đã bị thu hồi, hoặc 423 `DRIVER_SUSPENDED` khi guard
SQL chặn request đã xác thực. Khóa/mở thu hồi lease ứng dụng nếu bật một phiên.
