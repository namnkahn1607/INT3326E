# Kết quả NFR

Mục lục: [Kế hoạch kiểm thử](test-plan.md) · [Kế hoạch hoàn thành dự án](../coordination/hoan-thanh-du-an.md)

Bảng này để TV6 điền số đo trong ngày 2–3 (02–03/12/2026) của kế hoạch hoàn thành dự án, đầu ra số 3: mỗi NF ghi ngưỡng, kết quả, cấu hình, bằng chứng, rồi kết luận đạt hoặc chưa đạt, không sửa ngưỡng. Ngưỡng lấy nguyên từ các file trong repo, ghi nguồn ở cột Ngưỡng. Chỗ nào repo không ghi ngưỡng thì để "chưa tìm thấy trong repo, đối chiếu đặc tả v1.4", không tự điền. Số dry-run nhỏ chỉ ghi để tham khảo, không dùng làm kết luận.

## Bảng kết quả

Cột Kết luận chỉ đổi từ "Chưa đo" khi có số Cloud chuẩn (đúng profile, đủ thời lượng, có revision).

| Mã | Yêu cầu | Ngưỡng | Lượt đo | Cấu hình cần ghi | Kết quả đã có | Kết luận | Bằng chứng |
| --- | --- | --- | --- | --- | --- | --- | --- |
| NF01 | GPS ingest chịu tải nền | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Repo chỉ ghi mức tải: khoảng 60 event/s ([week-task-breakdown.md](../tv6/week-task-breakdown.md) dòng W12-TV4-01) | LT01 (62,5 event/s, 500 Driver, khởi động 2 phút, đo 10 phút) | SHA, revision API và Worker, min instance, billing Worker, số Driver, offered, accepted, committed, backlog | Cloud 02/12/2026, 37.500 offered và accepted trong cửa sổ đo, 37.500 mẫu tương ứng đã commit, 62,5 event/s. Có 45.000 ACK và commit cả lượt, backlog về 0 lúc 15:14 | Đã đo Cloud, chờ đối chiếu tiêu chí v1.4 | [Baseline Cloud](../evidence/gps-ingest-load/week-11-baseline.md) |
| NF02 | GPS ingest chịu tải đỉnh | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Repo ghi mức tải 300 event/s trong 10 phút (LT02) và 300 event/s trong 1 phút rồi xả (LT03) theo [kế hoạch](../coordination/hoan-thanh-du-an.md) | LT02, LT03 | Như NF01, thêm số instance API và Worker khi đỉnh, thời gian xả backlog | Cloud 03/12. LT02 gửi 166.637, accepted 144.757, 13.364 lượt bị bỏ. LT03 gửi 42.797, accepted 42.329, 1.452 lượt bị bỏ | Chưa đạt tải mục tiêu, còn đối chiếu ngưỡng đặc tả và SQL | [Báo cáo Cloud](../evidence/gps-ingest-load/week-11-peak.md) |
| NF03 | Create và Assign shipment khi chạy cùng tải khác | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Repo chỉ ghi mức tải: Create 5/s, Assign 5/s ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):53) | LT05 (GPS baseline, tracking, Create, Assign) | p95 từng operation, lỗi, tỉ lệ thành công, pool SQL, cấu hình API. Ghi riêng p95 xác thực Firebase (hai lượt tra mỗi request, [week-12.md](../tv6/week-12.md):28) | Chưa có. LT05 chưa chạy | Chưa đo | |
| NF04 | Đọc tracking cho Customer và Admin | p95 dưới 300 ms ([tracking-read-load.md](../features/tracking-read-load.md):56) | LT04: 500 poller, chu kỳ 5 giây và 10 giây, mỗi lượt đo 10 phút ([tracking-read-load.md](../features/tracking-read-load.md):35); khi tranh tài nguyên thì LT05 | Revision, cold hay warm, máy phát tải, số fixture, Cloud Run và SQL, pool, `fullLt04Window`, `dropped`, `timeouts` | Chỉ có smoke local ngày 18/11/2026 (Nest + PGlite, Firebase mock, 10 poller, 2–4 mẫu mỗi kịch bản, p95 11–13 ms trong `smoke.json`). Đây không phải LT04 Cloud | Chưa đo | [report.md](../evidence/tracking-read-week9/report.md), [smoke.json](../evidence/tracking-read-week9/smoke.json) (chỉ local) |
| NF05 | Độ trễ nhận GPS (POST /v1/locations) | p95 HTTP dưới 150 ms, đo `http_req_duration{phase:measure}` ([infra/load/README.md](../../infra/load/README.md):114) | LT01 | Như NF01, thêm file token 500 Driver còn hạn, lệch giờ máy k6 với NTP, thời điểm bật Cloud SQL | Cloud 02/12/2026, p95 647,20 ms trong 10 phút đo, API `backend-service-00045-qwt`, Worker `worker-service-00037-mzz`, độ lệch NTP tối đa 4,70 ms | Không đạt | [Baseline Cloud](../evidence/gps-ingest-load/week-11-baseline.md) |
| NF06 | Phục hồi sau khi Worker dừng | Thời gian xả dưới 60 giây, không thiếu mẫu đã accepted ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):42) | REC01: dừng Worker 60 giây, đếm backlog, đo thời gian xả | Revision Worker, min instance, billing, giờ dừng và giờ chạy lại, backlog lúc dừng, số accepted so với số committed trong SQL | Chưa có số REC01. Tuần 8 có REC02–REC05 chạy với repository trong bộ nhớ, chưa chạy Cloud. Ngày 18/11 có lượt khôi phục 17 mẫu trên Worker `00026-xkd`, không phải REC01 | Chưa đo | [worker-recovery-handoff.md](../features/worker-recovery-handoff.md):97, [deploy.md](../features/deploy.md):117 |
| NF11 | Chi phí vận hành | Dưới 50 USD mỗi tháng ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):56) | Báo cáo chi phí (TV5 và TV6) | Danh sách tài nguyên, giờ chạy, đơn giá, tổng tháng, nguồn giá | Chưa có báo cáo chi phí ([tech-debt.md](../tech-debt.md):13 ghi chưa đủ deployment record và kiểm chi phí) | Chưa đo | |
| NF12 | Rollback và khôi phục | Chưa tìm thấy trong repo, đối chiếu đặc tả v1.4. Kế hoạch chỉ ghi việc cần làm: rollback API về revision trước rồi về lại, sao lưu và khôi phục Cloud SQL, chạy lại luồng nghiệp vụ ([hoan-thanh-du-an.md](../coordination/hoan-thanh-du-an.md):55) | Biên bản rollback và restore (W11-TV6-02a, 02b) | SHA, revision trước và sau, giờ, lệnh, kết quả smoke sau khôi phục | Có ghi nhận chuyển traffic API 00043 → 00042 → 00045 ngày 01/12; chưa có smoke nghiệp vụ sau rollback và chưa có restore SQL | Chưa đủ bằng chứng nghiệm thu | [Biên bản rollback](../evidence/api-rollback-2026-12-01.md) |

## Còn thiếu

Các lượt GPS Cloud ngày 02–03/12 đã được cập nhật. Phân công theo [kế hoạch hoàn thành dự án](../coordination/hoan-thanh-du-an.md).

| Lượt | Phục vụ | Chủ trì | Ngày dự kiến | Trạng thái |
| --- | --- | --- | --- | --- |
| LT01 | NF01, NF05 | TV4 Quang cùng TV5 | 02/12 | Đã chạy trên Cloud, NF05 chưa đạt |
| LT04 | NF04 | TV3 Tuấn cùng TV5 | 02/12 | Chưa chạy; mới có smoke local |
| REC01 | NF06 | TV2 Na cùng TV5 | 02/12 | Chưa chạy; kịch bản đang viết ngày 01/12 |
| LT02, LT03 | NF02 | TV4 Quang cùng TV5 | 03/12 | Đã chạy trên Cloud, ghi số liệu trong báo cáo. Còn đối chiếu SQL |
| LT05 | NF03, NF04 khi tranh tài nguyên | TV1 Khánh cùng TV4 (nếu còn thời gian) | 03/12 | Chưa chạy; script đang viết |
| LT06 | NF08 (không nằm trong bảng NF01–NF06, NF11, NF12) | TV2 Na (nếu còn thời gian) | 03/12 | Chưa chạy; manifest đang viết |
| Rollback, restore Cloud SQL | NF12 | TV5 và TV6 | 03/12 | Đã có đổi traffic API; còn smoke sau rollback và restore Cloud SQL |
| Báo cáo chi phí | NF11 | TV5 và TV6 | 03/12 | Chưa có |

Nếu NF05 vẫn trên 150 ms sau LT01, TV5 và TV1 thử từng thay đổi một rồi đo lại; ngưỡng giữ nguyên, ghi "chưa đạt" kèm số liệu.

Ngưỡng NF01, NF02, NF03 và NF12 chưa có trong repo; TV6 đối chiếu đặc tả v1.4 (Phần IV) và bổ sung vào cột Ngưỡng trước khi kết luận.
