# Week 10 (23/11–29/11): giao việc

Mục lục: [Điều phối theo tuần](README.md)

**Checkpoint:** ETA hoạt động cùng tracking trên Cloud: Customer và Admin thấy thời gian dự kiến tới khi đơn đang giao.

**Tình hình đầu tuần (23/11):**
- Tuần 9 chốt ở PR #60 (`week/09` → `main`, `99db0ae`), chờ duyệt. Đủ 8 use case đã chạy trên Cloud.
- ETA đã có một phần:
  - API09 đã trả `eta` (khoảng cách, số giây, giờ tới dự kiến) khi đơn `PICKED_UP` và GPS còn mới, Haversine với vận tốc 20 km/h.
  - Vận tốc đang viết cứng `DEFAULT_SPEED_KMH = 20` ở hai chỗ: `apps/api/src/modules/shipments/shipment-response.mapper.ts` và `packages/types/src/eta.ts`.
  - Web đã đọc `eta` trong `apps/web/src/api/endpoints/tracking.ts` nhưng **chưa hiển thị** ở đâu.
- Việc tồn tuần 9: CI GitHub Actions (TV5 Minh Anh), ca phân quyền chéo trên Cloud (TV6 Đạt), giới hạn domain key CARTO và quyền publish DLQ của Worker (TV5 Minh Anh). Xem [nợ kỹ thuật](../tech-debt.md).

**Quy ước chung:**
- Mỗi người làm trên nhánh riêng, mở PR vào `develop`, có ít nhất một người review. Không đẩy thẳng vào `develop`, không tự merge PR của mình khi chưa có review.
- Mỗi PR kèm kết quả test của phần mình. Kết quả trên Cloud kèm URL hoặc revision.
- Không đưa mật khẩu, key, token vào Git hay nhóm chat. Không tự sửa secret, IAM, bật/tắt DB; cần thì báo TV5 Minh Anh.

---

## TV2 – Nguyễn Thị Lê Na: hoàn thiện tính ETA (GẤP, chặn checkpoint)

- Gộp về một chỗ tính ETA: API09 dùng hàm trong `packages/types/src/eta.ts`, bỏ bản tính lặp trong `shipment-response.mapper.ts`.
- Vận tốc đọc từ biến môi trường (ví dụ `ETA_SPEED_KMH`), mặc định 20, kiểm giá trị dương khi khởi động. Không đổi hạn giao `expectedDeliveryAt`.
- Giữ đúng điều kiện trả `eta = null`: không ở `PICKED_UP`, không có GPS, hoặc GPS cũ quá 30 giây; kèm lý do `etaUnavailableReason`.
- Test TC09.1–TC09.4 theo [bàn giao ETA](../features/eta-location-handoff.md).
- **Đầu ra:** PR kèm test, báo TV1 Khánh review và TV3 Tuấn biết nếu response đổi.

## TV3 – Lê Đình Anh Tuấn: hiển thị ETA trên tracking

- Panel tracking của Customer và Admin hiện ETA khi có: còn bao nhiêu phút, giờ tới dự kiến, khoảng cách.
- Khi `eta = null`, hiện lý do dễ hiểu theo `etaUnavailableReason` (chưa lấy hàng, GPS cũ, chưa có GPS…).
- Ghi rõ đây là ước lượng đường chim bay, không phải hạn giao.
- **Đầu ra:** PR kèm test, ảnh 390px và 1440px.

## TV1 – Nguyễn Lê Nam Khánh: hỗ trợ tích hợp và sửa lỗi

- Review PR ETA của TV2 Na vì chạm vào API09.
- Sửa lỗi TV6 Đạt báo khi QA ETA và phân quyền.

## TV4 – Trần Đại Quang: load test theo NFR

- Cấu hình script k6 theo LT01 (62,5 event/s, 500 driver, warm up 2 phút, đo 10 phút) và NF05 (p95 nhận GPS dưới 150 ms).
- Chuẩn bị đủ token driver cho lượt chạy, không đưa token vào Git.
- Dry-run ở mức nhỏ trên Cloud cùng TV5 Minh Anh (cần bật DB), ghi offered/accepted, lỗi, p95, backlog.

## TV5 – Nguyễn Minh Anh: CI/CD và rollback

- **Tồn tuần 9:** GitHub Actions chạy `npm run check` trên mỗi PR vào `develop` và `main`.
- Deploy tự động khi merge vào `main` (API, Worker, Hosting), image gắn tag theo SHA.
- Thử rollback API về revision trước, ghi các bước vào `docs/features/deploy.md`.
- **Tồn tuần 9:** xác nhận giới hạn domain key CARTO (`int3326e.web.app`, `localhost`) và quyền publish `gps-events-dlq` của Worker. Ngày 30/11, người thao tác xác nhận đã xóa hai API Access Token CARTO cũ `eyJh…`.
- Sau khi PR ETA của TV2 Na và TV3 Tuấn merge: deploy từ một SHA, báo SHA và revision.

## TV6 – Đỗ Đức Đạt: QA ETA và phân quyền chéo

- **Tồn tuần 9:** trên Cloud, Customer thứ hai mở đơn của Customer khác bị 403; tài xế khác mở đơn bị 403; Admin gán lại tài xế thì tài xế cũ mất quyền, tài xế mới có quyền.
- Sau deploy: QA ETA trên Cloud: đơn `PICKED_UP` có GPS mới thì có ETA, GPS cũ quá 30 giây thì mất ETA, giao xong thì ẩn ETA.
- Review PR của TV2 Na, TV3 Tuấn. Chốt tuần, mở PR `week/10` → `main`.

## Thứ tự

| Bước | Việc |
| --- | --- |
| Ngay | TV2 Na gộp và cấu hình ETA. TV3 Tuấn làm giao diện ETA theo response hiện có. TV5 Minh Anh làm CI. TV6 Đạt chạy phân quyền chéo. TV4 Quang cấu hình LT01. |
| Khi TV2 Na có PR | TV1 Khánh review. TV3 Tuấn khớp lại nếu response đổi. |
| Sau khi merge | TV5 Minh Anh deploy từ một SHA. TV6 Đạt QA ETA trên Cloud. |
| Song song | TV5 Minh Anh auto deploy và rollback. TV4 Quang dry-run cùng TV5 Minh Anh. |

## Thực tế từng người

- **TV4 (28/11):** đã kiểm profile LT01 local, 51 test config/hợp đồng, 9 smoke
  k6/Nest với Firebase, lookup và Pub/Sub mock, `npm run check` đạt (137 ca
  môi trường riêng bỏ qua). Bật DB cho dry-run độc lập theo trao đổi với người
  dùng. Một Driver demo gửi 12 request, 12 accepted, 0 lỗi, p95 HTTP 805,96251 ms,
  backlog 0 tại các điểm đo. API `backend-service-00041-g24`, Worker
  `worker-service-00033-jlq`. File token tạm đã xóa. Chưa có 500 tài khoản Driver
  test và chưa chạy baseline Cloud để kết luận NF05.
  [Báo cáo dry-run](../evidence/gps-ingest-load/week-10-cloud.md).

- **TV3 (25/11):** lấy `develop@f88f263`, bổ sung ETA dùng chung cho tracking
  Customer/Admin: phút còn lại, mét/km, giờ tới từ server và bốn lý do khi
  chưa có ETA. GPS cũ quá 30s/lỗi/terminal không giữ số ước tính; không tính
  Haversine hoặc đổi hạn giao ở frontend. Test liên quan 43/43, integration
  Nest/PGlite 17/17, Chrome 390/1440px cho hai role và sáng/tối đã đạt.
  `npm run check` cuối đã đạt: 198 Worker/shared/load, 2 health, 487 API,
  635 web; 137 test cần môi trường riêng bị bỏ qua. Đã bỏ một import test thừa
  từ develop; không sửa hoặc nới test backend. Chưa deploy;
  checkpoint Cloud chờ TV2/TV5/TV6.
  [Bàn giao và ảnh](../features/tracking-eta-handoff.md).
- **TV6 (29/11):** đã review PR #66 và chạy QA trên `develop@3459351`.
  TC09 và quyền chéo TC10 đạt local với PostgreSQL 16 UTF-8, Firebase giả lập.
  `npm run check` đạt và tích hợp web đạt 17/17. Cloud smoke đạt health 200
  và 401 khi thiếu hoặc sai token. Đăng nhập được Customer, nhưng danh sách
  đơn vẫn lỗi sau khi thử lại. Hosting còn phục vụ panel cũ. Cần TV5 kiểm
  tra API và kết nối Cloud SQL, bàn giao bản triển khai và tài khoản test
  cho các vai trò còn lại.
  [Kết quả và các ca còn mở](../tv6/week-10.md).
- **TV2 (29/11):** đã gộp logic tính ETA của API09 về dùng chung `buildShipmentTrackingResponse` trong `packages/types/src/eta.ts` (bỏ bản tính lặp ở `apps/api/src/modules/shipments/shipment-response.mapper.ts`). Thêm biến môi trường `ETA_SPEED_KMH` (mặc định `20`, kiểm tra số dương hữu hạn ngay khi API khởi động qua `validateEnvironment` và inject qua `ShipmentsModule`), giữ nguyên `expectedDeliveryAt` và các điều kiện `eta = null` / `etaUnavailableReason`. Đã chuyển `@parcelflow/types` sang `dependencies` của `apps/api` và cập nhật `apps/api/Dockerfile` để build/copy `packages/types/dist` cho runtime. Response API09 giữ nguyên schema SC05 (không đổi contract với TV3). Bổ sung test `TC09.1`–`TC09.4` và validate `ETA_SPEED_KMH` (27/27 test API mới + 12/12 `eta.spec.ts` đạt). Chưa deploy Cloud; chờ TV1 Khánh review PR.

- **Kiểm tiếp 30/11:** TV5 Minh Anh đã mở PR #68 (CI) và #69 (CD), cả hai
  có CI xanh và đã nhập vào develop. Hosting đã phục vụ bundle panel có ETA.
  TV6 kiểm lại health 200 và thiếu/sai token 401. Phiên Customer cũ chuyển
  về đăng nhập; các ca ETA và quyền chéo có tài khoản tiếp tục chờ nghiệm thu.
  TV4 còn lượt tải đủ 500 Driver. TV1 chưa có review trên PR ETA #66.

## Chốt tuần 10 ngày 30/11/2026

Theo quyết định của nhóm, chốt báo cáo và mã nguồn tuần 10 với các việc còn mở chuyển sang tuần 11 (30/11–06/12). Checkpoint ETA trên Cloud còn chờ nghiệm thu.

- API ETA, giao diện Customer/Admin, công cụ load test, CI và workflow CD đã nhập develop qua PR #64–#69.
- QA trên PostgreSQL thật và tích hợp web đạt theo [báo cáo TV6](../tv6/week-10.md). Kiểm tra bản ghép CI/CD ngày 30/11 đạt trên máy và GitHub Actions: 201 Worker/shared/load, 2 health, 503 API, 635 web; 137 ca cần môi trường riêng bỏ qua ở lượt này.
- Kết quả có sau ngày 29/11 được ghi bổ sung ngày 30/11. Hosting đã có bundle ETA mới; cần kiểm với tài khoản và ghi revision API.
- CI PR #68 và cấu hình CD PR #69 đã nhập. Rollback còn chờ TV5.
- PR #60 (tuần 9) và PR #71 (tuần 10) đã vào `main` ngày 30/11 lúc 10:29 và 10:30, TV1 duyệt.
- Lượt CD đầu tiên trên `main` (`53e3f54`) thất bại ở bước đẩy image: tài khoản deploy thiếu quyền `artifactregistry.repositories.uploadArtifacts` trên repo `cloud-run-source-deploy`. Chưa có bản nào deploy từ `main`; Hosting vẫn là bản deploy tay `index-BrE0saG7.js`.

Danh sách chuyển tiếp, người phụ trách và thứ tự làm ghi ở [điều phối tuần 11](week-11.md).
