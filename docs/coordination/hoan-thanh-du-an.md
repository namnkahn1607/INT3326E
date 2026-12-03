# Kế hoạch hoàn thành dự án (01/12–05/12/2026)

Mục lục: [Điều phối theo tuần](README.md) · [Tuần 11](week-11.md)

Nhóm dồn phần còn lại của tuần 11, 12 và 13 vào 5 ngày. Nguồn phạm vi: đặc tả v1.4 (NF01–NF12, LT01–LT06, REC01–REC07, phần "Hoàn thiện tài liệu và bàn giao") và roadmap trong sheet.

## Phải có khi kết thúc ngày 05/12

| # | Đầu ra | Tiêu chí | Chủ trì |
| --- | --- | --- | --- |
| 1 | Release candidate | Một SHA trên `main`, deploy bằng CD, ghi revision API, Worker, Hosting | TV5 |
| 2 | Nghiệm thu AC01–AC10 trên Cloud | Mỗi ca có mã đơn, tài khoản, mã HTTP, ảnh; chạy trên release candidate | TV6 |
| 3 | Kết quả NFR | NF01–NF06, NF11, NF12 ghi target, kết quả, cấu hình, bằng chứng; đạt hoặc chưa đạt, không sửa ngưỡng | TV6 tổng hợp |
| 4 | Load test | LT01, LT02, LT03, LT04 bắt buộc; LT05, LT06 nếu còn thời gian, ghi rõ nếu chưa chạy | TV4 |
| 5 | Phục hồi | REC01 trên Cloud (dừng Worker 60 giây, NF06); REC02–REC07 có test hoặc bằng chứng | TV2 |
| 6 | Vận hành | CD chạy được, rollback đã thử, sao lưu và khôi phục Cloud SQL đã thử, chi phí NF11 | TV5 |
| 7 | Tài liệu bàn giao | Hướng dẫn triển khai, sử dụng, API, Worker; ADR mỗi module; danh mục hạn chế | Từng người |
| 8 | Hồ sơ bảo vệ | Ma trận yêu cầu → thiết kế → test → bằng chứng; trả lời câu 6 (5×/10× tải) và câu 11 (chi phí); slide và kịch bản demo | TV6, cả nhóm |
| 9 | Tài khoản demo | Mỗi vai trò có tài khoản và dữ liệu đơn để giảng viên tự kiểm hết luồng | TV1 (nhóm trưởng) |

## Kế hoạch theo ngày

### Ngày 1 · 01/12 · Cloud sẵn sàng

| Thành viên | Việc | Xong khi |
| --- | --- | --- |
| TV5 Minh Anh | Cấp `roles/artifactregistry.writer` (và quyền Cloud Run, Hosting nếu thiếu) cho tài khoản deploy; chạy lại CD từ `main` | CD xanh, ghi SHA và revision vào `docs/features/deploy.md` |
| TV5 Minh Anh | Cấp quyền publish `gps-events-dlq` cho Worker; giới hạn domain key CARTO, xóa hai token `eyJh…`; xóa topic thử nghiệm tuần 4 | Có ảnh hoặc lệnh xác nhận |
| TV5 Minh Anh | Mở khung giờ test: bật Cloud SQL, Worker min 1 instance từ ngày 1 tới hết ngày 3 | Báo giờ bật, giờ tắt vào nhóm |
| TV6 Đạt | Sau CD: nghiệm thu AC09 (ETA mới, cũ, thiếu, kết thúc), AC10 (Customer khác, tài xế cũ sau gán lại), AC07 giao trễ | Ghi vào `docs/tv6/week-11.md` |
| TV4 Quang | Đồng bộ giờ máy chạy k6 với NTP (đang lệch 2,11 giây); chạy thử LT01 5 phút | Lệch giờ dưới 100 ms; số offered, accepted, p95 |
| TV2 Na | Viết kịch bản REC01 (dừng Worker 60 giây, đếm backlog, đo thời gian xả) và manifest LT06 | Kịch bản trong `docs/features/`, chạy được ở local |
| TV3 Tuấn | Kiểm ETA trên Hosting theo 4 trạng thái; chuẩn bị dữ liệu LT04 (500 đơn tracking) | Ảnh 390 và 1440 px trên Cloud |
| TV1 Khánh | Viết script LT05 (Create 5/s, Assign 5/s) dùng lại `infra/load`; rà OpenAPI khớp code | Script chạy được local |

### Ngày 2 · 02/12 · Đo tải chuẩn và phục hồi

| Thành viên | Việc | Xong khi |
| --- | --- | --- |
| TV4 Quang + TV5 | LT01: 62,5 event/s, 500 Driver, khởi động 2 phút, đo 10 phút | offered, accepted, committed, p95, backlog; kết luận NF01, NF05 |
| TV3 Tuấn + TV5 | LT04: 500 người xem tracking, hỏi 5 giây và 10 giây, mỗi lượt 10 phút | p95 đọc; kết luận NF04 |
| TV2 Na + TV5 | REC01 trên Cloud | Thời gian xả dưới 60 giây; không thiếu mẫu đã accepted; kết luận NF06 |
| TV6 Đạt | Đối chiếu từng lượt với ngưỡng, ghi bảng target/kết quả/bằng chứng | Bảng NFR trong `docs/tv6/week-11.md` |
| TV1 Khánh | Sửa lỗi nghiệp vụ từ nghiệm thu ngày 1 | PR có test |

**Nếu NF05 vẫn trên 150 ms:** TV5 cùng TV1 thử từng thay đổi một (min instance cho API, concurrency, CPU luôn bật, cấu hình publish Pub/Sub), đo lại LT01 sau mỗi thay đổi. Không đổi ngưỡng; ghi rõ nếu không đạt.

### Ngày 3 · 03/12 · Tải đỉnh, vận hành, chi phí

| Thành viên | Việc | Xong khi |
| --- | --- | --- |
| TV4 Quang + TV5 | LT02 (300 event/s, 10 phút), LT03 (baseline → 300 trong 1 phút → baseline, theo dõi xả) | Kết luận NF02; backlog có số đo |
| TV1 Khánh + TV4 | LT05: GPS baseline + tracking + Create 5/s + Assign 5/s | Kết luận NF03, NF04 khi tranh tài nguyên |
| TV2 Na | LT06: gửi mẫu mới, cũ, lặp theo manifest; so lịch sử và vị trí hiện tại | Kết luận NF08 |
| TV5 + TV6 | Thử rollback API về revision trước rồi về lại; sao lưu, khôi phục Cloud SQL; chạy lại luồng nghiệp vụ sau khôi phục | Biên bản có giờ, lệnh, kết quả; kết luận NF12 |
| TV5 + TV6 | Báo cáo chi phí: tài nguyên, giờ chạy, giá, tổng tháng | Kết luận NF11 (dưới 50 USD/tháng) |
| TV3 Tuấn | Sửa lỗi giao diện phát sinh khi chạy tải | PR có test |

### Ngày 4 · 04/12 · Đóng băng code, bàn giao

| Thành viên | Việc | Xong khi |
| --- | --- | --- |
| Cả nhóm | **12:00 đóng băng code.** Sau đó chỉ sửa lỗi chặn, có review | — |
| TV5 Minh Anh | Merge `develop` → `main`, CD deploy release candidate | SHA và revision cuối |
| TV6 Đạt | Hồi quy AC01–AC10 trên release candidate | Bảng AC đủ cột Cloud |
| TV1 Khánh | Chốt OpenAPI, hướng dẫn migration và seed, ADR module đơn hàng; rà tài khoản demo từng vai trò | Giảng viên tự kiểm được hết luồng |
| TV2 Na | Chốt tài liệu Worker, sự kiện, ETA, xử lý lỗi; ADR module GPS | Contract EVT01, DATA04/05, ETA01 khớp code |
| TV3 Tuấn | Hướng dẫn sử dụng Customer, Admin; kịch bản demo theo hành trình đơn | Ảnh khớp bản bàn giao |
| TV4 Quang | Hướng dẫn Driver, bộ phát GPS, script tải; dữ liệu demo; ghi hạn chế GPS trình duyệt | Script chạy lại được theo README |
| TV5 Minh Anh | Hướng dẫn triển khai, IAM, chi phí, rollback; ADR hạ tầng | Không lộ secret |
| TV6 Đạt | Ma trận BR → FR → NFR → thiết kế → test → bằng chứng; danh mục lỗi và hạn chế | `docs/qa/` |

### Ngày 5 · 05/12 · Bảo vệ và chốt

| Thành viên | Việc | Xong khi |
| --- | --- | --- |
| TV6 Đạt | Báo cáo cuối, slide bảo vệ; câu 6 dùng số LT02/LT03, câu 11 dùng báo cáo chi phí | Bản nháp gửi nhóm trước 12:00 |
| Cả nhóm | Tập demo 1 lượt: hành trình đơn đầy đủ, theo dõi và ETA, giao thất bại, thông báo, phân quyền, demo phục hồi REC01 | Mỗi người nói phần của mình dưới 3 phút |
| TV1 Khánh | Duyệt PR chốt cuối vào `main` | `main` = release candidate |
| TV5 Minh Anh | Dọn tài nguyên thử nghiệm, kiểm ngân sách, để môi trường demo chạy | Ghi trạng thái cuối |

## Thứ tự phụ thuộc

1. CD chạy được (TV5, ngày 1 sáng) chặn mọi việc nghiệm thu Cloud.
2. Đồng bộ giờ k6 (TV4) chặn LT01; LT01 đạt hoặc có kết luận trước khi chạy LT02, LT03.
3. Số LT02, LT03 và báo cáo chi phí chặn phần trả lời câu 6, câu 11 khi bảo vệ.
4. Đóng băng code ngày 4 lúc 12:00 chặn release candidate và hồi quy cuối.

## Quy ước 5 ngày

- Mọi thay đổi qua PR, có một người review; PR lớn hơn 300 dòng tách nhỏ.
- Lượt tải và lượt phục hồi báo vào nhóm trước 30 phút; DB bật trong khung giờ đã báo.
- Kết quả không đạt vẫn ghi đủ số liệu, nguyên nhân dự kiến và hướng xử lý; không sửa ngưỡng trong đặc tả.
- Mỗi tối 21:00 mỗi người ghi một dòng vào mục "Thực tế từng người" của [tuần 11](week-11.md).
