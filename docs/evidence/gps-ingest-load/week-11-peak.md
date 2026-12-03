# Kết quả tải GPS Cloud ngày 02–03/12/2026

LT01 ngày 02/12 dùng API `backend-service-00045-qwt`, Worker
`worker-service-00037-mzz` và 500 Driver test. Sau 2 phút khởi động, k6 đo
10 phút ở 62,5 event/s. API nhận đủ 37.500/37.500 request và k6 không bỏ lượt
gửi. p95 HTTP là 647,20 ms, vượt ngưỡng dưới 150 ms của NF05. Lượt chạy thử
01/12 có [báo cáo riêng](week-11-rehearsal.md).

LT02 và LT03 ngày 03/12 dùng Cloud SQL `int3326esql` ở trạng thái `RUNNABLE`,
API `backend-service-00046-ksr` và Worker `worker-service-00047-z75`. Mỗi
revision nhận 100% traffic. Worker có tối thiểu một instance, CPU luôn được
cấp và subscription `gps-events-sub` có 5 luồng Streaming Pull trước LT02.
Hai Driver mẫu gọi `GET /v1/auth/me` thành công. k6 v2.4.0 luân phiên qua 500
danh tính. Máy phát nhanh hơn đồng hồ NTP khoảng 1,65 giây nên timestamp GPS
được bù −1.652 ms ở LT02 và −1.651 ms ở LT03.

| Lượt | Giờ ICT | Lịch phát | Đã gửi | Accepted HTTP 202 | Lỗi | k6 bỏ lượt | p95 HTTP | Mã thoát |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| LT02 | 15:00:00–15:10:02 | 300 event/s trong 10 phút | 166.637 | 144.757 | 21.880 | 13.364 | 2.657,31 ms | 99 |
| LT03 | 15:13:37–15:21:38 | 62,5 event/s trong 2 phút, 300 event/s trong 1 phút, 62,5 event/s trong 5 phút | 42.797 | 42.329 | 468 | 1.452 | xấp xỉ 1.580 ms | 99 |

LT02 có 21.396 lỗi HTTP 5xx và 484 lỗi transport. K6 chạm trần 500 VU, chỉ
phát trung bình 276,82 request/s và API nhận 240,47 request/s. Theo các mốc
lấy mẫu một phút, backlog lên đến 159 lúc 15:07, còn 112 lúc 15:11 và 7 lúc
15:12, rồi về 0 lúc 15:13. Tuổi tin chưa ACK cao nhất quan sát được là 1 giây.
Cloud Monitoring ghi nhận tối đa 11 instance API active và một Worker active
trong lượt này.

LT03 có 467 lỗi HTTP 5xx và một timeout. K6 chạm 500 VU trong phút tải đỉnh.
Backlog đạt tối đa 167 ở mốc 15:18, còn 42 ở mốc 15:23 và về 0 ở mốc 15:24.
Cloud Monitoring ghi nhận tối đa 7 instance API active và một Worker active.
Dữ liệu HTTP LT03 lấy từ console k6 do bộ ghi JSON gặp lỗi sau khi lượt phát
tải đã kết thúc. Đã sửa bộ ghi local và kiểm lại bằng k6 với 27 phản hồi HTTP
mock trên loopback.

Số accepted lấy từ phản hồi HTTP hợp lệ. Cloud Monitoring ghi nhận 144.948
ACK trên subscription dùng chung trong cửa sổ LT02 và xả backlog. Số bản ghi
commit riêng của các Driver test còn cần đối chiếu trực tiếp với
`location_history`. Cả hai lượt bỏ lượt gửi và có lỗi HTTP 5xx, nên kết quả
chưa chứng minh hệ thống giữ được mức tải đỉnh yêu cầu. TV6 còn đối chiếu
các tiêu chí nghiệm thu NF02 với đặc tả v1.4. [Số liệu k6 và Cloud Monitoring](week-11-peak-results.json).
