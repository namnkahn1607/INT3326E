# ADR Module GPS — API08, GPS Worker và ETA01

- **Trạng thái:** Đã chốt và triển khai trên `main`
- **Phạm vi:** `apps/api/src/modules/location/`, `apps/worker/`, `packages/types/src/eta.ts`, `packages/database/sql/002-create-gps-locations.sql`
- **Tài liệu liên quan:** [ARCHITECTURE.md](../../ARCHITECTURE.md) · [Hợp đồng GPS](../contracts/gps-event-contract.md) · [Bàn giao ETA](eta-location-handoff.md) · [Runbook DLQ](dlq-runbook.md)

---

## ADR-01: Tách đường ghi GPS khỏi PostgreSQL (`202 Accepted` sau Pub/Sub)

- **Bối cảnh:** Driver gửi GPS định kỳ (mục tiêu tải nền 62,5 event/s ở LT01, tải đỉnh 300 event/s ở LT02). Nếu `POST /v1/locations` mở transaction ghi trực tiếp vào PostgreSQL trên mỗi request, độ trễ DB và tranh chấp khóa sẽ làm nghẽn API.
- **Quyết định:** API `POST /v1/locations` chỉ xác thực Firebase token, kiểm tra biên dữ liệu đầu vào (`lat`, `lng`, `clientTimestamp`, clock skew), publish sự kiện `EVT01` lên Google Cloud Pub/Sub topic `gps-events`, chờ broker xác nhận `messageId`, rồi trả `202 Accepted`. Toàn bộ phần ghi DB được chuyển sang `worker-service`.
- **Hệ quả:** API không giữ kết nối DB cho đường ghi GPS; dữ liệu có độ trễ nhất quán cuối (eventual consistency) ngắn giữa lúc API trả `202` và lúc Worker commit vào SQL.

## ADR-02: Chọn Streaming Pull thay cho HTTP Push Webhook cho Worker

- **Bối cảnh:** Pub/Sub hỗ trợ 2 chế độ tiêu thụ message là HTTP Push và Streaming Pull.
- **Quyết định:** Sử dụng **Streaming Pull** (`@google-cloud/pubsub`, subscription `gps-events-sub`) trong `apps/worker`.
- **Lý do:**
  1. Worker chủ động kiểm soát tốc độ kéo message (backpressure), tránh làm tràn pool `pg` (`max: 5`) khi tải tăng đột biến.
  2. Thư viện client tự gia hạn ACK deadline (lease management) khi DB chậm, tránh HTTP Push timeout 10–60s gây retry hàng loạt.
  3. Worker chạy nội bộ không cần mở endpoint HTTP công khai nhận webhook từ Internet.
- **Hệ quả:** Trên Cloud Run, `worker-service` cần `min-instances = 1` và CPU `Instance-based` để giữ kết nối Streaming Pull luôn mở (có thể điều chỉnh về `0` ngoài giờ test để tiết kiệm chi phí theo NF11).

## ADR-03: Ghi `location_history` + `current_locations` trong một transaction, chỉ ACK sau commit

- **Bối cảnh:** Mạng di động có thể gửi lặp hoặc gửi sai thứ tự (out-of-order); Worker có thể restart giữa chừng.
- **Quyết định:** `GpsWriterRepository` thực hiện cả 2 lệnh ghi trong **một transaction PostgreSQL**:
  1. `location_history`: `INSERT ... ON CONFLICT ("driverId", "clientTimestamp") DO NOTHING` (**first-write-wins**).
  2. `current_locations`: `INSERT ... ON CONFLICT ("driverId") DO UPDATE ... WHERE EXCLUDED."clientTimestamp" > current_locations."clientTimestamp"` (**không lùi vị trí hiện tại**).
  3. `GpsSubscriber` chỉ gọi `message.ack()` sau khi transaction `COMMIT` thành công.
- **Hệ quả:** Đảm bảo không mất dữ liệu khi Worker sập trước khi commit và không lùi tọa độ tài xế khi mẫu cũ đến sau.

## ADR-04: Phân loại lỗi Worker — DLQ cho lỗi vĩnh viễn, NACK cho lỗi tạm thời

- **Bối cảnh:** Nếu Worker `NACK` các lỗi dữ liệu vĩnh viễn (ví dụ khóa ngoại `23503` khi `driverId` không tồn tại trong `users`, hoặc payload hỏng), Pub/Sub sẽ redeliver liên tục gây nghẽn hàng đợi (poison pill loop).
- **Quyết định:** Trong `apps/worker/src/consumer/gps.subscriber.ts`:
  - **Lỗi tạm thời** (mất kết nối DB, timeout, `57P01`…): rollback transaction và gọi `message.nack()` để Pub/Sub thử lại.
  - **Lỗi vĩnh viễn** (`23503`, `23502`, `23514`, `23P01`) và payload sai định dạng / clock skew vượt ngưỡng: publish sang Dead Letter Topic **`gps-events-dlq`** kèm metadata lỗi rồi mới gọi `message.ack()`. (Nếu gửi DLQ lỗi, vẫn ghi log và `ack()` để tránh lặp vô tận).
- **Hệ quả:** Hàng đợi chính luôn thông suốt; message lỗi được lưu lại để xử lý qua [DlqReplayService](../../apps/worker/src/consumer/dlq-replay.service.ts) và [Runbook DLQ](dlq-runbook.md).

## ADR-05: Gộp logic tính ETA01 vào `packages/types` và cấu hình qua `ETA_SPEED_KMH`

- **Bối cảnh:** Trước tuần 10, công thức Haversine và `DEFAULT_SPEED_KMH = 20` bị lặp lại ở cả `packages/types/src/eta.ts` và `apps/api/src/modules/shipments/shipment-response.mapper.ts`.
- **Quyết định:**
  - Dùng duy nhất `buildShipmentTrackingResponse()` trong [packages/types/src/eta.ts](../../packages/types/src/eta.ts) cho API09 (`shipmentTrackingResponse`).
  - Vận tốc đọc từ biến môi trường `ETA_SPEED_KMH` (mặc định `20`), kiểm tra số hữu hạn dương (`> 0`) ngay khi API khởi động (`validateEnvironment` trong [env.validation.ts](../../apps/api/src/config/env.validation.ts)).
  - Chỉ tính ETA khi đơn ở `PICKED_UP` và tuổi mẫu GPS trong `[0, 30s]`; giữ nguyên `expectedDeliveryAt`.
- **Hệ quả:** Một nguồn sự thật duy nhất cho quy tắc ETA01 giữa API và Worker; sai cấu hình `ETA_SPEED_KMH` bị chặn ngay lúc khởi động.
