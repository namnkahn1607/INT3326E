# Tuần 11 (30/11–06/12)

Mục lục: [TV6 theo tuần](tv6-weekly.md)

Trạng thái sheet: FALSE. Checkpoint nhóm: hệ thống ổn định trên cloud; kịch bản demo recovery sẵn sàng.

## Việc của TV6 theo sheet

QA toàn diện (đủ 8 use case + phân quyền), dry-run backup-deploy cùng TV5.

## Phân rã chi tiết

| Mã | Bước | Đầu vào / phụ thuộc | Đầu ra | Tiêu chí | Tình trạng |
| --- | --- | --- | --- | --- | --- |
| W11-TV6-01a | Chốt danh sách 8 use case bắt buộc cùng nhóm | Checkpoint tuần 9 | Danh sách có chữ ký của nhóm | Phần VII | Chưa bắt đầu |
| W11-TV6-01b | Chạy lại toàn bộ ca AC01–AC10 trên bản đã deploy | Revision Cloud | Bảng kết quả theo ca | AC01–AC10 | 01/12: đạt trên `main@3aa8abe`; chạy lại 04/12 trên release candidate |
| W11-TV6-01c | Tách rõ kết quả mock, local, SQL local và Cloud trong báo cáo | W11-TV6-01b | Báo cáo QA | Phần VII | Chưa bắt đầu |
| W11-TV6-02a | Cùng TV5 chạy backup rồi restore Cloud SQL thủ công | W11-TV5-01 | Biên bản dry-run | NF07 | Chưa bắt đầu |
| W11-TV6-02b | Deploy lại từ revision đã ghi, smoke sau khi khôi phục | W11-TV6-02a | Biên bản gồm SHA và revision | NF12 | Chưa bắt đầu |

## Nghiệm thu Cloud ngày 01/12/2026 (AC07 giao trễ, AC09, AC10)

Bản chạy: CD trên `main@3aa8abe` (lượt CD thành công 30/11, [run 46357262694](https://github.com/namnkahn1607/INT3326E/actions/runs/46357262694)); Hosting phục vụ `index-BrE0saG7.js`. Cloud SQL do TV5 bật. Năm tài khoản đăng nhập trong năm tab riêng: Customer A (`usr_01M5SW7618…`), Customer B, Admin, Driver B (`usr_01M5SW7617…`), Driver E (`usr_01JDB8…`). Tạo đơn, gán, lấy hàng, giao và gửi GPS gọi API bằng token của đúng vai trò trong tab; giao diện ETA kiểm trên trang chi tiết đơn của Customer và Admin. Giờ dưới đây là giờ Việt Nam.

Đơn dùng:
- X1 `PF20261201JFRKHG` (`sh_01M8S45G1AGHVC2FNRZ4SXP068`): Customer A tạo 22:39:25, hạn giao 22:43:24, gán Driver B.
- X3 `PF202612018PC50G` (`sh_01M8S473Z1P9JT5FM0BQGZ4R5B`): Customer A tạo 22:40:18, gán Driver B rồi gán lại Driver E.

| AC | Ca | Kết quả |
| --- | --- | --- |
| AC09 | X1 `PICKED_UP`, Driver B gửi GPS lúc 22:39:38, Customer đọc tracking sau 8 giây | Đạt. `eta` = 4.662 m, 840 giây, tới dự kiến 22:53:46; `isLocationStale = false`. 4.662 m ở 20 km/h là 839,2 giây, làm tròn lên 840. Customer và Admin đều hiện "14 phút, 4,7 km, Dự kiến tới 22:54" kèm dòng "Ước lượng đường chim bay, không phải hạn giao" |
| AC09 | Cùng đơn, đọc lại khi mẫu GPS đã cũ 39 giây | Đạt. `eta = null`, `etaUnavailableReason = LOCATION_STALE`, `isLocationStale = true`. Giao diện Customer hiện "GPS cũ" và "GPS đã cũ, chưa thể ước tính thời gian tới" |
| AC09 | X3 `PICKED_UP` bởi Driver E, tài xế chưa từng gửi GPS | Đạt. `currentDriverLocation = null`, `eta = null`, lý do `LOCATION_MISSING` |
| AC09 | X1 sau khi giao | Đạt. Vị trí và ETA đều `null`; giao diện hiện "Đơn đã kết thúc", không còn khối ETA. Lý do trả `NOT_PICKED_UP`, đúng hợp đồng hiện tại (enum không có giá trị riêng cho trạng thái kết thúc) |
| AC09 | Hạn giao trước và sau khi có ETA | Đạt. `expectedDeliveryAt` của X1 giữ 22:43:24 suốt lượt chạy |
| AC07 | Driver B giao X1 lúc 22:43:34, sau hạn 10 giây | Đạt. 200, `DELIVERED`, `isLate = true`. Trước hạn đọc lại vẫn `isLate = false`. Giao diện Customer hiện "Giao thành công · Giao trễ" |
| AC10 | X3 gán Driver B; Customer B mở chi tiết, tracking | Đạt. 403 `FORBIDDEN_RESOURCE` cả hai; danh sách đơn và thông báo của Customer B không có X3 |
| AC10 | X3 gán Driver B; Driver E (chưa được gán) mở chi tiết, tracking, gọi pickup | Đạt. 403, 403, 403; không thấy X3 trong danh sách |
| AC10 | Driver B (đang được gán) mở chi tiết, tracking | Đạt. 200, 200, có X3 trong danh sách |
| AC10 | Admin gán lại X3 sang Driver E; Driver B mở chi tiết, tracking, gọi pickup | Đạt. 403, 403, 403; X3 biến khỏi danh sách của Driver B |
| AC10 | Sau gán lại, Driver E mở chi tiết, tracking | Đạt. 200, 200, có X3 trong danh sách |

Dọn dữ liệu: Driver E lấy hàng và giao X3 lúc 22:41:20 (`DELIVERED`, không trễ). X1 đã giao. Không để lại đơn dở dang.

Ghi chú: ID revision Cloud Run chưa lấy được vì tài khoản TV6 không xem được Summary của Actions và Cloud Console; TV5 bổ sung từ run trên.

## Hồi quy AC01–AC06, AC08 trên Cloud ngày 01/12/2026

Cùng bản chạy và tài khoản với mục trên, chạy trước khi đóng băng code (chưa phải release candidate; ngày 04/12 chạy lại trên bản cuối). Đơn X4 `PF20261201P7Q571` (`sh_01M8S4V8295666ADV9MG3JA6Z5`), Customer A tạo 22:51, hạn giao +2 giờ.

| AC | Ca | Kết quả |
| --- | --- | --- |
| AC01 | Tạo đơn có `Idempotency-Key` | Đạt. 201 |
| AC01 | Gửi lại cùng key, cùng body | Đạt. 201, trả đúng đơn cũ, không tạo đơn mới |
| AC01 | Cùng key, đổi tên người nhận | Đạt. 409 `IDEMPOTENCY_KEY_CONFLICT` |
| AC01 | Thiếu key; thêm `customerId` lạ trong body; không token | Đạt. 400 `IDEMPOTENCY_KEY_MISSING`; 400 `VALIDATION_ERROR`; 401 |
| AC02 | Admin gán Driver B, rồi gửi đồng thời hai lệnh gán lại (E và B) | Đạt. Hai lệnh đều 200 nhưng chạy nối tiếp, đơn chỉ còn một tài xế (B, lệnh xong sau) |
| AC02 | Gán cho ID của một Customer | Đạt. 400 `VALIDATION_ERROR` |
| AC02 | Gán lại sang Driver E trước khi lấy hàng | Đạt. 200 |
| AC02 | Gán lại sau khi đã lấy hàng | Đạt. 409 `INVALID_STATE_TRANSITION` |
| AC03 | Driver E giao trước khi lấy hàng | Đạt. 409 `INVALID_STATE_TRANSITION` |
| AC03 | Driver E lấy hàng, gọi lặp | Đạt. 200 `PICKED_UP`, lần hai 200 không thêm mốc lịch sử |
| AC03 | Driver B (đã bị gán đi) lấy hàng, giao | Đạt. 403, 403 |
| AC03 | Driver E giao, gọi lặp với ghi chú khác, rồi báo thất bại | Đạt. 200 `DELIVERED`; lần hai 200 giữ ghi chú đầu; fail sau khi giao 409 |
| AC04 | Driver E gửi GPS mới, rồi mẫu cũ hơn 20 giây ở tọa độ khác, rồi mẫu tương lai 2 phút | Đạt. 202, 202, 400. Vị trí hiện tại giữ mẫu mới (21.02, 105.82), mẫu cũ không kéo lùi; mẫu quá r+60s bị từ chối |
| AC05 | Customer A đọc tracking khi `PICKED_UP` | Đạt. Có vị trí tài xế, `isLocationStale = false`, có ETA 2.823 m, 509 giây |
| AC05 | Customer A đọc tracking sau khi giao | Đạt. Vị trí và ETA đều `null` |
| AC06 | Lịch sử X4 | Đạt. 7 mốc theo thứ tự: tạo (Customer), 4 lần gán (Admin), lấy hàng (Driver), giao (Driver); gọi lặp không thêm mốc |
| AC08 | Thông báo của Customer A cho X4 | Đạt. 7 thông báo, mỗi sự kiện thật một thông báo: CREATED, ASSIGNED, 3 REASSIGNED, PICKED_UP, DELIVERED |
| AC08 | Customer B | Đạt (chạy với X3 ở mục trên): không thấy thông báo của đơn người khác |

Kết luận lượt 01/12: AC01–AC10 đều đạt trên Cloud. AC07 báo thất bại có bằng chứng Cloud ngày 23/11 ([tuần 9](week-09.md)); giao trễ chạy ngày 01/12. Ngày 04/12 chạy lại toàn bộ trên release candidate.

## Đã làm được

- 01/12: AC07 giao trễ, AC09 (GPS mới, cũ, thiếu, kết thúc) và AC10 (Customer khác, Driver chưa gán, Driver cũ và mới sau gán lại) đạt trên Cloud, kết quả ở mục nghiệm thu bên trên.

## Còn thiếu và rủi ro

- Phụ thuộc môi trường Cloud ổn định từ TV5 và CI/CD.
- Danh sách 8 use case chưa được chốt, cần xử lý đầu tuần 11 hoặc sớm hơn.

## Tiếp nhận việc còn lại của tuần 10

- Kiểm ETA trên Cloud với GPS mới, GPS cũ quá 30 giây, thiếu GPS và trạng thái kết thúc; đối chiếu hạn giao giữ nguyên.
- Kiểm Customer thứ hai mở đơn của người khác, Driver không được gán và Driver cũ/mới sau gán lại theo ma trận AC10.
- Dùng bản triển khai TV5 bàn giao có SHA/revision, cùng các tài khoản test cần thiết. Phiên Customer cũ đã chuyển về đăng nhập khi kiểm ngày 30/11.
- Gộp các ca này vào hồi quy AC01–AC10 của tuần 11, lưu kết quả theo môi trường.
- [Báo cáo tuần 10](week-10.md) và [điều phối tuần 11](../coordination/week-11.md).
