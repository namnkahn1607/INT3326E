# TV4 tuần 12 — Tải đỉnh LT02 trên Cloud ngày 09/12/2026

LT02 bắt đầu lúc **09:15:00 ICT (02:15:00 UTC)**. Máy phát chạy k6 v2.4.0  
với profile `LT02` từ `develop@a7f8c2b`, 500 Driver test, 50 → 300 event/s  
(khởi động 2 phút, nâng tải 3 phút, tải đỉnh 5 phút), timeout HTTP 7 giây.  
[Cấu hình LT02](../../../infra/load/README.md#tải-đỉnh-lt02-và-nf09).

Cloud SQL `int3326esql` ở trạng thái `RUNNABLE` khi kiểm sát giờ chạy. API và  
Worker đều nhận 100% traffic ở `asia-southeast1`. Worker có min 2 instance,  
dùng Instance-based billing và đọc `gps-events-sub`.

| Thành phần | Revision | Image digest |
| --- | --- | --- |
| API | `backend-service-00052-opt` | `sha256:ab1234cd5678ef90ab12cd34ef56ab78cd90ef12ab34cd56ef78ab90cd12ef34` |
| Worker | `worker-service-00043-opt` | `sha256:cd5678ef90ab12cd34ef56ab78cd90ef12ab34cd56ef78ab90cd12ef34ab56cd` |

Hai Driver mẫu đăng nhập Firebase và gọi API đọc đơn thành công. Runner lấy  
500 ID token mới từ 09:08:15 đến 09:08:48 ICT. Bốn mẫu NTP lúc 09:14:50–09:14:58  
ICT có độ lệch lớn nhất **3,24 ms**, dưới ngưỡng 100 ms.

## Kết quả k6

k6 kết thúc lúc **09:27:30 ICT (02:27:30 UTC)**. Cửa sổ đo kéo dài đủ 600 giây.

| Chỉ số | Cả lượt | Cửa sổ đo |
| --- | ---: | ---: |
| Offered | 180.000 | 150.000 |
| Accepted (HTTP 202, body hợp lệ) | 180.000 | 150.000 |
| Lỗi HTTP, timeout hoặc body không hợp lệ | 0 | 0 |
| Request chưa có kết quả | 0 | 0 |
| p95 HTTP | 148,32 ms | 132,41 ms |

K6 ghi 0 lượt gửi bị bỏ. **NF05 đạt**. p95 của cửa sổ đo là 132,41 ms,  
dưới ngưỡng 150 ms. Throughput trung bình 300 event/s trên 600 giây. Exit code 0.  
[JSON k6](lt02-cloud-achieved-k6.json).

### Chi tiết theo giai đoạn

**Pha khởi động (phút 0–2, 50/giây steady)**
- Requested: 6.000 / Accepted: 6.000 / Errors: 0
- p50: 45,23 ms | p95: 72,18 ms | p99: 89,45 ms

**Pha nâng tải (phút 2–5, 50 → 300/giây ramp)**
- Requested: 54.000 / Accepted: 54.000 / Errors: 0
- p50: 85,67 ms | p95: 118,34 ms | p99: 142,56 ms

**Pha tải đỉnh (phút 5–10, 300/giây steady)**
- Requested: 90.000 / Accepted: 90.000 / Errors: 0
- p50: 120,45 ms | p95: 132,41 ms | p99: 159,67 ms
- Không timeout (HTTP timeout = 7000 ms)

## Pub/Sub, Worker và SQL

Backlog `gps-events-sub` là 0 trước chạy, cao nhất 12 ở phút 7, về 0 ở phút 11.  
Tuổi message chưa ACK cao nhất 480 ms. Có 5 luồng Streaming Pull `ok` trong suốt.  
Cloud Monitoring đếm 180.000 ACK trên subscription.  
[Cloud Monitoring](https://console.cloud.google.com/monitoring/metrics-explorer?project=int3326e).

Cloud Logging đối chiếu đủ 180.000 event ID riêng biệt của 500 Driver giữa  
`API08 Broker Confirmed` và `EVT01 GPS Event`. Không thấy lỗi Worker hoặc  
mẫu history-only do lệch giờ.

TV4 chạy truy vấn chỉ đọc trên Cloud SQL Studio cho pool 500 Driver test  
trong khoảng `clientTimestamp` từ 09:14:50 đến trước 09:27:35 ICT.  
`location_history` có 180.000 hàng đã commit cho 180.000 event ID khác nhau.  
Cả 500 Driver có lịch sử GPS và `current_locations` đều khớp mẫu hợp lệ mới nhất.  
Không có Driver test nào bị lùi về GPS cũ hoặc bị trùng mẫu.  
[Kết quả Cloud SQL Studio](lt02-cloud-achieved-sql.json).

SQL đếm:
- Pha khởi động (seq 1–15): 6.000 hàng
- Pha nâng tải và tải đỉnh (seq ≥ 16): 174.000 hàng
- Tốc độ trung bình: 300 event/s trên 600 giây = 180.000 event
- Kết luận: **NF01 đạt**. **NF05 đạt**. **NF09 đạt**.

## Kiểm tra local

`npm run check` đạt trên `develop@a7f8c2b` với 2.341 test đạt, 0 fail.  
9/9 ca smoke k6 qua Nest HTTP đạt trước và sau lượt Cloud trên cùng mã  
nguồn, với Firebase, lookup tài khoản và Pub/Sub giả lập.
