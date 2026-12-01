# Báo cáo QA cuối - ParcelFlow (bản nháp)

Mục lục: [Kế hoạch kiểm thử](test-plan.md) · [Kết quả NFR](nfr-results.md) · [Kế hoạch hoàn thành dự án](../coordination/hoan-thanh-du-an.md)

Bản nháp báo cáo QA cuối của TV6 (Đỗ Đức Đạt) cho buổi bảo vệ ngày 05/12/2026 tổng hợp kết quả nghiệm thu AC01-AC10, đối chiếu yêu cầu phi chức năng, khung trả lời câu 6 và câu 11, lỗi đã gặp và các đầu việc còn thiếu. Kết quả kiểm thử được tách riêng theo ba môi trường: mock (Firebase, Pub/Sub giả lập hoặc PGlite), local với PostgreSQL thật ở loopback và môi trường Cloud trên GCP (`int3326e`). Bản Cloud gần nhất đã kiểm là đợt deploy CD `main@3aa8abe` ngày 30/11/2026 (Hosting `index-BrE0saG7.js`), kiểm thử ngày 01/12/2026; revision Cloud Run cụ thể của đợt này và lượt hồi quy trên release candidate ngày 04/12/2026 chưa có trong repo.

## Kết quả nghiệm thu AC01–AC10

| AC | Nội dung | Local | Cloud (ngày, file bằng chứng) | Kết luận |
| --- | --- | --- | --- | --- |
| AC01 | Customer tạo đơn, `Idempotency-Key` chống tạo trùng, ghi đơn, lịch sử và thông báo trong một transaction | Đạt PostgreSQL local (07/11 TC01.1–01.6 `dd9a07f`; 17/11 API 561/571, 10 skip `ef93b55`; 29/11 PostgreSQL 16 UTF-8, API 622, web integration 17/17 `3459351`) | 20/11: `POST /v1/shipments` 201 đơn `PF202611200DAG40`, tìm địa chỉ VIETMAP 5 kết quả ([week-08.md](../tv6/week-08.md)). 01/12 (`main@3aa8abe`): đơn X4 `PF20261201P7Q571` trả 201, replay cùng key 201, đổi payload 409 `IDEMPOTENCY_KEY_CONFLICT`, thiếu key 400, trường lạ 400, không token 401 ([week-11.md](../tv6/week-11.md)) | Đạt local và Cloud 01/12; chờ hồi quy release candidate 04/12 |
| AC02 | Admin gán và gán lại tài xế trước khi lấy hàng; khóa dòng chống gán cạnh tranh | Đạt PostgreSQL local (07/11 TC02.1–02.4, TC02.6, rollback, gán đồng thời 5 request đều 200; 11/11 TC02.5 reassign vs pickup `730a84c`) | 20/11: `POST /assign` 200 đơn `PF202611200DAG40` ([week-08.md](../tv6/week-08.md)). 01/12: đơn X3 `PF202612018PC50G` gán lại Driver B sang E; đơn X4 gửi đồng thời 2 lệnh gán lại đều 200 nối tiếp giữ 1 tài xế, gán ID Customer 400, gán sau pickup 409 ([week-11.md](../tv6/week-11.md)) | Đạt local và Cloud 01/12; chờ hồi quy release candidate 04/12 |
| AC03 | Tài xế được gán lấy hàng và giao hàng; gọi lặp không ghi thêm; sai người hoặc sai bước bị chặn | Đạt PostgreSQL local (11/11 TC03.1–03.3 `730a84c`; 17/11 sửa BUG-W8-01, Deliver đồng thời 10 vòng đạt 3/3 lượt trên `ef93b55`; 22/11 PR #51 TC03.4 Deliver đối đầu Fail 10 vòng đạt, API 606/616) | 17/11: `PF20261117CGDANJ` lấy/giao trên `backend-service-00036-f67` ([report.md](../evidence/driver-cloud-week8/report.md)). 20/11: `/pickup` 200, `/deliver` 200 ([week-08.md](../tv6/week-08.md)). 01/12: đơn X4 giao trước lấy 409, lấy lặp 200 không thêm mốc, Driver B cũ 403, giao lặp 200 giữ ghi chú đầu, fail sau giao 409 ([week-11.md](../tv6/week-11.md)) | Đạt local và Cloud 01/12; chờ hồi quy release candidate 04/12 |
| AC04 | Driver gửi GPS; Worker ghi `location_history` và `current_locations`, mẫu đầu tiên thắng, không lùi vị trí, ACK sau commit | Đạt PostgreSQL local không qua Pub/Sub (14/11 `bbdfe83`: `gps-duplicate-order` 3/3, `gps-writer` 5/5, manifest 8 mẫu ra 4 dòng history, 1 dòng current, 8 ACK; Worker/shared 174/174 ngày 17/11; client emitter 113/113, Edge 47/47 mock) | 17–18/11: 17/17 accepted (`backend-service-00037-4c5`, `worker-service-00025-hnp`), offline 30s giữ buffer rồi gửi bù, replay 9 mẫu DLQ trên `worker-service-00026-xkd`, SQL Studio đủ seq 1–17 và current seq 11 ([evening-report.md](../evidence/driver-cloud-week8/evening-report.md)). 20/11: 33/33 mẫu 202 ([week-08.md](../tv6/week-08.md)). 01/12: đơn X4 mẫu mới 202, mẫu cũ hơn 20s 202 không kéo lùi, mẫu tương lai 2 phút 400 ([week-11.md](../tv6/week-11.md)) | Đạt local và luồng chức năng Cloud 01/12; đối chiếu SQL dưới tải LT01/LT06 và quyền DLQ của Worker chưa chạy |
| AC05 | Customer chủ đơn xem vị trí gần real-time, ẩn hoặc hiện theo trạng thái, nhãn vị trí cũ | Đạt PostgreSQL local và browser mock (15/11 `a9df87b`: `tracking.postgres` 8/8; 18/11 web integration Nest/PGlite 12/12, browser 390/1440px, 50/50 test tracking) | 20/11: `/tracking` 200, nhãn "GPS mới", tọa độ cập nhật sau 1 chu kỳ polling, ẩn khi giao xong ([week-08.md](../tv6/week-08.md)). 23/11: nền CARTO Voyager hiển thị đủ ([week-09.md](../tv6/week-09.md)). 01/12: X1 GPS mới/cũ 39s/ẩn sau giao, X3 thiếu GPS `null`, X4 cập nhật vị trí và ẩn sau giao ([week-11.md](../tv6/week-11.md)) | Đạt local và Cloud 01/12 ở mức chức năng; chưa đo tải 500 poller (LT04/NF04) |
| AC06 | Lịch sử trạng thái đúng thứ tự, đúng người thực hiện, đúng phạm vi quyền | Đạt PostgreSQL local (11/11 TC06.1 đủ 5 bước `730a84c`, lọc và scope 403; 29/11 API 622, web integration 17/17) | 17/11 (`PF20261117CGDANJ`), 20/11 (`PF202611200DAG40`, 4 bước), 23/11 (`PF20261123Z47ZC6`, 4 mốc tới `DELIVERY_FAILED`), 01/12 (`PF20261201P7Q571`, 7 mốc đúng thứ tự, gọi lặp không thêm mốc) ([week-08.md](../tv6/week-08.md), [week-09.md](../tv6/week-09.md), [week-11.md](../tv6/week-11.md)) | Đạt local và Cloud 01/12; chờ hồi quy release candidate 04/12 |
| AC07 | Báo giao thất bại sau khi lấy hàng; phát hiện giao trễ | Đạt PostgreSQL local và web integration (22/11 PR #51 API 606/616, TC03.4 và TC10 `fail`; web integration 15/15, browser 10 lượt mock; 29/11 ca lý do 500 emoji đạt trên UTF-8) | Báo thất bại 23/11: đơn `PF20261123Z47ZC6`, Driver bấm đúp chỉ 1 request 200, gọi lặp API giữ lý do đầu, 3 role xem đúng ([week-09.md](../tv6/week-09.md)). Giao trễ 01/12: đơn X1 `PF20261201JFRKHG` trước hạn `isLate = false`, giao sau hạn 10s trả `isLate = true` ([week-11.md](../tv6/week-11.md)) | Đạt local và Cloud (23/11 và 01/12); chờ hồi quy cả hai trên release candidate 04/12 |
| AC08 | Thông báo tạo cùng lúc đổi trạng thái; người dùng chỉ đọc thông báo của mình | Đạt local (07/11 API10 16 HTTP mock + 5 SQL PostgreSQL thật; 22/11 web integration Nest/PGlite 15/15, browser 390/1440px mock) | 20/11: FAIL do BUG-W8-03 ([week-08.md](../tv6/week-08.md)). 23/11: đạt với `PF20261123Z47ZC6` (4 thông báo) và `PF202611232Z96NB` (hiện sau khoảng 10,5 giây) ([week-09.md](../tv6/week-09.md)). 01/12: X4 đủ 7 thông báo của Customer A, Customer B không thấy ([week-11.md](../tv6/week-11.md)) | Đạt local và Cloud 01/12; chờ hồi quy release candidate 04/12 |
| AC09 | ETA Haversine 20 km/h khi đơn đang giao và vị trí còn mới; không sửa hạn giao | Đạt local (25/11 UI ETA 43/43, browser mock; 29/11 `develop@3459351` PostgreSQL 16 UTF-8, TC09.1–09.4 kể cả biên 0s/30s bằng đồng hồ cố định, web integration 17/17, API 622, web 635) | 20/11: NOT RUN trên UI ([week-08.md](../tv6/week-08.md)). 01/12 (`main@3aa8abe`, Hosting `index-BrE0saG7.js`): X1 fresh 4.662 m / 840s, UI hiện "14 phút, 4,7 km, Dự kiến tới 22:54"; stale 39s trả `LOCATION_STALE`; X3 missing trả `LOCATION_MISSING`; X1 sau giao ẩn ETA (`NOT_PICKED_UP`); giữ nguyên `expectedDeliveryAt` ([week-11.md](../tv6/week-11.md)) | Đạt local và Cloud 01/12; chờ hồi quy release candidate 04/12 |
| AC10 | Phân quyền 3 role; sai quyền 403, chưa liên kết user 409, không token 401 | Đạt PostgreSQL local (11/11 TC10.1–10.3 `730a84c`; 22/11 thêm `fail`; 23/11 và 29/11 ma trận quyền chéo, đoán ID 403, trường lạ 400, reassign 403/200 `3459351`) | Không token/token sai 401 (07/11, 17/11, 20/11, 29/11, 30/11). 20/11: Driver không gán mở đơn 403 ([week-08.md](../tv6/week-08.md)). 01/12: 5 tài khoản thật trên X3, Customer B 403, Driver E chưa gán 403, Driver B 200 rồi thành 403 sau gán lại sang Driver E ([week-11.md](../tv6/week-11.md)) | Đạt local và các ca 401/403 Cloud 01/12; ca 409 `USER_NOT_PROVISIONED` mới kiểm local; chờ hồi quy release candidate 04/12 |

Lưu ý: bảng trạng thái trong [features.md](../features.md) vẫn ghi `local` cho nhiều AC vì chưa được cập nhật sau các lượt Cloud ngày 20/11, 23/11 và 01/12. Toàn bộ AC01–AC10 vẫn phải chạy lại một lượt trên release candidate ngày 04/12 kèm đầy đủ revision API, Worker và Hosting.

## Yêu cầu phi chức năng

Bảng dưới tóm tắt từ [nfr-results.md](nfr-results.md) tính đến hết ngày 01/12/2026. Chưa có yêu cầu phi chức năng nào chạy ở cấu hình tải chuẩn trên Cloud nên mọi kết luận đều giữ nguyên `Chưa đo`.

| Mã | Yêu cầu | Ngưỡng theo repo / đặc tả | Lượt đo dự kiến | Kết quả đã có | Kết luận | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- |
| NF01 | GPS ingest chịu tải nền | Chưa ghi ngưỡng trong repo, đối chiếu đặc tả v1.4; mức tải khoảng 60 event/s | LT01 (62,5 event/s, 500 Driver, warm-up 2 phút, đo 10 phút) | Mới có dry-run Cloud 28/11 (1 Driver, 12 request, 0,125 event/s) | Chưa đo | Chưa có |
| NF02 | GPS ingest chịu tải đỉnh | Chưa ghi ngưỡng trong repo, đối chiếu đặc tả v1.4; mức tải 300 event/s | LT02 (300 event/s, 10 phút) và LT03 (burst 300 trong 1 phút rồi xả) | Chưa có | Chưa đo | Chưa có |
| NF03 | Create và Assign cùng tải khác | Chưa ghi ngưỡng trong repo, đối chiếu đặc tả v1.4; Create 5/s, Assign 5/s | LT05 (GPS nền, tracking, Create 5/s, Assign 5/s) | Chưa có; script LT05 chưa hoàn tất | Chưa đo | Chưa có |
| NF04 | Đọc tracking cho Customer và Admin | p95 dưới 300 ms | LT04 (500 poller, chu kỳ 5s và 10s, mỗi lượt 10 phút) và LT05 | Mới có smoke local 18/11 (Nest + PGlite, Firebase mock, 10 poller, 2–4 mẫu/kịch bản, p95 11–13 ms) | Chưa đo | [report.md](../evidence/tracking-read-week9/report.md), [smoke.json](../evidence/tracking-read-week9/smoke.json) (local) |
| NF05 | Độ trễ nhận GPS (`POST /v1/locations`) | p95 HTTP dưới 150 ms (`http_req_duration{phase:measure}`) | LT01 | Dry-run Cloud 28/11 (`backend-service-00041-g24`, `worker-service-00033-jlq`): 12/12 accepted, p95 805,96 ms, backlog 0; dry-run 21/11: 12/12 accepted, p95 1.209,90 ms (đều chỉ 1 Driver) | Chưa đo | [week-10-cloud.md](../evidence/gps-ingest-load/week-10-cloud.md), [week-09-cloud.md](../evidence/gps-ingest-load/week-09-cloud.md) (dry-run) |
| NF06 | Phục hồi sau khi Worker dừng | Thời gian xả dưới 60 giây, không thiếu mẫu đã accepted | REC01 (dừng Worker 60 giây, đếm backlog, đo thời gian xả) | Mới có REC02–REC05 trong bộ nhớ và lượt replay 17 mẫu ngày 18/11 trên `worker-service-00026-xkd` | Chưa đo | [worker-recovery-handoff.md](../features/worker-recovery-handoff.md), [deploy.md](../features/deploy.md) |
| NF11 | Chi phí vận hành | Dưới 50 USD mỗi tháng | Báo cáo chi phí TV5 và TV6 | Chưa có báo cáo chi phí và deployment record chạy nền đầy đủ | Chưa đo | Chưa có |
| NF12 | Rollback và khôi phục | Chưa ghi ngưỡng trong repo, đối chiếu đặc tả v1.4 | Thử rollback API và sao lưu/khôi phục Cloud SQL | Chưa có biên bản rollback và restore | Chưa đo | Chưa có |

Ngoài bảng trên, tiêu chí NF08 (chống trùng và không lùi vị trí dưới tải qua LT06) cũng chưa chạy trên Cloud. Ngưỡng chính thức của NF01, NF02, NF03 và NF12 cần tra lại Phần IV của đặc tả v1.4 trước khi kết luận sau đợt đo ngày 02–03/12.

## Câu 6: hệ thống chịu 5× và 10× tải

Mức tải quy chiếu theo [infra/load/README.md](../../infra/load/README.md) và [hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md): tải nền LT01 là 62,5 event/s (3.750 lượt/phút trên 500 Driver, chu kỳ 8 giây, warm-up 2 phút, đo 10 phút); tải 5× là 300 event/s (18.000 lượt/phút trong LT02 kéo dài 10 phút và LT03 tăng 1 phút rồi về baseline để đo thời gian xả); tải 10× tương ứng khoảng 600–625 event/s.

Dữ liệu đã có tính đến 01/12/2026 chỉ gồm hai lượt dry-run trên Cloud ở tải nhỏ và các lượt smoke local. Ngày 21/11/2026 (`backend-service-00039-hng`, `worker-service-00032-mj2`): 1 Driver, 90 giây, 12 offered / 12 accepted (0,125 event/s), 0 lỗi, p95 HTTP 1.209,90 ms, tổng backlog `gps-events-sub` bằng 0 tại các mốc 1 phút. Ngày 28/11/2026 (`backend-service-00041-g24`, `worker-service-00033-jlq`): 1 Driver, 90 giây, 12 offered / 12 accepted (0,125 event/s), 0 lỗi, p95 HTTP 805,96 ms (`805,96251 ms`), backlog 0 tại các mốc 1 phút; cả hai lượt đều đưa 12 mẫu vào nhánh `history-only: clock_skew` do đồng hồ máy k6 chạy nhanh hơn server (chưa chạy đối chiếu SQL). Ở local với Firebase/lookup/Pub/Sub mock ngày 15/11, smoke 2 Driver đạt p95 HTTP 27,36 ms.

Cảnh báo: số dry-run trên chỉ chạy 1 Driver ở tốc độ 0,125 event/s (1/500 mức baseline), đồng thời p95 quan sát đã vượt ngưỡng NF05 (< 150 ms). Không được dùng kết quả dry-run hoặc script chạy trong bộ nhớ `worker-load-benchmark.mjs` làm bằng chứng hệ thống chịu được tải 1×, 5× hay 10×.

Khung trả lời khi bảo vệ dựa trên kiến trúc thực tế và số liệu đo được ở ngày 02–03/12:

1. Luồng xử lý và giới hạn thiết kế đã xác định trong code ([ARCHITECTURE.md](../../ARCHITECTURE.md)): API `POST /v1/locations` chỉ publish sự kiện lên Pub/Sub topic `gps-events` và trả 202, tách phần ghi PostgreSQL sang Worker (Streaming Pull `gps-events-sub`). Tuy vậy, mỗi request tới API đều qua `FirebaseTokenVerifierService` gọi `verifyIdToken(token, true)` và `getUser(decodedToken.uid)` cộng với truy vấn bảng `users`; đồng thời pool `pg` trong API và Worker đều đang đặt `max: 5` connection mỗi instance (`connectionTimeoutMillis: 5000`, `statement_timeout: 5000`).
2. Kết quả tải nền LT01 (1×, 62,5 event/s): revision API/Worker `[chờ số LT01]`, offered `[chờ số LT01]`, accepted `[chờ số LT01]`, committed trong SQL `[chờ số LT01]`, p95 HTTP `phase:measure` `[chờ số LT01]` ms (ngưỡng < 150 ms), backlog cao nhất `[chờ số LT01]`, kết luận NF01/NF05 `[chờ số LT01]`. Nếu áp dụng thay đổi cấu hình Cloud Run/Pub/Sub để đạt NF05, ghi rõ từng cấu hình trước và sau: `[chờ số LT01]`.
3. Kết quả tải đỉnh 5× (300 event/s qua LT02 và LT03): revision và cấu hình min/max instance `[chờ số LT02/LT03]`, LT02 offered/accepted/committed `[chờ số LT02/LT03]`, p95 HTTP `[chờ số LT02/LT03]` ms, tỷ lệ lỗi `[chờ số LT02/LT03]`, số instance API và Worker tự co giãn lúc đỉnh `[chờ số LT02/LT03]`. Trong LT03 (burst 1 phút): backlog cực đại trên `gps-events-sub` `[chờ số LT02/LT03]`, tuổi tin chưa ACK lâu nhất `[chờ số LT02/LT03]` giây, thời gian xả backlog về 0 `[chờ số LT02/LT03]` giây, kết luận NF02 `[chờ số LT02/LT03]`.
4. Phân tích tải 10× (~600–625 event/s): repo chưa có lượt chạy 10× nên phần này trả lời bằng suy luận dựa trên độ dốc latency, thông lượng commit của Worker và mức dùng connection DB giữa LT01 và LT02/LT03: `[chờ số LT02/LT03]`. Điểm nghẽn dự kiến cần kiểm soát trước khi tăng lên 10× gồm độ trễ hai bước tra Firebase Auth ở mỗi request, số kết nối mở tới Cloud SQL tăng tuyến tính theo số instance nhân với pool `max: 5`, và tốc độ commit transaction tuần tự trên từng cặp `location_history`/`current_locations` ở Worker (`[chờ số LT02/LT03]` để xác định thành phần chạm giới hạn trước).

## Câu 11: chi phí

Ngưỡng nghiệm thu NF11 theo [hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md) là tổng chi phí vận hành dưới 50 USD mỗi tháng.

Thông tin cấu hình hiện có trong repo ([deploy.md](../features/deploy.md), [report.md](../evidence/driver-cloud-week8/report.md), [evening-report.md](../evidence/driver-cloud-week8/evening-report.md)): Cloud SQL `int3326esql` (ghi nhận ngày 17/11 là máy 2 vCPU / 8 GB) đang được bật theo khung giờ kiểm thử rồi tắt về `Stopped` để tránh tính phí liên tục; Cloud Run `worker-service` cần `min instances = 1` và `CPU allocation = Instance-based` để giữ Streaming Pull chạy nền, nhưng ở tuần 8 đã phải hoàn nguyên về `min 0` và `Request-based` sau khi test 20 phút; dự án còn dùng Cloud Run `backend-service`, Artifact Registry, Pub/Sub (`gps-events`, `gps-events-sub`, `gps-events-dlq`), Firebase Auth/Hosting, Secret Manager và key bên thứ ba (CARTO, VIETMAP).

Cảnh báo: đến ngày 01/12/2026 chưa có deployment record cho cấu hình chạy nền liên tục và chưa có bảng kê từ GCP Billing; không được ước đoán tổng USD hay kết luận đạt NF11 khi chưa có báo cáo chi phí của TV5.

Khung trả lời khi bảo vệ (điền sau ngày 03/12):

| Thành phần | Cấu hình / quy mô | Số giờ hoặc lưu lượng thực | Chi phí dự kiến tháng (USD) |
| --- | --- | --- | --- |
| Cloud SQL (`int3326esql`) | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` |
| Cloud Run `backend-service` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` |
| Cloud Run `worker-service` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` |
| Pub/Sub và DLQ | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` |
| Artifact Registry, Logs/Monitoring, Secret Manager | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` |
| Firebase Auth/Hosting và dịch vụ ngoài (CARTO, VIETMAP) | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` | `[chờ báo cáo chi phí TV5]` |
| Tổng cộng | | | `[chờ báo cáo chi phí TV5]` |

Kết luận NF11 (< 50 USD/tháng): `[chờ báo cáo chi phí TV5]`. Phần giải trình cần nêu rõ sự chênh lệch chi phí giữa phương án bật Cloud SQL và Worker `min 1` theo khung giờ demo/test so với chạy liên tục 24/7 (`[chờ báo cáo chi phí TV5]`).

## Lỗi đã gặp và hạn chế

Danh mục đầy đủ các lỗi đã gặp (gồm lỗi Worker NACK khóa ngoại `23503`, sự cố publish GPS 503 và 9 mẫu vào DLQ tuần 8, Cloud SQL dừng gây 503, lỗi tải danh sách ngày 29/11, lỗi quyền CD #1 ngày 30/11) và các hạn chế còn lại xem tại [known-issues.md](known-issues.md).

Tóm tắt ba lỗi được cấp mã trong [week-08.md](../tv6/week-08.md) và [week-09.md](../tv6/week-09.md):

1. BUG-W8-01 (TC03.4, Deliver đồng thời): Khi hai request `POST /v1/shipments/{id}/deliver` của cùng tài xế đến đồng thời trên đơn `PICKED_UP`, 59 trên 60 vòng có một request trả 503 `SERVICE_UNAVAILABLE` thay vì 200 no-op vì đọc lại `terminalAt` theo snapshot cũ dưới mức `READ COMMITTED` sau khi chờ khóa `FOR UPDATE` (dữ liệu DB vẫn ghi đúng 1 event và 1 thông báo). TV1 sửa ở PR #38 (`fe02ad5`), TV6 kiểm lại trên `ef93b55` đạt 3/3 lượt (10 vòng/lượt), sau đó gộp vào `runLockedTransition` ở PR #51.
2. BUG-W8-02 (phát hiện 20/11/2026 trên bản đồ Cloud): Mọi bản đồ trên `https://int3326e.web.app` hiển thị "API KEY REQUIRED" của CARTO do dùng sai loại key trong `VITE_CARTO_API_KEY`. TV3 và TV5 đã thay key basemap CARTO và deploy lại Hosting; kiểm tra ngày 23/11 trên đơn `sh_01M6C54T5MNE2EZSSSH6DXYD5E` nền CARTO Voyager đã hiển thị đủ. Còn nợ việc giới hạn domain cho key và xác nhận xóa hai token CARTO cũ.
3. BUG-W8-03 (phát hiện 20/11/2026 trên AC08): Trang `/customer/notifications` chỉ hiện "Dữ liệu minh họa" với thông báo mẫu `#PF-89021`, không gọi `GET /v1/notifications`. Đã sửa ở PR #56 và xác nhận đạt trên Cloud ngày 23/11 với đơn `PF20261123Z47ZC6` (đủ 4 thông báo thật) và `PF202611232Z96NB` (tự cập nhật sau khoảng 10,5 giây).

Các hạn chế chính còn mở trước bảo vệ: chưa có số đo tải chuẩn (LT01–LT05, REC01) và chi phí thực tế; revision API/Worker của lượt Cloud 01/12 chưa đọc trực tiếp từ Console; chưa có biên bản rollback và restore Cloud SQL; quyền publish `gps-events-dlq` của Worker và dọn 9 bản gốc DLQ từ ngày 18/11 chưa xác nhận trên GCP; chưa chốt danh sách 8 use case bắt buộc (`W11-TV6-01a`).

## Việc còn lại trước bảo vệ

Lọc từ [hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md), chỉ giữ các hạng mục chưa có bằng chứng tính đến hết ngày 01/12/2026:

| Mốc | Chủ trì | Việc chưa có bằng chứng | Tiêu chí / đầu ra |
| --- | --- | --- | --- |
| Tồn ngày 1 (01/12) | TV5 Minh Anh | Ghi SHA và revision của CD `main@3aa8abe` vào `deploy.md`; cấp quyền publish `gps-events-dlq` cho Worker; giới hạn domain key CARTO và xóa hai token cũ; xóa topic thử nghiệm tuần 4; báo giờ bật/tắt Cloud SQL và Worker min 1 | Có dòng revision/SHA và ảnh hoặc lệnh xác nhận |
| Tồn ngày 1 (01/12) | TV4 Quang | Đồng bộ giờ máy chạy k6 với NTP (dưới 100 ms) và chạy thử LT01 5 phút | Số offered, accepted, p95 và xác nhận lệch giờ |
| Tồn ngày 1 (01/12) | TV2 Na | Viết kịch bản REC01 và manifest LT06 chạy được ở local | Kịch bản trong `docs/features/` hoặc `infra/` |
| Tồn ngày 1 (01/12) | TV3 Tuấn | Chụp ảnh ETA 390/1440 px trên Cloud và chuẩn bị dữ liệu 500 đơn cho LT04 | Ảnh trên Cloud và fixture LT04 |
| Tồn ngày 1 (01/12) | TV1 Khánh | Viết script LT05 (Create 5/s, Assign 5/s) dùng lại `infra/load` và rà OpenAPI khớp code | Script LT05 chạy được local |
| Ngày 2 (02/12) | TV4 Quang + TV5 | Chuẩn bị pool 500 Driver test và chạy LT01 (62,5 event/s, 2 phút warm-up, 10 phút đo); tinh chỉnh từng biến và đo lại nếu NF05 > 150 ms | Số liệu offered, accepted, committed SQL, p95, backlog; kết luận NF01, NF05 |
| Ngày 2 (02/12) | TV3 Tuấn + TV5 | Chạy LT04 trên Cloud (500 poller, chu kỳ 5s và 10s, mỗi lượt 10 phút) | p95 đọc và JSON thô; kết luận NF04 |
| Ngày 2 (02/12) | TV2 Na + TV5 | Chạy REC01 trên Cloud (dừng Worker 60 giây, đếm backlog, đo thời gian xả) | Thời gian xả dưới 60 giây, không thiếu mẫu; kết luận NF06 |
| Ngày 2 (02/12) | TV6 Đạt | Đối chiếu kết quả từng lượt đo ngày 2 với ngưỡng, cập nhật bảng NFR | Cập nhật `docs/qa/nfr-results.md` và `docs/tv6/week-11.md` |
| Ngày 3 (03/12) | TV4 Quang + TV5 | Chạy LT02 (300 event/s, 10 phút) và LT03 (burst 300 trong 1 phút rồi xả) | Kết luận NF02, số backlog/xả dùng cho Câu 6 |
| Ngày 3 (03/12) | TV1 Khánh + TV4 | Chạy LT05 (GPS nền + tracking + Create 5/s + Assign 5/s) | Kết luận NF03 và NF04 khi tranh tài nguyên |
| Ngày 3 (03/12) | TV2 Na | Chạy LT06 (mẫu mới, cũ, lặp theo manifest; đối chiếu `location_history` và `current_locations`) | Kết luận NF08 |
| Ngày 3 (03/12) | TV5 + TV6 | Thử rollback API về revision trước rồi về lại; sao lưu và khôi phục Cloud SQL; chạy lại luồng nghiệp vụ | Biên bản có giờ, lệnh, kết quả; kết luận NF12 |
| Ngày 3 (03/12) | TV5 + TV6 | Lập báo cáo chi phí (tài nguyên, giờ chạy, đơn giá, tổng tháng) | Kết luận NF11 (< 50 USD/tháng), số dùng cho Câu 11 |
| Ngày 4 (04/12) | Cả nhóm, TV5 | Đóng băng code lúc 12:00; merge `develop` vào `main`, CD deploy release candidate | SHA và revision cuối của API, Worker, Hosting |
| Ngày 4 (04/12) | TV6 Đạt | Hồi quy AC01–AC10 trên release candidate (cập nhật `docs/features.md`); chốt danh sách 8 use case bắt buộc; bổ sung mã BR và ngưỡng NF01/NF02/NF03/NF12 từ đặc tả v1.4 | Bảng AC đủ cột Cloud và revision; hoàn thiện `docs/qa/` |
| Ngày 4 (04/12) | TV1–TV5 | Hoàn thiện tài liệu bàn giao, hướng dẫn sử dụng, OpenAPI, migration/seed, ADR từng module và kiểm tài khoản demo cho giảng viên | Giảng viên tự kiểm được mọi luồng, không lộ secret |
| Ngày 5 (05/12) | TV6 Đạt, cả nhóm | Điền số LT02/LT03 vào Câu 6 và số chi phí vào Câu 11, chốt báo cáo QA cuối và slide bảo vệ trước 12:00; tập demo 1 lượt; duyệt PR chốt `main`; dọn tài nguyên thử nghiệm và giữ môi trường demo chạy | Hồ sơ bảo vệ và môi trường demo sẵn sàng |
