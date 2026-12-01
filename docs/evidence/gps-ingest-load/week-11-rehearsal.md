# TV4 tuần 11 — Chạy thử LT01 trên Cloud

Ngày 01/12/2026, nhóm đã được báo khung 15:00 ICT. Cloud SQL `int3326esql`
ở trạng thái `RUNNABLE`. API `backend-service-00045-qwt` và Worker
`worker-service-00037-mzz` nhận 100% traffic tại `asia-southeast1`. Worker
có tối thiểu 1 instance, dùng Instance-based billing và đọc `gps-events-sub`.
[API Cloud Run](https://console.cloud.google.com/run/detail/asia-southeast1/backend-service/revisions?project=int3326e) ·
[Worker Cloud Run](https://console.cloud.google.com/run/detail/asia-southeast1/worker-service/revisions?project=int3326e)

Hai Driver mẫu đăng nhập và gọi API đọc đơn thành công. Firebase cấp 500 ID
token Driver mới trong khoảng 14:54:42–14:55:21 ICT. Tệp token tạm đã được xóa
sau lượt chạy. Bốn mẫu NTP lúc 14:59:46–14:59:52 ICT lần lượt lệch 17,94,
19,94, 21,23 và 20,28 ms, dưới ngưỡng 100 ms.

## Kết quả k6 v2.4.0

Khung chạy là **15:00:00–15:05:01 ICT**. Lượt thử dùng 500 Driver,
62,5 event/s, timeout HTTP 7 giây, khởi động 2 phút và đo 3 phút. Để tổng
thời gian phát tải là 5 phút, cửa sổ đo được đặt thành 180 giây trên bản sao
cục bộ của cấu hình LT01. [Cấu hình chuẩn](../../../infra/load/README.md#baseline-lt01-và-nf05).

| Chỉ số | Cả lượt | Cửa sổ đo |
| --- | ---: | ---: |
| Offered | 18.751 | 11.251 |
| Accepted (HTTP 202, body đúng API08) | 18.749 | 11.251 |
| Timeout | 2 | 0 |
| Lỗi HTTP 4xx/5xx hoặc body 202 sai | 0 | 0 |
| Request chưa có kết quả | 0 | 0 |
| p95 HTTP | 853,84 ms | 714,02 ms |

K6 ghi nhận 0 lượt gửi bị bỏ. Exit code 99 do hai timeout khi khởi động và
p95 cửa sổ đo vượt ngưỡng dưới 150 ms. Lượt baseline LT01 với 10 phút đo còn
mở, chưa có kết luận nghiệm thu NF05.

## Pub/Sub và Worker

Theo các mốc một phút của Cloud Monitoring, `gps-events-sub` có backlog 0
trước khi chạy, 27 lúc 15:04, 32 lúc 15:05, 30 lúc 15:06 và về 0 lúc 15:07
ICT. Có 5 luồng Streaming Pull trạng thái `ok` ở các mốc này.
[Cloud Monitoring](https://console.cloud.google.com/monitoring/metrics-explorer?project=int3326e).

Cloud Logging ghi nhận Worker xử lý GPS đến khoảng 15:05:01 ICT. Trong cửa sổ
truy vấn không thấy log báo lỗi ghi GPS hoặc lệch giờ. Số accepted là số
phản hồi API hợp lệ. Chưa đối chiếu số bản ghi đã commit với Cloud SQL.
[Worker Logs Explorer](https://console.cloud.google.com/run/detail/asia-southeast1/worker-service/logs?project=int3326e).

## Kiểm tra local

`npm run check` đạt với một worker mỗi pool Vitest: 201 Worker/shared/load,
2 health, 503 API và 635 web đạt, 137 ca môi trường riêng được bỏ qua.
9 ca smoke k6 qua Nest HTTP đạt với Firebase, lookup và Pub/Sub giả lập.
