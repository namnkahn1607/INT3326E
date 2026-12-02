# Nợ kỹ thuật

Việc đã biết nhưng cố ý để sau. Thêm dòng khi hoãn một việc; xóa dòng khi đã xử lý (ghi PR vào file tuần).

| Ngày | Khu vực | Nợ | Lý do để sau | Rủi ro | Xem lại khi |
| --- | --- | --- | --- | --- | --- |
| 02/12/2026 | Driver/chỉ đường | Chưa kiểm Google Maps Embed trên Hosting và thiết bị thật | Môi trường local chưa có key Maps Embed API | Chưa xác nhận hạn chế theo domain và tuyến Google trả về tại điểm giao thật | Sau khi cấu hình key và triển khai. [Cấu hình và cách kiểm](features/deploy.md#frontend-firebase-hosting) |
| 01/12/2026 | GPS/LT01 | Lượt baseline Cloud còn mở | Đã chạy thử 5 phút với 500 Driver test, NTP lệch tối đa 21,23 ms | p95 714,02 ms trong 3 phút đo, vượt ngưỡng 150 ms. Chưa đủ 10 phút đo để kết luận NF05 | TV4/TV5 chạy baseline chuẩn và ghi số liệu theo [điều phối tuần 11](coordination/week-11.md) |
| 29/11/2026 | ETA/triển khai | Chưa nghiệm thu panel ETA mới trên Hosting/Cloud | API/UI đã tích hợp và QA local đạt. Hosting có bundle ETA mới ngày 30/11, còn kiểm với tài khoản và xác minh revision API | Chưa có bằng chứng cho checkpoint ETA Cloud | Tuần 11: TV5 triển khai và ghi nguồn, TV6 kiểm GPS mới/cũ/thiếu, trạng thái kết thúc và quyền chéo. [Kết quả QA](tv6/week-10.md) |
| 23/11/2026 | Phân quyền | Chưa chạy trên Cloud ca Customer khác và tài xế khác sau gán lại mở đơn (AC10, 403) | Tài khoản thứ hai đăng nhập được mới có ngày 23/11 | Chưa có bằng chứng Cloud cho ranh giới quyền giữa hai Customer, hai Driver | Tuần 11 (TV6), cùng QA phân quyền chéo |
| 23/11/2026 | Triển khai frontend | Key basemap CARTO chưa giới hạn domain; hai API Access Token `eyJh…` từng nằm trong bundle chưa xác nhận đã xóa | Key mới đã chạy trên Hosting 23/11 | Người khác dùng ké key; token cũ có quyền SQL API | Tuần 11 (TV5) |
| 23/11/2026 | Worker/Cloud | Chưa xác nhận Worker có quyền publish lên `gps-events-dlq` | Code PR #57 đã deploy | Lỗi vĩnh viễn bị NACK tới hết 5 lần rồi mới vào DLQ, tốn lượt thử | Tuần 11 (TV5) |
| 18/11/2026 | Tracking/NF04 | Chưa đo LT04 đầy đủ trên Cloud | Công cụ, hook stress, HTTP smoke và browser local đã có; chờ cửa sổ đo với TV4/TV5 | Không biết p95/đủ offered load khi 500 poller dùng API/SQL thật | Hai lượt 5s/10s, mỗi lượt 10 phút; lưu config/revision, raw JSON và stale/null trong tải; TV6 đối chiếu NFR |
| 18/11/2026 | Worker/Cloud | Chưa đủ deployment record và kiểm chi phí cho cấu hình chạy nền ổn định | Người dùng báo đã cấu hình lại và GPS mới đã tới Customer/Admin; chưa đọc lại revision/config đầy đủ | Không suy rộng ca kiểm sang vận hành liên tục hoặc NF11; 9 bản gốc DLQ trước đó chưa xác minh dọn | TV5/TV2 ghi billing/CPU/min/max, revision/source và chi phí thực; dọn bản DLQ đã xác minh theo quy trình nhóm |
| 30/11/2026 | Triển khai | Chưa chạy CD và rollback trên Cloud | PR #69 đã nhập; workflow có image tag SHA, triển khai theo digest | Chưa có bằng chứng phục hồi về revision trước | Tuần 11 (TV5), cùng TV6 ghi biên bản kiểm sau phục hồi |
| 14/11/2026 | Cloud | Topic `int3326e_pubsub` và subscription `int3326e_subcription` thử nghiệm từ tuần 4 còn trên GCP | Cần quyền GCP, chờ nhóm xác nhận không dùng | Nhầm topic khi cấu hình | Khi TV5 dọn GCP |
| 14/11/2026 | Test | Test PostgreSQL thật bị bỏ qua khi thiếu biến môi trường, `npm run check` vẫn báo đạt | Không có DB trong máy mọi người | Lỗi SQL thật không bị phát hiện | Khi có CI với service PostgreSQL |
