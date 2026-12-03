# Kết quả NFR

Mục lục: [Kế hoạch kiểm thử](test-plan.md) · [Kế hoạch hoàn thành dự án](../coordination/hoan-thanh-du-an.md)

Bảng này để TV6 điền số đo trong ngày 2–3 (02–03/12/2026) của kế hoạch hoàn thành dự án, đầu ra số 3: mỗi NF ghi ngưỡng, kết quả, cấu hình, bằng chứng, rồi kết luận đạt hoặc chưa đạt, không sửa ngưỡng. Ngưỡng lấy nguyên từ các file trong repo, ghi nguồn ở cột Ngưỡng. Chỗ nào repo không ghi ngưỡng thì để "chưa tìm thấy trong repo, đối chiếu đặc tả v1.4", không tự điền. Số dry-run nhỏ chỉ ghi để tham khảo, không dùng làm kết luận.

## Bảng kết quả

Cột Kết luận chỉ đổi từ "Chưa đo" khi có số Cloud chuẩn (đúng profile, đủ thời lượng, có revision).

| Mã | Yêu cầu | Ngưỡng | Lượt đo | Cấu hình cần ghi | Kết quả đã có | Kết luận | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NF01 | GPS ingest chịu tải nền | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Repo chỉ ghi mức tải: khoảng 60 event/s ([week-task-breakdown.md](../tv6/week-task-breakdown.md) dòng W12-TV4-01) | LT01 (62,5 event/s, 500 Driver, khởi động 2 phút, đo 10 phút) | SHA, revision API và Worker, min instance, billing Worker, số Driver, offered, accepted, committed, backlog | Chưa có. Dry-run 28/11/2026 trên Cloud chỉ 12 request, 1 Driver, 0,125 event/s | Chưa đo | |
| NF02 | GPS ingest chịu tải đỉnh | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Repo chỉ ghi mức tải: 300 event/s trong 10 phút (LT02), tăng 300 trong 1 phút rồi xả (LT03) ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):52) | LT02, LT03 | Như NF01, thêm số instance API và Worker khi đỉnh, thời gian xả backlog | Chưa có | Chưa đo | |
| NF03 | Create và Assign shipment khi chạy cùng tải khác | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Repo chỉ ghi mức tải: Create 5/s, Assign 5/s ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):53) | LT05 (GPS baseline, tracking, Create, Assign) | p95 từng operation, lỗi, tỉ lệ thành công, pool SQL, cấu hình API. Ghi riêng p95 xác thực Firebase (hai lượt tra mỗi request, [week-12.md](../tv6/week-12.md):28) | Chưa có. LT05 chưa chạy | Chưa đo | |
| NF04 | Đọc tracking cho Customer và Admin | p95 dưới 300 ms ([tracking-read-load.md](../features/tracking-read-load.md):56) | LT04: 500 poller, chu kỳ 5 giây và 10 giây, mỗi lượt đo 10 phút ([tracking-read-load.md](../features/tracking-read-load.md):35); khi tranh tài nguyên thì LT05 | Revision, cold hay warm, máy phát tải, số fixture, Cloud Run và SQL, pool, `fullLt04Window`, `dropped`, `timeouts` | Chỉ có smoke local ngày 18/11/2026 (Nest + PGlite, Firebase mock, 10 poller, 2–4 mẫu mỗi kịch bản, p95 11–13 ms trong `smoke.json`). Đây không phải LT04 Cloud | Chưa đo | [report.md](../evidence/tracking-read-week9/report.md), [smoke.json](../evidence/tracking-read-week9/smoke.json) (chỉ local) |
| NF05 | Độ trễ nhận GPS (POST /v1/locations) | p95 HTTP dưới 150 ms, đo `http_req_duration{phase:measure}` ([infra/load/README.md](../../infra/load/README.md):114) | LT01 | Như NF01, thêm file token 500 Driver còn hạn, lệch giờ máy k6 với NTP, thời điểm bật Cloud SQL | Dry-run Cloud 28/11/2026 (revision API `backend-service-00041-g24`, Worker `worker-service-00033-jlq`): 12 offered, 12 accepted, 0 lỗi, p95 805,96 ms, backlog 0. Dry-run 21/11/2026: 12 offered, 12 accepted, p95 1.209,90 ms. Cả hai chỉ 1 Driver, báo cáo ghi rõ chưa phải baseline và chưa kết luận NF05 | Chưa đo | [week-10-cloud.md](../evidence/gps-ingest-load/week-10-cloud.md), [week-09-cloud.md](../evidence/gps-ingest-load/week-09-cloud.md) (dry-run) |
| NF06 | Phục hồi sau khi Worker dừng | Thời gian xả dưới 60 giây, không thiếu mẫu đã accepted ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):42) | REC01: dừng Worker 60 giây, đếm backlog, đo thời gian xả | Revision Worker, min instance, billing, giờ dừng và giờ chạy lại, backlog lúc dừng, số accepted so với số committed trong SQL | Chưa có số REC01. Tuần 8 có REC02–REC05 chạy với repository trong bộ nhớ, chưa chạy Cloud. Ngày 18/11 có lượt khôi phục 17 mẫu trên Worker `00026-xkd`, không phải REC01 | Chưa đo | [worker-recovery-handoff.md](../features/worker-recovery-handoff.md):97, [deploy.md](../features/deploy.md):117 |
| NF11 | Chi phí vận hành | Dưới 50 USD mỗi tháng ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):56) | Báo cáo chi phí (TV5 và TV6) | Danh sách tài nguyên, giờ chạy, đơn giá, tổng tháng, nguồn giá | Chưa có báo cáo chi phí ([tech-debt.md](../tech-debt.md):13 ghi chưa đủ deployment record và kiểm chi phí) | Chưa đo | |
| NF12 | Rollback và khôi phục | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Kế hoạch chỉ ghi việc cần làm: rollback API về revision trước rồi về lại, sao lưu và khôi phục Cloud SQL, chạy lại luồng nghiệp vụ ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):55) | Biên bản rollback và restore (W11-TV6-02a, 02b) | SHA, revision trước và sau, giờ, lệnh, kết quả smoke sau khôi phục | Chưa có | Chưa đo | |

## Còn thiếu

Tính đến ngày lập bảng (01/12/2026) chưa có lượt nào ở cấu hình chuẩn. Người chủ trì theo [hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):

| Lượt | Phục vụ | Chủ trì | Ngày dự kiến | Trạng thái |
| --- | --- | --- | --- | --- |
| LT01 | NF01, NF05 | TV4 Quang cùng TV5 (cần đồng bộ giờ k6 với NTP và pool 500 Driver trước) | 02/12 | Chưa chạy; mới có dry-run 1 Driver |
| LT04 | NF04 | TV3 Tuấn cùng TV5 | 02/12 | Chưa chạy; mới có smoke local |
| REC01 | NF06 | TV2 Na cùng TV5 | 02/12 | Chưa chạy; kịch bản đang viết ngày 01/12 |
| LT02, LT03 | NF02 | TV4 Quang cùng TV5, sau khi LT01 có kết luận | 03/12 | Chưa chạy |
| LT05 | NF03, NF04 khi tranh tài nguyên | TV1 Khánh cùng TV4 (nếu còn thời gian) | 03/12 | Chưa chạy; script đang viết |
| LT06 | NF08 (không nằm trong bảng NF01–NF06, NF11, NF12) | TV2 Na (nếu còn thời gian) | 03/12 | Chưa chạy; manifest đang viết |
| Rollback, restore Cloud SQL | NF12 | TV5 và TV6 | 03/12 | Chưa chạy |
| Báo cáo chi phí | NF11 | TV5 và TV6 | 03/12 | Chưa có |

Nếu NF05 vẫn trên 150 ms sau LT01, TV5 và TV1 thử từng thay đổi một rồi đo lại; ngưỡng giữ nguyên, ghi "chưa đạt" kèm số liệu.

Ngưỡng NF01, NF02, NF03 và NF12 chưa có trong repo; TV6 đối chiếu đặc tả v1.4 (Phần IV) và bổ sung vào cột Ngưỡng trước khi kết luận.
