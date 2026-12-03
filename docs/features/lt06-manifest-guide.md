# Hướng dẫn kiểm thử LT06 — Chống trùng và không lùi vị trí (NF08)

- **Người thực hiện:** TV2 (Na)
- **Mục tiêu:** Kiểm chứng **NF08** — khi nhận đồng thời mẫu GPS mới, cũ (out-of-order), trùng khóa `(driverId, clientTimestamp)` khác tọa độ, và phát lại (redelivery):
  1. `location_history` áp dụng **first-write-wins**: mỗi `(driverId, clientTimestamp)` chỉ lưu tối đa 1 dòng và giữ nguyên mẫu đến trước.
  2. `current_locations` chỉ tiến, **không lùi về mẫu cũ hơn** (`EXCLUDED."clientTimestamp" > current_locations."clientTimestamp"`).
  3. Mọi message hợp lệ/trùng đều được `ACK` sạch, không kẹt hàng đợi.

---

## 1. Manifest chuẩn LT06

Manifest được lưu tại [infra/load/lt06-manifest.json](../../infra/load/lt06-manifest.json) gồm 6 mẫu cho 1 tài xế:

| Thứ tự gửi | `eventId` | `offsetMs` | Ý nghĩa | Kỳ vọng |
| --- | --- | --- | --- | --- |
| 1 | `evt_lt06_01` | `0` | Mẫu gốc đầu tiên | Ghi vào `location_history`, cập nhật `current_locations` |
| 2 | `evt_lt06_02_dup` | `0` | Trùng khóa `(driverId, clientTimestamp)` khác tọa độ | Bị bỏ qua (`ON CONFLICT DO NOTHING`), giữ tọa độ của `evt_lt06_01` |
| 3 | `evt_lt06_03_old` | `-10000` | Mẫu cũ hơn 10s đến muộn | Ghi vào `location_history`, **không** kéo lùi `current_locations` |
| 4 | `evt_lt06_04_new` | `+8000` | Mẫu mới hơn 8s | Ghi vào `location_history`, cập nhật `current_locations` |
| 5 | `evt_lt06_04_new` | `+8000` | Phát lại (redelivery) | Bỏ qua, không sinh dòng trùng |
| 6 | `evt_lt06_06_late` | `+4000` | Mẫu đến muộn nằm giữa S1 và S4 | Ghi vào `location_history`, **không** ghi đè `S4` ở `current_locations` |

**Kết quả cuối kỳ vọng:**
- `location_history`: đúng **4 dòng** (`evt_lt06_01`, `evt_lt06_03_old`, `evt_lt06_04_new`, `evt_lt06_06_late`).
- `current_locations`: `eventId = evt_lt06_04_new`, tọa độ `(21.0315, 105.8595)`, `offsetMs = +8000`.

---

## 2. Chạy kiểm thử ở Local

- Chạy bài test đối chiếu manifest qua đường `GpsSubscriber` → `GpsProcessorService` → `GpsWriterRepository`:
  ```sh
  npm test -- infra/load/lt06-reconcile.spec.ts
  ```
- Chạy thêm bài test PostgreSQL thật (nếu có `WORKER_TEST_DATABASE_URL`):
  ```sh
  npm test -- apps/worker/src/qa/gps-duplicate-order.postgres.spec.ts
  ```

---

## 3. Đối chiếu trên Cloud SQL (khi chạy LT06 trên Cloud)

Sau khi gửi các mẫu của manifest qua `POST /v1/locations` với token Driver test:

1. Kiểm tra `location_history` (chỉ có 4 dòng theo đúng thứ tự `clientTimestamp`, bản trùng `evt_lt06_02_dup` không xuất hiện):
   ```sql
   SELECT "eventId", lat, lng, "clientTimestamp", "receivedAt"
   FROM location_history
   WHERE "driverId" = $1 AND "clientTimestamp" >= $t0 - interval '15 seconds'
   ORDER BY "clientTimestamp" ASC;
   ```
2. Kiểm tra `current_locations` (giữ đúng mẫu mới nhất `evt_lt06_04_new`, không bị kéo lùi bởi `evt_lt06_03_old` hay `evt_lt06_06_late`):
   ```sql
   SELECT "eventId", lat, lng, "clientTimestamp", "receivedAt"
   FROM current_locations
   WHERE "driverId" = $1;
   ```
