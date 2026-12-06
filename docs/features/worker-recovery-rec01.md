# Kịch bản phục hồi REC01 — Dừng Worker 60 giây (NF06)

- **Người thực hiện:** TV2 (Na) phối hợp TV5 (Minh Anh)
- **Mục tiêu NFR:** **NF06** — Sau khi Worker dừng 60 giây trong lúc hệ thống vẫn nhận GPS, khi bật lại Worker phải xả hết backlog trong **$< 60\text{ giây}$** và **không mất mẫu đã `202 Accepted`**.
- **Thành phần liên quan:** API `backend-service`, Pub/Sub (`gps-events`, `gps-events-sub`), Worker `worker-service`, Cloud SQL `int3326esql` (`location_history`, `current_locations`).

---

## 1. Kịch bản chạy ở Local

### Bước 1: Chạy kiểm thử phục hồi & xả backlog
1. Chạy bộ test tích hợp Worker (gồm `REC02`–`REC05` và xả 3.750 mẫu backlog):
   ```sh
   npm test -- apps/worker/src/integration/recovery-scenarios.spec.ts apps/worker/src/integration/worker-throughput.spec.ts
   ```
2. Chạy script mô phỏng **REC01** (giả lập 60 giây Worker dừng tích tụ backlog ở tải nền 62,5 event/s = 3.750 mẫu, sau đó bật lại Worker để xả hết trong khi vẫn có tải đến):
   ```sh
   node infra/pubsub/rec01-backlog-drain.mjs
   ```
3. *(Tùy chọn với Pub/Sub Emulator + PostgreSQL thật)*:
   - Khởi động Pub/Sub Emulator và tạo topic/subscription bằng `infra/pubsub/init-pubsub.sh`.
   - Bắn tải GPS trong 60 giây khi Worker chưa chạy, kiểm tra số message chưa ACK trên `gps-events-sub`, sau đó chạy `npm run start:dev` ở `apps/worker` và đo thời gian đến khi backlog về `0` và `COUNT(*)` trong `location_history` khớp số `202 Accepted`.

---

## 2. Kịch bản chạy trên Cloud (phối hợp TV5)

> **Lưu ý vận hành:** Báo vào nhóm trước **30 phút** để TV5 bật Cloud SQL `int3326esql` (`RUNNABLE`) và xác nhận revision API/Worker.

### Bước 1: Chuẩn bị trước lượt đo
- Ghi lại SHA, revision của `backend-service` và `worker-service`.
- Xác nhận `worker-service` đang có `min-instances = 1`, `CPU allocation = Instance-based`, Streaming Pull đang hoạt động bình thường.
- Ghi mốc `T0` và đếm số dòng hiện có (hoặc dùng `driverId`/prefix riêng cho lượt đo REC01 để tách biệt với dữ liệu khác).

### Bước 2: Dừng Worker 60 giây
1. TV5 tạm dừng `worker-service` (scale về `min-instances = 0` hoặc tạm ngưng subscription pull / dừng container trong đúng **60 giây**).
2. Trong 60 giây Worker dừng (`T_stop` → `T_start`), chạy phát tải GPS (k6 hoặc script gửi `POST /v1/locations`), ghi lại tổng số request trả **`202 Accepted`** (`N_accepted`).
3. Tại thời điểm cuối 60 giây (`T_start`), ghi nhận số backlog trên `gps-events-sub` (`num_undelivered_messages`).

### Bước 3: Bật lại Worker và đo thời gian xả
1. TV5 bật lại `worker-service` (`min-instances = 1`). Ghi mốc thời gian `T_resume`.
2. Theo dõi metric `pubsub.googleapis.com/subscription/num_undelivered_messages` của `gps-events-sub` cho tới khi về **`0`** tại mốc `T_drained`.
3. Tính thời gian xả: `T_drain = T_drained - T_resume` (yêu cầu **$< 60\text{ giây}$**).

### Bước 4: Đối chiếu SQL
Truy vấn Cloud SQL kiểm tra không mất mẫu đã `202 Accepted`:
```sql
SELECT COUNT(*) AS committed_history
FROM location_history
WHERE "receivedAt" >= $T_stop AND "receivedAt" <= $T_drained
  AND "driverId" LIKE 'drv_rec01_%';
```
- Tiêu chí đạt **NF06**:
  1. `T_drain < 60` giây.
  2. `committed_history >= N_accepted` (không thiếu mẫu nào đã được API chấp nhận `202`).

---

## 3. Mẫu biên bản ghi kết quả Cloud

| Trường thông tin | Giá trị đo được |
| --- | --- |
| Ngày / giờ chạy (ICT) | *(điền khi chạy Cloud)* |
| Revision API / Worker | *(điền khi chạy Cloud)* |
| Thời gian dừng Worker | `60s` (`T_stop` → `T_resume`) |
| Số request `202 Accepted` | *(N_accepted)* |
| Backlog đỉnh trên `gps-events-sub` | *(num_undelivered_messages)* |
| Thời gian xả về `0` (`T_drain`) | *(giây; ngưỡng < 60s)* |
| Số dòng `location_history` đã commit | *(committed_history)* |
| Kết luận **NF06** | *(Đạt / Chưa đạt)* |
