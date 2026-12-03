# Lỗi đã gặp và hạn chế còn lại

Mục lục: [Kế hoạch kiểm thử](test-plan.md) · [Kế hoạch hoàn thành dự án](../coordination/hoan-thanh-du-an.md) · [Ma trận truy vết](traceability.md) · [Kết quả NFR](nfr-results.md)

File này gom lỗi đã gặp khi kiểm thử và hạn chế còn lại của hệ thống tính đến 01/12/2026, làm danh mục lỗi và hạn chế cho phần bàn giao. Nguồn: các báo cáo TV6 ([tuần 8](../tv6/week-08.md), [tuần 9](../tv6/week-09.md), [tuần 10](../tv6/week-10.md), [tuần 11](../tv6/week-11.md)), [nợ kỹ thuật](../tech-debt.md), [điều phối tuần 8, 9](../coordination/week-09.md) và [features.md](../features.md).

Repo chỉ đặt mã BUG-W8-01 đến BUG-W8-03. Các lỗi khác chưa có mã, nên cột mã ghi tên ngắn để tra, không phải mã chính thức.

## Lỗi đã gặp

| Mã | Mô tả | Phát hiện | Người sửa, PR | Trạng thái và bằng chứng |
| --- | --- | --- | --- | --- |
| BUG-W8-01 | Hai `POST /deliver` đồng thời của cùng tài xế: 59 trên 60 vòng có một request trả 503 thay vì 200 no-op. Dữ liệu vẫn đúng, nhưng tài xế bấm lặp thấy lỗi giả | Tuần 8, TC03.4, ngày chính xác không ghi trong repo | TV1, PR #38 (`fe02ad5`) | Đã sửa 17/11. Kiểm lại trên `ef93b55`: Deliver đồng thời 10 vòng đạt 3/3 lượt, API 561 đạt, 0 lỗi ([week-08](../tv6/week-08.md)). Gộp trong `runLockedTransition` ở PR #51, test Deliver đối đầu Fail đạt ([week-09](../tv6/week-09.md)) |
| BUG-W8-02 | Mọi bản đồ trên web Cloud chỉ hiện "API KEY REQUIRED" của CARTO vì `VITE_CARTO_API_KEY` là API Access Token, không phải key basemap | 20/11 | TV3 (cấu hình key), TV5 (build Hosting) | Hết trên Cloud 23/11: nền CARTO Voyager hiện đủ ([week-09](../tv6/week-09.md)). Key chưa giới hạn domain, xem hạn chế bên dưới |
| BUG-W8-03 | Trang Thông báo của Customer hiện "Dữ liệu minh họa", thông báo mẫu `#PF-89021`, không gọi `GET /v1/notifications` (AC08) | 20/11 | TV3, PR #56 | Hết trên Cloud 23/11: đủ 4 thông báo thật của đơn, thông báo mới hiện sau khoảng 10,5 giây ([week-09](../tv6/week-09.md)) |
| Worker NACK lỗi khóa ngoại | Message có `driverId` không có trong `users` bị NACK và gửi lại liên tục, kẹt hàng đợi. Gặp trên Cloud 23:47 ngày 16/11 | 16/11 | TV2, PR #57 | Code đóng tuần 9: lỗi vĩnh viễn (`23503`, `23502`, `23514`, `23P01`) publish sang `gps-events-dlq` rồi mới ACK. Đã deploy; quyền publish DLQ của Worker chưa xác nhận trên Cloud, xem hạn chế |
| W707, GPS 503 ở publish | `POST /v1/locations` trả 503 tại bước publish: 6 mẫu, 0 accepted. Cloud SQL đang dừng, và quyền publish cấp topic chưa xác minh được | 17/11 | TV4 chẩn đoán, nhánh `fix/gps-publish-diagnostics` thêm log mã gRPC | Không tái hiện tối 17/11: 17/17 accepted, pending 0 (`backend-service-00037-4c5`). Nguyên nhân gốc không xác minh được vì phiên Editor không xem được IAM topic ([evening-report](../evidence/driver-cloud-week8/evening-report.md)) |
| W707, 9 trên 17 mẫu vào DLQ | Worker timeout SQL, 9 mẫu GPS vào DLQ | 18/11 | TV4 phát lại 9 payload trên Worker `worker-service-00026-xkd` | Đã đối chiếu SQL: đủ seq 1–17, current đúng mẫu hợp lệ mới nhất. Bản gốc trong DLQ chưa dọn ([features.md](../features.md), [tech-debt](../tech-debt.md)) |
| Cloud SQL dừng gây 503 | Khi Cloud SQL ở trạng thái Stopped, mọi API cần DB trả 503 (`/v1/shipments`, GPS) | 17/11, 20/11, 23/11 | Vận hành, TV5 hoặc người dùng bật lại | Không phải lỗi code. Bật lại thì hết; ca Driver cũ sau gán lại bị chặn tối 23/11 vì lý do này, chạy lại đạt 01/12 ([week-10](../tv6/week-10.md), [week-11](../tv6/week-11.md)) |
| Customer không tải được danh sách đơn | Trang "Đơn hàng của tôi" báo "Chưa tải được danh sách" ở lần mở đầu và sau khi bấm Thử lại | 29/11 | Chờ TV5 xác minh DB và quyền | Không tái hiện: lượt Cloud 01/12 tạo và đọc đơn bình thường. Nguyên nhân 29/11 chưa xác minh (thiếu quyền `cloudsql.instances.get`, [week-10](../tv6/week-10.md)) |
| CD đầu tiên lỗi quyền | Lượt CD #1 trên `main` (`53e3f54`, 30/11) thất bại khi đẩy image lên Artifact Registry vì tài khoản deploy thiếu quyền ghi | 30/11 | TV5 cấp `roles/artifactregistry.writer` | Lượt CD thành công ngày 30/11, [run 46357262694](https://github.com/namnkahn1607/INT3326E/actions/runs/46357262694), cho `main@3aa8abe` ([week-11](../tv6/week-11.md)) |
| Test ca 500 emoji lỗi trên DB không UTF-8 | Ca lý do giao thất bại dài 500 emoji lỗi vì PostgreSQL tạm khởi tạo không chỉ định UTF-8 | 29/11 | TV6, lỗi môi trường kiểm thử | Khởi tạo lại UTF-8, giữ nguyên code và test, chạy lại đạt ([week-10](../tv6/week-10.md)) |

## Hạn chế còn lại

Cột chủ trì lấy từ cột "Xem lại khi" của [tech-debt.md](../tech-debt.md) hoặc từ báo cáo; ô trống nghĩa là repo không ghi.

| Hạn chế | Ảnh hưởng | Hướng xử lý | Chủ trì |
| --- | --- | --- | --- |
| Chưa có số đo NFR ở cấu hình chuẩn (LT01, LT02, LT03, LT04, LT05, REC01, rollback, chi phí) | Chưa kết luận được NF01–NF06, NF11, NF12; không được dùng dry-run 1 Driver làm kết luận | Chạy các lượt theo [nfr-results.md](nfr-results.md); ghi "chưa đạt" kèm số liệu nếu không đạt, không đổi ngưỡng | TV4, TV3, TV2, TV5, TV6 theo từng lượt |
| Pool 500 Driver test cho LT01 chưa có; Firebase Auth Cloud chỉ có 8 tài khoản (28/11); đồng hồ máy phát nhanh 6–7 giây | Dry-run Cloud chỉ đi vào lịch sử, chưa có p95 ở 62,5 event/s | Chuẩn bị pool test, đồng bộ giờ k6 với NTP (đang lệch 2,11 giây) trước khi đo | TV4, TV5 |
| LT04 chưa đo trên Cloud | Không biết p95 và offered load khi 500 poller dùng API và SQL thật | Hai lượt 5 giây và 10 giây, mỗi lượt 10 phút; lưu config, revision, JSON thô | TV3, TV5, đối chiếu NFR bởi TV6 |
| Worker chưa xác nhận có quyền publish `gps-events-dlq` | Lỗi vĩnh viễn bị NACK đủ 5 lần rồi mới vào DLQ, tốn lượt thử | TV5 xác nhận và cấp quyền | TV5 |
| Key basemap CARTO chưa giới hạn domain; hai API Access Token `eyJh…` từng nằm trong bundle chưa xác nhận đã xóa | Người khác dùng ké key; token cũ có quyền SQL API | Giới hạn domain, xóa token | TV5 |
| Worker chạy nền ổn định chưa có deployment record và kiểm chi phí; cấu hình min 0 Request-based không bảo đảm Streaming Pull chạy nền; 9 bản gốc DLQ chưa dọn | Không suy rộng sang vận hành liên tục hoặc NF11 | Ghi billing, CPU, min/max, revision, chi phí thực; dọn DLQ theo quy trình nhóm | TV5, TV2 |
| Chưa chạy rollback về revision trước và khôi phục Cloud SQL | Chưa có bằng chứng phục hồi (NF12) | Biên bản có giờ, lệnh, kết quả smoke sau khôi phục | TV5, TV6 |
| Revision API và Worker của các lượt Cloud 20/11 và 01/12 chưa đọc trực tiếp | Bằng chứng Cloud chưa gắn với revision cụ thể | TV5 bổ sung từ run CD | TV5 |
| Panel ETA mới chỉ có bằng chứng phục vụ bundle ngày 30/11 và lượt QA 01/12 | Checkpoint ETA ghi trong [tech-debt](../tech-debt.md) vẫn còn dòng mở | Cập nhật tech-debt và [features.md](../features.md) theo kết quả 01/12 | TV5, TV6 |
| Đơn đã kết thúc trả `etaUnavailableReason: NOT_PICKED_UP` | Tên gọi không khớp trạng thái, nhưng đúng hợp đồng hiện tại (enum chưa có giá trị riêng), không phải lỗi | Thêm giá trị riêng cho trạng thái kết thúc, hoặc ghi rõ trong OpenAPI | TV1 |
| `GET /v1/shipments/{id}/tracking` kiểm 404 trước 403 | Người ngoài biết được đơn có tồn tại hay không | Bản giao việc không cấm; cân nhắc trả 403 thống nhất | TV1 |
| Test PostgreSQL thật bị bỏ qua khi thiếu biến môi trường, `npm run check` vẫn báo đạt | Lỗi SQL thật có thể không bị phát hiện (đọc số "skipped") | Thêm CI có service PostgreSQL | |
| Topic `int3326e_pubsub` và subscription `int3326e_subcription` thử nghiệm từ tuần 4 còn trên GCP | Nhầm topic khi cấu hình | Xóa khi dọn GCP | TV5 |
| Chưa chốt danh sách 8 use case bắt buộc | Không gán được use case vào từng AC khi báo cáo | Nhóm chốt, ghi vào [week-11](../tv6/week-11.md) (W11-TV6-01a) | TV6 cùng nhóm |
