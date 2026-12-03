# Tuần 10 (23/11–29/11)

Mục lục: [TV6 theo tuần](tv6-weekly.md)

Checkpoint nhóm: ETA hoạt động cùng tracking trên Cloud. QA local đã đạt. Hosting có bundle ETA mới ngày 30/11, còn nghiệm thu với tài khoản và xác minh revision API.

## Việc của TV6 theo sheet

QA tính năng ETA, test phân quyền chéo (ranh giới customer/driver/dispatcher/admin).

## Phân rã chi tiết

| Mã | Bước | Đầu vào / phụ thuộc | Đầu ra | Tiêu chí | Tình trạng |
| --- | --- | --- | --- | --- | --- |
| W10-TV6-01a | Kiểm khoảng cách, số giây và giờ đến dự kiến | W10-TV2-02 | Kết quả TC09.1 | AC09 | Đạt local, chờ Cloud |
| W10-TV6-01b | Kiểm ETA bằng 0 khi tới điểm giao, lý do khi thiếu GPS hoặc GPS cũ | W10-TV6-01a | Kết quả TC09.2–09.3 | AC09 | Đạt local, chờ Cloud |
| W10-TV6-01c | Kiểm biên 0 và 30 giây, trạng thái đơn và hạn giao | W10-TV6-01a | Kết quả TC09.4 | AC09 | Đạt local, chờ Cloud |
| W10-TV6-02a | Lập ma trận role × API × quan hệ (chủ đơn, driver được gán) | Toàn bộ API | Bảng ma trận | FR10, AC10, NF09 | Xong 23/11, bảng bên dưới |
| W10-TV6-02b | Kiểm quyền Customer khác, Driver cũ/mới sau gán lại và từ chối trường actor ngoài hợp đồng | W10-TV6-02a | Kết quả TC10.1–10.3 | AC10, NF09 | Đạt local, chờ Cloud |
| W10-TV6-02c | Kiểm token thiếu, sai, hết hạn, sai role và health | Auth tuần 5 | Kết quả theo từng API | AC10 | Đạt local. Smoke Cloud đạt với token thiếu/sai và health |

## Ma trận quyền chéo (W10-TV6-02a, 23/11/2026)

Lập từ code trên `develop` (`@Roles` ở controller, kiểm chủ đơn và tài xế được gán ở service, repository) và `docs/openapi.json`. Đặc tả chỉ có ba role CUSTOMER, DRIVER, ADMIN; "dispatcher" trong sheet chính là ADMIN. Ô ghi mã HTTP mong đợi khi đã đăng nhập; không token hoặc token hỏng luôn là 401, trừ health.

| API | Customer chủ đơn | Customer khác | Driver được gán | Driver khác / driver cũ sau gán lại | Admin |
| --- | --- | --- | --- | --- | --- |
| `GET /health`, `/healthz` | 200, không cần token | 200 | 200 | 200 | 200 |
| `GET /v1/auth/me` | 200 | 200 | 200 | 200 | 200 |
| `POST /v1/shipments` | 201 | 201 (đơn của chính mình) | 403 | 403 | 403 |
| `GET /v1/shipments` | 200, chỉ đơn của mình | 200, chỉ đơn của mình | 200, chỉ đơn được gán | 200, không thấy đơn đã bị gán đi | 200, tất cả |
| `GET /v1/shipments/{id}` | 200 | 403 | 200 | 403 | 200 |
| `GET /v1/shipments/{id}/tracking` | 200 | 403 | 200 | 403 | 200 |
| `POST /v1/shipments/{id}/assign` | 403 | 403 | 403 | 403 | 200 |
| `POST /v1/shipments/{id}/pickup` | 403 | 403 | 200 | 403 | 403 |
| `POST /v1/shipments/{id}/deliver` | 403 | 403 | 200 | 403 | 403 |
| `POST /v1/shipments/{id}/fail` | 403 | 403 | 200 | 403 | 200 |
| `POST /v1/locations` | 403 | 403 | 202 | 202 (GPS gắn với tài xế, không gắn đơn) | 403 |
| `GET /v1/notifications` | 200, chỉ của mình | 200, chỉ của mình | 403 | 403 | 403 |
| `GET /v1/drivers`, `/v1/admin/customers`, `/v1/admin/me` | 403 | 403 | 403 | 403 | 200 |
| `POST /v1/geocoding/*` | 200 | 200 | 200 | 200 | 200 |

Ca thử thêm theo TC10.1–10.3: đoán ID đơn của người khác (403, không lộ dữ liệu), gửi `customerId`/`driverId` giả trong body tạo đơn (400 vì body không nhận trường lạ), Driver cũ gọi pickup sau khi Admin gán lại (403).

Đã có test: ma trận TC10 trên PostgreSQL thật trong `apps/api/src/qa/shipment-flow.postgres.spec.ts`, ca gán lại trong bộ tracking và assignments. Trên Cloud ngày 20/11 và 23/11 đã kiểm thiếu token 401 và Driver không được gán 403.

23/11 tối: ca Driver cũ sau gán lại bị chặn khi `/v1/shipments` trả 503 và Cloud SQL đang tắt.

## Kết quả QA trên bản tích hợp 29/11/2026

Nguồn kiểm `develop@3459351`, gồm giao diện ETA ở PR #64 và API ETA ở PR #66. Chạy trên PostgreSQL 16 UTF-8 dùng tạm ở loopback với Firebase giả lập. Bộ tích hợp web chạy qua Nest HTTP và PGlite.

| Ca | Kết quả đã kiểm |
| --- | --- |
| TC09.1 | API09 trả khoảng cách tính bằng mét, thời gian làm tròn lên theo giây và giờ đến dự kiến. Test cấu hình xác nhận mặc định 20 km/h và truyền được 40 km/h vào phần tính ETA. |
| TC09.2–09.3 | Hai tọa độ trùng nhau cho 0 m và 0 giây. Thiếu GPS trả `LOCATION_MISSING`. Mẫu 31 giây hoặc timestamp tương lai trả `LOCATION_STALE` và ETA rỗng. |
| TC09.4 | Test hàm tính dùng đồng hồ cố định ở biên 0 và 30 giây. Chỉ đơn `PICKED_UP` có ETA với GPS mới. Khi giao xong hoặc thất bại, API ẩn vị trí và ETA. Hạn giao giữ nguyên. |
| TC10 | Customer khác và Driver không được gán nhận 403. Sau gán lại, Driver cũ nhận 403 và Driver mới nhận 200 ở tracking. Token thiếu/hỏng/hết hạn và sai role được kiểm bằng các bộ auth, tracking và luồng đơn. Body tạo đơn có trường định danh Customer lạ bị từ chối 400. |
| Giao diện ETA | Tích hợp web xác nhận Customer thấy ETA, lý do thiếu/cũ, 0 phút và ẩn ETA ở trạng thái kết thúc. Bộ UI đã có kiểm cho cả Customer và Admin. |

- `npm run check` đạt: 209 Worker/shared/load, 2 health, 622 API, 635 web. API bỏ qua 7 ca cần Firebase Emulator và 3 ca chỉ chạy ở chế độ SQL khác.
- `npm run test:integration --workspace=@parcelflow/web` đạt 17/17.
- Lượt đầu khởi tạo PostgreSQL không chỉ định UTF-8 và lỗi ở ca lý do giao thất bại dài 500 emoji. Khởi tạo lại DB với UTF-8, giữ nguyên code và ca test, chạy lại đạt.

## Cloud còn mở

- Smoke ngày 29/11: API `/health` trả 200. `GET /v1/shipments` trả 401 khi thiếu token và khi gửi token sai. `/v1/health` trả 404, nên ma trận trên đã sửa đường dẫn.
- Hosting đang phục vụ `index-BQmRo3A8.js` và `ShipmentTrackingPanel-Dk07KHVg.js`. Panel public chưa có phần hiển thị ETA đã kiểm local. Chưa có revision/SHA triển khai API mới.
- Kiểm tra sau đăng nhập ngày 29/11: vào được trang chủ Customer. Trang **Đơn hàng của tôi** hiện “Chưa tải được danh sách” và “Máy chủ chưa phản hồi đầy đủ” ở lần mở đầu và sau khi bấm **Thử lại**. Chưa mở được chi tiết đơn để kiểm tracking, ETA và quyền truy cập đơn trên Cloud. Cloud Console báo thiếu quyền `cloudsql.instances.get`, nên trạng thái DB và nguyên nhân lỗi tải đơn còn chờ TV5 xác minh.
- Khi TV5 bàn giao revision API, bản Hosting có ETA và các tài khoản test, chạy hai lượt: một đơn của Customer A để kiểm Customer B bị 403 trên detail/tracking, và một đơn gán Driver A rồi gán lại Driver B để kiểm 403/200 theo thứ tự. Dùng đơn test đang giao để kiểm ETA khi GPS mới, đợi trên 30 giây để kiểm mất ETA, rồi hoàn tất đơn để kiểm ẩn ETA và vị trí. Ghi mã đơn test, revision và trạng thái từng ca.

## Kiểm tiếp ngày 30/11/2026

- Nguồn code trên GitHub vẫn là `develop@3459351`. PR #68 (CI, `ede6192`) và #69 (CD, `7869cb7`) đều có lượt CI thành công và đã nhập vào `develop` ngày 30/11. Chưa có lượt CD thành công để đối chiếu revision API: lượt CD #1 trên `main` (`53e3f54`, 30/11 10:30) thất bại khi đẩy image lên Artifact Registry vì tài khoản deploy thiếu quyền ghi.
- Hosting đã đổi sang `index-BrE0saG7.js` và `ShipmentTrackingPanel-CdiwWEYN.js`. Bundle panel có `tracking-eta` và `eta-minutes`. Đây là bằng chứng tài nguyên giao diện mới được phục vụ, cần kiểm hiển thị thực với đơn test.
- Smoke API `https://backend-service-wcvss3dnxa-as.a.run.app`: `GET /health` trả 200; `GET /v1/shipments` thiếu token và token sai đều trả 401.
- Mở lại `/customer/shipments` được chuyển đến `/login`. Phiên cũ không còn dùng được. Chưa kiểm lại được lỗi tải đơn ngày 29/11 và các ca có tài khoản.
- Lượt Cloud tiếp theo cần Customer để mở đơn của mình, Customer thứ hai để kiểm 403, Admin và hai Driver để kiểm gán lại. Cần một đơn test đang giao có GPS mới để đối chiếu ETA, sau đó kiểm GPS cũ quá 30 giây và trạng thái kết thúc. Biên 0/30 giây giữ bằng chứng local với đồng hồ cố định.

## Chốt báo cáo tuần

Chốt ngày 30/11 theo quyết định của nhóm. QA local đã đạt. Các ca ETA và quyền chéo có tài khoản trên Cloud chuyển sang tuần 11; checkpoint ETA Cloud còn mở. Xem [phần tiếp nhận tuần 11](week-11.md) và [điều phối nhóm](../coordination/week-11.md).
