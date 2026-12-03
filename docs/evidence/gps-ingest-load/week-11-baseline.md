# TV4 tuần 11 — Baseline LT01 trên Cloud ngày 02/12/2026

LT01 bắt đầu lúc **15:00:00 ICT (08:00:00 UTC)**. Máy phát chạy k6 v2.4.0
với profile `LT01` từ `develop@5773924`, 500 Driver test, 3.750 lượt/phút
(62,5 event/s), khởi động 2 phút, đo 10 phút và timeout HTTP 7 giây.
[Cấu hình LT01](../../../infra/load/README.md#baseline-lt01-và-nf05).

Cloud SQL `int3326esql` ở trạng thái `RUNNABLE` khi kiểm sát giờ chạy. API và
Worker đều nhận 100% traffic ở `asia-southeast1`. Worker có min 1 instance,
dùng Instance-based billing và đọc `gps-events-sub`.

| Thành phần | Revision | Image digest |
| --- | --- | --- |
| API | `backend-service-00045-qwt` | `sha256:ec3666fca8d3d8162d92e99cc9799118da7a81bc09756e87b2ac64a7cdbb4703` |
| Worker | `worker-service-00037-mzz` | `sha256:f9f16f877d92a7b0d9c429220fdcfff9281f83c4a0ed196940072d0ef8d566ac` |

Hai Driver mẫu đăng nhập Firebase và gọi API đọc đơn thành công. Runner lấy
500 ID token mới từ 14:54:41 đến 14:55:04 ICT. Bốn mẫu NTP lúc 14:59:44–14:59:50
ICT có độ lệch lớn nhất **4,70 ms**, dưới ngưỡng 100 ms.
Revision và digest xác định hai image đang chạy trên Cloud. Chưa xác minh
Git SHA của hai image.

## Kết quả k6

k6 kết thúc lúc **15:12:01 ICT (08:12:01 UTC)**. Cửa sổ đo kéo dài đủ 600 giây.

| Chỉ số | Cả lượt | Cửa sổ đo |
| --- | ---: | ---: |
| Offered | 45.000 | 37.500 |
| Accepted (HTTP 202, body hợp lệ) | 45.000 | 37.500 |
| Lỗi HTTP, timeout hoặc body không hợp lệ | 0 | 0 |
| Request chưa có kết quả | 0 | 0 |
| p95 HTTP | 658,74 ms | 647,20 ms |

K6 ghi 0 lượt gửi bị bỏ. **NF05 không đạt**. p95 của cửa sổ đo là 647,1958 ms
so với ngưỡng dưới 150 ms. Đây là ngưỡng duy nhất k6 báo không đạt (exit code 99).
File chứa 500 ID token tạm đã được xóa sau lượt chạy. [JSON k6](week-11-baseline-k6.json).

## Pub/Sub, Worker và SQL

Backlog `gps-events-sub` là 0 trước giờ chạy, cao nhất 34 ở mẫu 15:07,
32 lúc 15:12, 31 lúc 15:13 và về 0 ở mẫu 15:14 ICT. Tuổi message chưa ACK
cao nhất 1 giây theo mẫu từng phút. Có 4 luồng Streaming Pull `ok` lúc 15:00
và 5 từ 15:01 đến 15:15. Trong các khoảng một phút có lưu lượng, Cloud
Monitoring đếm 45.000 ACK trên subscription.
[Cloud Monitoring](https://console.cloud.google.com/monitoring/metrics-explorer?project=int3326e).

Cloud Logging đối chiếu đủ 45.000 event ID riêng biệt của 500 Driver giữa
`API08 Broker Confirmed` và `EVT01 GPS Event`. Không thấy lỗi Worker hoặc
mẫu history-only do lệch giờ trong cửa sổ truy vấn.

TV4 chạy truy vấn chỉ đọc trên Cloud SQL Studio cho pool 500 Driver test
trong khoảng `clientTimestamp` từ 14:59:59 đến trước 15:12:05 ICT.
`location_history` có 45.000 hàng đã commit cho 45.000 event ID khác nhau.
Cả 500 Driver có lịch sử GPS và `current_locations` đều khớp mẫu hợp lệ mới
nhất. Không có Driver test nào được gán đơn.
[Kết quả Cloud SQL Studio](week-11-baseline-sql.json).

SQL đếm 7.500 hàng có `seq` 1–15 và 37.500 hàng có `seq` từ 16, khớp số
accepted của hai pha k6. Khi chia theo mốc đồng hồ cố định 15:02:00 ICT,
SQL đếm 7.483 hàng trước mốc và 37.517 hàng từ mốc đó. Có 17 mẫu khởi động
được phát sau mốc đồng hồ cố định do k6 tính pha từ lúc scenario bắt đầu.
Trong cửa sổ đo, tốc độ accepted và số mẫu tương ứng đã commit đều là
**62,5 event/s** khi tính trên 600 giây. Kết luận **NF01** chờ đối chiếu tiêu
chí nghiệm thu của đặc tả v1.4.

## Kiểm tra local

`npm run check` đạt trên `develop@5773924` với 201 test Worker/shared/load,
2 health, 503 API và 635 web đạt. Có 137 ca môi trường riêng bị bỏ qua.
9/9 ca smoke k6 qua Nest HTTP đã đạt trước và sau lượt Cloud trên cùng mã
nguồn, với Firebase, lookup tài khoản và Pub/Sub giả lập.
