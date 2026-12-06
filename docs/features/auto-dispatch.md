# Tự động phân công

Đợt đầu ngày 04/12/2026 triển khai backend điều phối và điều khiển Admin.
Phần cập nhật tiếp theo thêm đề nghị thủ công và màn hình phản hồi của Driver.
Kết quả kiểm thử trong tài liệu là kết quả local.

## Một luồng đề nghị và quyết định

`CREATED → đề nghị PENDING → quyết định accept → ASSIGNED`.

- **AUTO:** backend tự đặt cờ nhận qua cùng hàm xử lý quyết định. Đề nghị lưu
  ACCEPTED, responseSource=AUTO cùng transaction với phân công.
- **CONFIRM:** đợi lựa chọn tài xế tối đa 30 giây, responseSource=DRIVER. Chỉ
  khi nhận hợp lệ mới có sự kiện ASSIGNED, thông báo Customer và audit.
- **PAUSED:** không nhận đơn mới; các đơn đã nhận giữ nguyên.
- `sharingLocation` độc lập với mode; false loại khỏi tự gán ngay khi PATCH
  thành công, kể cả GPS cũ còn mới. Backend không bật quyền vị trí thay Driver.
- Chưa có bản ghi sẵn sàng: mặc định không nhận tự động. Từ chối/hết hạn giữ
  đơn CREATED và tìm người khác ở lượt quét tiếp theo. Không mời lại cùng tài xế
  cho cùng đơn sau REJECTED/EXPIRED; Admin vẫn có thể phân công thủ công.
- Chuyển mode hoặc tắt chia sẻ làm đề nghị tự động cũ hết hiệu lực. Scanner
  ghi CANCELLED. Admin tắt policy sẽ hủy các đề nghị tự động đang chờ.

GPS client và thời điểm nhận đều mới trong 30 giây, không nhận mẫu tương lai.
Khoảng cách Haversine tới điểm lấy tối đa 5.000 m (đường chim bay). Tổng đơn
ASSIGNED/PICKED_UP cộng đề nghị giữ chỗ phải dưới 3 trước khi tạo đề nghị mới.
Lease sẵn sàng 45 giây. Ưu tiên khoảng cách, số đơn, lần gán trước lâu nhất rồi ID.

Mỗi đơn có tối đa một đề nghị PENDING. Mỗi tài xế có tối đa một đề nghị tự
động PENDING và có thể nhận nhiều đề nghị thủ công. Scanner xử lý tối đa 20 đơn/lượt với
con trỏ quay vòng, tránh đơn chưa có người nhận chặn các đơn sau. Policy row khóa
các lượt quét/quyết định giữa nhiều instance; shipment/driver row khóa trước khi
kiểm tra lại chế độ, GPS và tải. Manual assignment dùng cùng khóa Driver, vẫn
được ghi đè trước pickup; giới hạn tải 3 chỉ áp dụng tự động.

Sự kiện, thông báo, audit và trạng thái commit cùng transaction. Mất phản hồi
commit: đọc trạng thái đã lưu, không tự gán lại. Replay quyết định giống nhau
trả kết quả cũ; quyết định ngược lại trả 409. Phản hồi tạo đơn idempotent giữ
snapshot CREATED ban đầu; danh sách/chi tiết đọc trạng thái hiện tại.

## API Admin

Firebase Auth + ADMIN + business mapping; tất cả response no-store, HTTP 200.

| Method/path dưới `/v1` | Hợp đồng |
| --- | --- |
| GET `/admin/auto-dispatch` | enabled, runtimeEnabled, updatedByUserId, updatedAt, rules |
| PATCH `/admin/auto-dispatch` | Body chỉ `{ "enabled": true/false }`; trả policy |
| POST `/admin/auto-dispatch/runs` | Body rỗng hoặc `{}`; trả status, assigned, offered, waiting |
| GET `/admin/auto-dispatch/offers` | `{data:[...]}`: tối đa 20 đề nghị hợp lệ, cũ nhất trước |
| GET `/admin/auto-dispatch/shipments/:id/candidates` | Tối đa 5 ứng viên theo GPS/tải, không giữ chỗ |

Run status: COMPLETED / DISABLED / BUSY. `waiting` chỉ đếm đơn đã quét trong
lượt này, không phải KPI toàn bộ hàng chờ. assigned gồm shipmentId, driverId,
distanceMeters; offered gồm offerId, shipmentId, driverId, expiresAt. Preview là
snapshot tham khảo; reservation, mode, GPS và tải được kiểm tra lại khi chạy.

Admin → Phân công có **một nút Tự gán: Bật/Tắt** trên toolbar cạnh bộ lọc trạng
thái. Bật chạy lượt đầu ngay, sau đó scanner tự xử lý; không có nút chạy riêng
hay panel chiếm diện tích danh sách. Đọc policy mỗi 10 giây khi trang hiện,
hỗ trợ sáng/tối và bàn phím. Lỗi dịch vụ tự động không khóa phân công thủ công.
Bật/tắt theo trạng thái server; timeout thì đọc lại, không tự PATCH lần nữa.
API offers dành cho tích hợp/kiểm tra, chưa thêm danh sách chờ vào UI Admin.

## API Driver và chế độ sẵn sàng

Chỉ DRIVER có business mapping. Không nhận driverId từ client; dùng danh tính
đăng nhập. Response thành công HTTP 200.

```text
GET   /v1/driver/dispatch-availability
PATCH /v1/driver/dispatch-availability
      { "mode": "AUTO" | "CONFIRM" | "PAUSED", "sharingLocation": true | false }
      → { mode, sharingLocation, available, expiresAt }

GET   /v1/driver/dispatch-availability/offers
      → { data: [{ offerId, shipmentId, trackingNumber, driverId, driverName,
                   distanceMeters, expiresAt, pickupAddress, dropoffAddress }] }

POST  /v1/driver/dispatch-availability/offers/:offerId/response
      { "accept": true | false }
      → { offerId, status: "ACCEPTED" | "REJECTED" }
```

- Client gia hạn PATCH khoảng 15 giây/lần khi sẵn sàng. Hết lease 45 giây tự
  loại. Không tự đăng ký AUTO lúc đăng nhập; cần lựa chọn của tài xế.
- Tắt GPS: gửi sharingLocation=false ngay cùng việc dừng lấy/gửi tọa độ, không
  chỉ ngừng phát rồi chờ 30 giây. Nếu mất mạng, server chỉ biết qua lease/GPS
  hết hạn; không cam kết loại ngay trước khi server nhận thông tin.
- Nút **Chế độ nhận đơn** nằm cạnh GPS trên cổng Driver. Menu đọc và lưu
  lựa chọn trên server. Khi API GPS đã nhận mẫu, client cập nhật chia sẻ và
  gia hạn mỗi 15 giây cho AUTO/CONFIRM. Tắt GPS giữ nguyên chế độ đã chọn.
- Driver chọn **Tự động**, **Xác nhận** hoặc **Tạm dừng** trong
  **Cài đặt → Chế độ nhận đơn**. Nút chia sẻ GPS dùng được cả khi chưa có đơn. Cổng
  duy trì lease khi tài xế chuyển mục nếu đang bật GPS và tham gia điều phối.
- CONFIRM cần đọc đề nghị, hiển thị expiresAt từ server, gọi response theo lựa
  chọn. 409 thì đọc lại; không tự nhận/đổi tài xế. Driver khác đoán ID nhận 404.
- Runtime tắt không bật policy/chạy/nhận đề nghị được; vẫn có thể từ chối.
- Body/query/ID sai: 400; auth: 401; role: 403; mapping: 409 USER_NOT_PROVISIONED;
  đề nghị hết hiệu lực: 409 DISPATCH_OFFER_UNAVAILABLE; chủ policy hết quyền:
  409 AUTO_DISPATCH_POLICY_INVALID; dependency: 503.

## Triển khai do TV5 thực hiện

1. Review và áp dụng `packages/database/sql/003-auto-dispatch.sql` một lần sau
   001/002. API role cần SELECT/UPDATE policy, SELECT/INSERT/UPDATE availability
   và offers, SELECT/INSERT decisions. Không sửa/xóa bảng đã chạy.
2. `AUTO_DISPATCH_ENABLED` mặc định true; `.env.example` khai báo rõ true.
   Chạy migration/cấp quyền trước khi deploy API/web; cấu hình môi trường false
   vẫn ghi đè mặc định. Policy tự gán trong SQL chỉ bật khi Admin chọn bật.
3. Scanner bắt đầu sau khởi động rồi mỗi 10 giây sau khi lượt trước hoàn thành;
   tạo đơn cũng gọi quét sau commit. Scanner nền trên Cloud Run cần CPU luôn
   được cấp và tối thiểu một instance, hoặc cơ chế gọi lịch riêng đã kiểm chứng.
   Chỉ min instance mà CPU bị giới hạn ngoài request chưa đủ. Xem
   [Cloud Run billing](https://docs.cloud.google.com/run/docs/configuring/billing-settings).
4. Khi Driver có GPS thật và lease sẵn sàng, Admin bật policy và kiểm tra đề
   nghị xuất hiện ở chế độ CONFIRM. Cổng Driver hiện có màn hình phản hồi.
5. Tắt policy/runtime để dừng; không xóa audit/đề nghị hoặc hủy đơn đã gán.

## Kiểm chứng và giới hạn

HTTP/SQL dùng Nest thật + PGlite, Firebase fixture, hai schema text/enum riêng.
Kiểm ranking, quyền, opt-out, lease, tải, quyết định chung AUTO/CONFIRM, từ chối,
hết hạn, manual override, rollback, mất phản hồi commit và idempotency. PGlite
adapter tuần tự hóa kết nối; không coi đó là bằng chứng khóa PostgreSQL nhiều
connection. UI có test hợp đồng và thao tác, kiểm trình duyệt với dữ liệu fixture.

`npm run check` đạt local ngày 04/12/2026: 1.593 test đạt, 137 ca môi trường
riêng bỏ qua (Worker/shared/load 201, health 2, API 676, web 714). Tích hợp web
→ Nest → PGlite đạt 22/22, gồm ba ca mới cho nút tự gán. Có 81 test riêng của
backend điều phối; web thêm 9 ca điều khiển và 10 ca hợp đồng. OpenAPI không có
tham chiếu nội bộ bị thiếu. Build còn cảnh báo bundle web trên 500 kB đã có từ trước.

Chrome fixture kiểm 390/768/1440px, sáng/tối, Space đổi trạng thái đúng một PATCH,
focus quay về nút sau khi lưu, reduced-motion và không tràn ngang. Không có
request GPS hay cập nhật chế độ Driver từ trang Admin này. [Ảnh và bằng chứng](../evidence/auto-dispatch/README.md).

Còn nghiệm thu Cloud, kiểm đồng thời trên PostgreSQL native và đo tải scanner.

## Gán thủ công và phản hồi trong cổng Driver

- **Phân công tài xế** trên cổng Admin gửi đề nghị thủ công 30 giây. Đơn mới
  tiếp tục chờ phân công cho đến khi tài xế chấp nhận. Khi gán lại trước lấy
  hàng, tài xế hiện tại giữ đơn đến lúc tài xế mới chấp nhận. Nếu tài xế hiện
  tại đã lấy hàng thì đề nghị mất hiệu lực.
- Cả hai nguồn dùng `auto_dispatch_offers` và cùng endpoint phản hồi. Đề nghị
  thủ công hoạt động khi tắt tự động phân công. Cơ chế `CONFIRM` hiện có sử dụng
  chính sách, GPS và lease sẵn sàng của luồng tự động. Luồng `AUTO` tự quyết
  định theo chế độ tài xế đã chọn.
- Máy chủ lưu hạn phản hồi ngay khi tạo đề nghị. Khi tới hạn, máy chủ từ chối
  phản hồi đến muộn và lịch sử hiển thị **Hết thời gian phản hồi**. Bộ quét
  điều phối ghi trạng thái hết hạn khi hoạt động. Nếu bộ quét tắt, truy vấn của
  Driver vẫn tính kết quả từ hạn đã lưu và Admin có thể gửi đề nghị mới.
- Sau khi áp dụng migration 003, áp dụng thêm `005-manual-dispatch-offers.sql`
  trước khi triển khai API/web. [Danh sách migration](../../packages/database/README.md).
