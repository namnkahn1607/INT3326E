# Khung slide bảo vệ - Phần kiểm thử và QA (TV6)

Mục lục: [Báo cáo QA cuối](bao-cao-qa-cuoi.md) · [Kết quả NFR](nfr-results.md) · [Ma trận truy vết](traceability.md) · [Lỗi và hạn chế](known-issues.md) · [Kế hoạch hoàn thành](../coordination/hoan-thanh-du-an.md)

Khung 10 slide cho buổi bảo vệ ngày 05/12/2026 (người trình bày: Đỗ Đức Đạt, TV6): Slide 1-8 là phần trình bày chính của TV6 (dưới 3 phút), Slide 9-10 là slide dự phòng cho câu hỏi 6 và câu hỏi 11. Các chỗ chưa có số đo giữ nguyên dạng `[chờ ...]` để điền sau các lượt chạy ngày 02-04/12/2026.

## Slide 1: Chiến lược kiểm thử theo ba môi trường

- Tách riêng kết quả mock, PostgreSQL local và Cloud; không lấy số giả lập kết luận cho Cloud.
- Mock / PGlite: kiểm UI và luồng nhanh (`635` test web, web integration `17/17`, `REC02-REC05` trong bộ nhớ).
- PostgreSQL 16 local (`29/11`): `622` test API, `174/174` Worker/shared (`17/11`); thiếu DB env sẽ skip test SQL thật.
- Cloud `int3326e` (`main@3aa8abe`, `01/12`): kiểm E2E 5 tài khoản thật; hồi quy cuối `[chờ hồi quy RC 04/12]`.

Hình: Sơ đồ luồng API -> Pub/Sub -> Worker -> Cloud SQL trích từ [ARCHITECTURE.md](../../ARCHITECTURE.md), kèm bảng phân tách ba môi trường từ [bao-cao-qa-cuoi.md](bao-cao-qa-cuoi.md).

Lời nói: Phần kiểm thử của nhóm tách bạch ba môi trường gồm mock, PostgreSQL 16 local và Cloud trên GCP để tránh dùng số giả lập kết luận cho vận hành thật. Ở local ngày 29/11, bộ API đạt 622 test và web integration đạt 17/17 ca. Một điểm cần lưu ý là khi thiếu biến môi trường DB, `npm run check` vẫn xanh dù các ca PostgreSQL thật bị bỏ qua.

## Slide 2: Kết quả nghiệm thu AC01-AC10 trên Cloud

| Nhóm AC | Nội dung chính | Kết quả Cloud (`01/12` và trước đó) | Còn chờ |
| --- | --- | --- | --- |
| AC01, AC02 | Tạo đơn `Idempotency-Key`, gán và gán lại khóa dòng | Đạt `01/12` (`X4`: 201/409/400/401, 2 lệnh gán đồng thời 200 nối tiếp; `X3`: B sang E) | `[chờ hồi quy RC 04/12]` |
| AC03, AC07 | Lấy/giao lặp no-op, báo thất bại, cờ `isLate` | Đạt `23/11` (fail 1 req `200`) và `01/12` (`X4` lặp `200`, `X1` trễ 10s `isLate=true`) | `[chờ hồi quy RC 04/12]` |
| AC04, AC05, AC09 | GPS không lùi, tracking ẩn/hiện, ETA 20 km/h | Đạt chức năng `17-18/11` (`17/17` SQL), `23/11`, `01/12` (`X1`, `X3`, `X4`) | `[chờ số LT01]`, `[chờ số LT04]`, `[chờ số LT06]` |
| AC06, AC08 | Lịch sử đúng thứ tự, thông báo thật theo đơn | Đạt `23/11` (4 thông báo, ~`10,5s`) và `01/12` (`X4`: 7 mốc, 7 thông báo) | `[chờ hồi quy RC 04/12]` |
| AC10 | Phân quyền 3 role (`401`, `403`, `409`) | Đạt `401`/`403` Cloud `01/12` (5 tài khoản trên `X3`) | Ca `409` mới kiểm local; `[chờ hồi quy RC 04/12]` |

Hình: Ảnh chụp bảng tổng hợp AC01-AC10 và kết quả giao trễ đơn `X1` trên giao diện Customer (`Giao thành công · Giao trễ`), nguồn [bao-cao-qa-cuoi.md](bao-cao-qa-cuoi.md) và [week-11.md](../tv6/week-11.md).

Lời nói: Trên bản Cloud triển khai ngày 30/11, nhóm đã kiểm lại chức năng ngày 01/12 với năm tài khoản thật và ghi nhận các luồng AC01 đến AC10 đều đạt ở mức chức năng. Các ca tải lớn như LT01, LT04 và LT06 vẫn đang chờ chạy chuẩn trong ngày 02 và 03/12. Toàn bộ bảng AC sẽ được hồi quy lại một lượt trên release candidate ngày 04/12 kèm `[chờ revision API/Worker 01/12]`.

## Slide 3: Ca phân quyền chéo và gán lại tài xế (AC02, AC10)

- Kiểm ngày `01/12` trên `main@3aa8abe` bằng 5 tab token thật (Customer A/B, Admin, Driver B/E) với đơn `X3` và `X4`.
- Customer B và Driver E chưa gán mở chi tiết, tracking hoặc gọi `pickup` đều nhận `403 FORBIDDEN_RESOURCE`.
- Admin gán lại `X3` từ Driver B sang Driver E: Driver B lập tức bị chặn `403` và mất đơn, Driver E mở `200`.
- Gửi đồng thời 2 lệnh gán lại trên `X4`: cả hai `200` nhưng chạy nối tiếp nhờ khóa dòng, giữ 1 tài xế.
- Gán nhầm ID Customer trả `400`; gán sau `PICKED_UP` trả `409`; ca `409 USER_NOT_PROVISIONED` mới kiểm local.

Hình: Chụp song song tab Driver B (bị chặn `403` / mất đơn khỏi danh sách) và tab Driver E (hiện đơn `200`) sau thao tác gán lại trên Cloud, đối chiếu ca `X3` trong [week-11.md](../tv6/week-11.md).

Lời nói: Với phân quyền và gán lại, khi Admin chuyển đơn X3 từ Driver B sang Driver E, tài xế cũ lập tức nhận mã 403 và mất đơn khỏi danh sách. Hai lệnh gán lại gửi đồng thời trên đơn X4 đều trả 200 nhưng chạy nối tiếp nhờ khóa dòng nên chỉ giữ một tài xế. Riêng ca 409 khi tài khoản chưa liên kết bảng `users` hiện mới kiểm ở local.

## Slide 4: Trạng thái ETA mới, cũ, thiếu và kết thúc (AC09)

| Trạng thái GPS (`01/12` Cloud) | Đơn / Điều kiện | Kết quả API và Giao diện |
| --- | --- | --- |
| GPS mới (8 giây) | `X1` `PICKED_UP`, `4.662 m` | `eta = 840s`, `isLocationStale = false`; UI hiện `"14 phút, 4,7 km, Dự kiến tới 22:54"` |
| GPS cũ (39 giây, > 30s) | `X1` `PICKED_UP` | `eta = null`, `LOCATION_STALE`; UI hiện `"GPS cũ"` và câu báo chưa thể ước tính |
| Thiếu GPS | `X3` `PICKED_UP`, chưa gửi GPS | `currentDriverLocation = null`, `eta = null`, `LOCATION_MISSING` |
| Kết thúc và hạn giao | `X1` `DELIVERED` (trễ 10s) | Ẩn vị trí và khối ETA (`NOT_PICKED_UP`); `expectedDeliveryAt` giữ nguyên `22:43:24` |

Hình: Ghép 4 ảnh màn hình chi tiết đơn trên Cloud (`int3326e.web.app`) tương ứng GPS mới, GPS cũ, thiếu GPS và sau giao (khung 390/1440 px), đối chiếu số đo trong [week-11.md](../tv6/week-11.md).

Lời nói: Với ETA dùng công thức Haversine ở vận tốc 20 km/h, bản Cloud ngày 01/12 hiển thị đúng bốn trạng thái gồm GPS mới, GPS cũ quá 30 giây, thiếu GPS và đơn đã kết thúc. Ở ca GPS cũ 39 giây, hệ thống ẩn ETA và báo rõ lý do `LOCATION_STALE` thay vì tính sai. Suốt vòng đời đơn, hạn giao `expectedDeliveryAt` luôn giữ nguyên để phục vụ phát hiện giao trễ.

## Slide 5: Lỗi đã gặp và cách xử lý

| Mã / Sự cố | Triệu chứng và Nguyên nhân | Xử lý và Bằng chứng |
| --- | --- | --- |
| BUG-W8-01 | Hai `POST /deliver` đồng thời: `59/60` vòng có 1 ca `503` do đọc snapshot cũ dưới `READ COMMITTED` | PR `#38`, gộp `runLockedTransition` PR `#51`; kiểm lại đạt `3/3` lượt (`10` vòng/lượt) |
| BUG-W8-02 | Bản đồ Cloud hiện `"API KEY REQUIRED"` do `VITE_CARTO_API_KEY` dùng sai API Access Token | TV3/TV5 đổi sang key basemap; bản đồ Cloud `23/11` hiển thị đủ (chờ giới hạn domain) |
| BUG-W8-03 | Trang Thông báo hiện `"Dữ liệu minh họa"` (`#PF-89021`), không gọi `GET /v1/notifications` | PR `#56`; Cloud `23/11` đủ 4 thông báo thật, tự cập nhật sau ~`10,5` giây |
| Sự cố Worker và CD | Worker NACK `23503` kẹt hàng đợi (`16/11`); 9/17 mẫu DLQ (`18/11`); CD #1 thiếu quyền (`30/11`) | PR `#57` đẩy lỗi vĩnh viễn vào DLQ; replay 9 mẫu (`00026-xkd`); cấp `artifactregistry.writer` |

Hình: Ảnh so sánh trước/sau sửa lỗi bản đồ CARTO hoặc trang Thông báo thật trên Cloud, kèm ảnh đối chiếu SQL sau replay DLQ [sql-current-after-recovery.png](../evidence/driver-cloud-week8/sql-current-after-recovery.png), nguồn [known-issues.md](known-issues.md).

Lời nói: Ba lỗi có mã từ tuần 8 gồm lỗi 503 giả khi hai lệnh giao hàng đến đồng thời, lỗi hiển thị key bản đồ CARTO và trang thông báo dùng dữ liệu mẫu đều đã sửa và xác nhận lại trên Cloud. Về vận hành, Worker đã bổ sung nhánh đẩy lỗi vĩnh viễn như khóa ngoại `23503` sang DLQ để không kẹt hàng đợi. Lỗi thiếu quyền ghi Artifact Registry ở lượt CD đầu cũng đã được cấp bù để triển khai bản 30/11.

## Slide 6: Yêu cầu phi chức năng (NFR) và Load Test

| Mã | Mức tải / Ngưỡng | Đã có (tham khảo, không kết luận) | Kết luận chính thức |
| --- | --- | --- | --- |
| NF01, NF05 | Tải nền ~`60`/`62,5` event/s; p95 HTTP `< 150 ms` | Dry-run `28/11` (1 Driver, 12 req): p95 `805,96 ms` | Chưa đo (`[chờ số LT01]`) |
| NF02 | Tải đỉnh `300` event/s (10 phút) và burst 1 phút | Chưa có | Chưa đo (`[chờ số LT02/LT03]`) |
| NF03 | Create `5/s`, Assign `5/s` khi chạy cùng tải khác | Chưa có (script đang viết) | Chưa đo (`[chờ số LT05]`) |
| NF04 | `500` poller (5s/10s), p95 `< 300 ms` | Smoke local PGlite (10 poller): `11-13 ms` | Chưa đo (`[chờ số LT04]`) |
| NF06 | Dừng Worker 60s, xả `< 60s`, không mất mẫu | `REC02-REC05` trong bộ nhớ; replay 17 mẫu `18/11` | Chưa đo (`[chờ số REC01]`) |
| NF11, NF12 | Chi phí `< 50 USD/tháng`; rollback và restore | Chưa có báo cáo chi phí và biên bản | Chưa đo (`[chờ báo cáo chi phí TV5]`, `[chờ biên bản rollback/restore NF12]`) |

Hình: Biểu đồ hoặc ảnh kết quả tóm tắt từ k6 và đồ thị backlog Pub/Sub của lượt đo tải, nguồn [nfr-results.md](nfr-results.md), [week-10-cloud.md](../evidence/gps-ingest-load/week-10-cloud.md) và [report.md](../evidence/tracking-read-week9/report.md).

Lời nói: Tính đến hết ngày 01/12, tất cả các chỉ tiêu phi chức năng từ NF01 đến NF12 đều giữ trạng thái chưa đo vì chưa chạy ở cấu hình tải chuẩn trên Cloud. Hai lượt dry-run ngày 21 và 28/11 chỉ chạy một tài xế với p95 đạt 805,96 ms nên không dùng để kết luận NF05. Số liệu chính thức và ca NF08 qua LT06 sẽ được cập nhật sau đợt đo ngày 02 và 03/12, đồng thời đối chiếu lại ngưỡng NF01, NF02, NF03, NF12 theo đặc tả v1.4.

## Slide 7: Ma trận truy vết yêu cầu -> thiết kế -> test -> bằng chứng

| Yêu cầu (FR / AC) | Thiết kế và Mã nguồn | Kiểm thử đại diện | Bằng chứng và Khoảng trống |
| --- | --- | --- | --- |
| FR01-03, FR06-08 (AC01-03, 06-08) | `API01-07, 10`, `DATA02/06` (`shipments`, `assignments`, `notifications`) | `shipment-flow.postgres.spec.ts`, `shipments.postgres.spec.ts` | Cloud `20/11`, `23/11`, `01/12` (chưa chung 1 RC) |
| FR04-05, FR09 (AC04-05, 09) | `API08-09, EVT01, DATA04-05, ETA01` (`location`, `worker`, `eta.ts`) | `gps-writer.postgres.spec.ts`, `tracking.postgres.spec.ts`, `eta.spec.ts` | Cloud `17-18/11`, `01/12`; chờ `LT01/04/06` |
| FR10 (AC10) | `AUTH01, API11` (`guards/`, `admin/`) | `roles.guard.spec.ts`, `admin-directory.postgres.spec.ts` | Cloud `01/12` (`401/403`); ca `409` mới ở local |
| NFR (NF01-06, NF11-12) | [ARCHITECTURE.md](../../ARCHITECTURE.md), [deploy.md](../features/deploy.md), `infra/load/` | `gps-ingest.js`, `tracking-read.mjs`, `recovery-scenarios.spec.ts` | `Chưa đo` trên Cloud; `[chờ danh sách 8 use case & mã BR]` |

Hình: Sơ đồ chuỗi truy vết từ mã yêu cầu sang file thiết kế, file test và bằng chứng Cloud, trích từ [traceability.md](traceability.md).

Lời nói: Ma trận truy vết nối từng tiêu chí AC01 đến AC10 và các NFR với module xử lý, file test tự động và bằng chứng chạy thực tế trên Cloud hoặc local. Hiện ma trận còn thiếu mã BR và ngưỡng chính thức của bốn tiêu chí NF01, NF02, NF03, NF12 cần đối chiếu lại đặc tả v1.4. Nhóm cũng cần chốt danh sách tám use case bắt buộc và gắn revision cụ thể trước buổi bảo vệ.

## Slide 8: Hạn chế còn lại của hệ thống

- Chưa có số đo tải/phục hồi chuẩn (`LT01-LT05`, `REC01`), biên bản rollback/restore (`NF12`) và chi phí thực (`NF11`).
- Vận hành nền Worker: chưa có deployment record `min 1` và `Instance-based`; quyền publish `gps-events-dlq` và dọn 9 bản gốc DLQ chưa xác nhận.
- An toàn GCP và API: key CARTO chưa giới hạn domain, 2 token cũ chưa xác nhận xóa; topic thử tuần 4 còn trên GCP; tracking kiểm `404` trước `403`.
- Kiểm thử và hợp đồng: thiếu CI chạy PostgreSQL thật nên `npm run check` bỏ qua test DB khi thiếu env; `409` chưa kiểm Cloud; ETA kết thúc trả `NOT_PICKED_UP`.
- Hồ sơ chưa khóa: thiếu `[chờ revision API/Worker 01/12]`, `[chờ hồi quy RC 04/12]`, `docs/features.md` chưa nâng Cloud và `[chờ danh sách 8 use case & mã BR]`.

Hình: Bảng phân loại hạn chế theo 4 nhóm (NFR/Vận hành, GCP/Bảo mật, Kiểm thử/Hợp đồng, Hồ sơ bàn giao) từ [known-issues.md](known-issues.md) và [hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md).

Lời nói: Các hạn chế chính còn mở trước ngày bảo vệ tập trung vào việc hoàn tất đo tải chuẩn, thử nghiệm phục hồi REC01, rollback API và sao lưu khôi phục Cloud SQL. Về cấu hình GCP, nhóm cần xác nhận quyền publish DLQ cho Worker, dọn chín mẫu DLQ cũ, giới hạn domain cho key CARTO và xóa các tài nguyên thử nghiệm tuần 4. Trên CI, nhóm cần bổ sung service PostgreSQL để không bỏ sót các ca SQL thật khi chạy kiểm tra tự động.

## Slide 9: Dự phòng Câu 6 - Hệ thống chịu tải 5x và 10x

- Mức tải quy chiếu: `1x` (`LT01`) = `62,5 event/s` (500 Driver, chu kỳ 8s); `5x` (`LT02/LT03`) = `300 event/s`; `10x` = ~`600-625 event/s`.
- Kiến trúc tách ghi DB: `POST /v1/locations` publish Pub/Sub rồi trả `202`, Worker pull `gps-events-sub` ghi DB và ACK sau commit.
- Điểm nghẽn trong code: mỗi request qua `FirebaseTokenVerifierService` (`verifyIdToken` + `getUser`) và query `users`; pool `pg` đang `max: 5` connection/instance.
- Tải `1x` (`LT01`) và `5x` (`LT02/LT03`): dry-run `28/11` (1 Driver) p95 `805,96 ms` không dùng kết luận; chính thức `[chờ số LT01]`, `[chờ số LT02/LT03]`.
- Tải `10x` (~`600-625 event/s`): chưa chạy thực nghiệm, suy luận từ độ dốc latency, commit tuần tự Worker và `instance × 5` connection `[chờ số LT02/LT03]`.

Hình: Sơ đồ đường đi `POST /v1/locations` -> Firebase Auth -> Pub/Sub -> Worker -> `pg` pool (`max: 5`) kèm đồ thị xả backlog LT03, nguồn [ARCHITECTURE.md](../../ARCHITECTURE.md), [README.md](../../infra/load/README.md) và [bao-cao-qa-cuoi.md](bao-cao-qa-cuoi.md).

Lời nói: Ở tải nền 1x là 62,5 event/s và tải 5x là 300 event/s, thiết kế tách phần publish GPS trả 202 khỏi Worker ghi DB giúp API không phải chờ transaction PostgreSQL. Tuy nhiên, mỗi request vẫn phải xác thực Firebase hai bước và truy vấn bảng `users`, đồng thời pool `pg` đang giới hạn năm kết nối mỗi instance. Kết luận thực tế cho 5x và phần suy luận lên 10x sẽ dựa trên độ dốc p95, thông lượng commit và thời gian xả backlog của `[chờ số LT02/LT03]`.

## Slide 10: Dự phòng Câu 11 - Chi phí vận hành (NF11)

| Thành phần | Cấu hình / quy mô hiện ghi nhận | Chi phí dự kiến tháng (USD) |
| --- | --- | --- |
| Cloud SQL (`int3326esql`) | `2 vCPU / 8 GB`, hiện bật theo khung giờ test rồi tắt `Stopped` | `[chờ báo cáo chi phí TV5]` |
| Cloud Run (`backend-service`, `worker-service`) | Worker cần `min 1`, `Instance-based` để pull nền (tuần 8 hoàn nguyên `min 0`) | `[chờ báo cáo chi phí TV5]` |
| Pub/Sub (`gps-events`, `-sub`, `-dlq`) | Luồng nhận và retry/DLQ sự kiện GPS | `[chờ báo cáo chi phí TV5]` |
| Artifact Registry, Logs, Secret Manager, Firebase, CARTO, VIETMAP | Lưu image, secret, hosting/auth và map/geocoding | `[chờ báo cáo chi phí TV5]` |
| Tổng cộng và đối chiếu NF11 (`< 50 USD/tháng`) | So sánh chạy theo khung giờ demo/test so với chạy liên tục 24/7 | `[chờ báo cáo chi phí TV5]` |

Hình: Bảng đối chiếu GCP Billing và cấu hình chạy Cloud Run / Cloud SQL theo hai kịch bản giờ demo và 24/7, nguồn [bao-cao-qa-cuoi.md](bao-cao-qa-cuoi.md) và [deploy.md](../features/deploy.md).

Lời nói: Chỉ tiêu NF11 yêu cầu tổng chi phí vận hành dưới 50 USD mỗi tháng, nhưng đến ngày 01/12 chưa có bảng kê từ GCP Billing để kết luận. Hiện Cloud SQL `int3326esql` được bật theo khung giờ kiểm thử và tắt sau khi dùng, còn Worker chạy nền cần cấu hình `min 1` và `Instance-based`. Bảng chi phí đầy đủ sẽ đối chiếu hai phương án bật theo giờ demo và chạy liên tục 24/7 dựa trên `[chờ báo cáo chi phí TV5]`.
