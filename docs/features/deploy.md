# Triển khai lên Cloud

Nâng cấp 04/12/2026: nhánh `tuan-shipment-pricing` chuyển bản đồ sang Maps
JavaScript và geocoding/tuyến sang Google phía server. Trước deploy cần SQL 009,
quyền SQL và `GOOGLE_MAPS_SERVER_API_KEY` (Geocoding + Routes). CD nhận secret
`VITE_GOOGLE_MAPS_API_KEY` và variable tùy chọn `VITE_GOOGLE_MAPS_MAP_ID` để build;
giữ key Embed cho Driver. Kiểm key trước khi cập nhật Cloud Run. Chưa cấu hình
hay deploy Cloud trong lượt này. [Rollout và quota](shipment-pricing.md#triển-khai-tv5).

Project GCP `int3326e`, vùng `asia-southeast1`. Workflow [CD](../../.github/workflows/cd.yml) chạy khi có commit mới lên `main`. API, Worker và Hosting dùng cùng SHA. Hai image được gắn tag SHA trong Artifact Registry. Cloud Run deploy theo digest. Xem SHA, revision và link Hosting trong mục **Summary** của GitHub Actions.

## Cấu hình CD lần đầu

Tạo GitHub environment `production` và giới hạn nhánh deploy ở `main`. Khai báo các giá trị sau trong environment.

| Loại | Tên | Giá trị |
| --- | --- | --- |
| Variable | `GCP_WORKLOAD_IDENTITY_PROVIDER` | Tên đầy đủ của provider `projects/.../locations/global/workloadIdentityPools/.../providers/...` |
| Variable | `GCP_DEPLOY_SERVICE_ACCOUNT` | Email service account deploy |
| Variable | `VITE_API_URL` | URL API production có hậu tố `/v1` |
| Variable | `VITE_FIREBASE_APP_ID` | App ID của Firebase Web app |
| Secret | `VITE_FIREBASE_API_KEY` | API key của Firebase Web app |
| Secret | `VITE_GOOGLE_MAPS_API_KEY` | Key Maps JavaScript API có giới hạn referrer |
| Variable | `VITE_GOOGLE_MAPS_MAP_ID` | Map ID của nhóm, tùy chọn |
| Secret | `VITE_GOOGLE_MAPS_EMBED_API_KEY` | Key Maps Embed API cho chỉ đường trên màn hình Driver |

Cấu hình Workload Identity Federation chỉ tin cậy repo `namnkahn1607/INT3326E` trên `refs/heads/main`. Cấp `roles/iam.workloadIdentityUser` cho danh tính liên kết trên service account deploy. Service account cần quyền Artifact Registry Writer trên hai repo `cloud-run-source-deploy` và `worker-repo`, quyền Cloud Run Developer trên `backend-service` và `worker-service`, quyền Service Account User trên các runtime service account tương ứng, và quyền Firebase Hosting Admin trên project. Bật sẵn Firebase Hosting API. Xem [hướng dẫn xác thực GitHub Actions](https://github.com/google-github-actions/auth) và [Firebase CLI](https://firebase.google.com/docs/cli).

CD chuyển traffic sang revision mới sau khi Cloud Run báo sẵn sàng. Nếu một bước thất bại, xem log và Summary để biết dịch vụ nào đã deploy. Sau khi xử lý lỗi, chạy lại workflow của commit đang ở đầu `main`. Sau deploy, kiểm tra `/health` của API và Worker, mở Hosting và xác nhận luồng đăng nhập và ETA.

## Frontend (Firebase Hosting)

Frontend có cấu hình riêng ở `apps/web/firebase.json`. Hook Hosting predeploy
chạy `npm run build --workspace @parcelflow/web` trước khi tải `dist` lên.
Máy build/CI phải có `VITE_GOOGLE_MAPS_API_KEY` và Map ID tùy chọn trong
`apps/web/.env.local` hoặc environment. Thiếu key thì hiển thị lỗi cấu hình;
không chuyển nhà cung cấp và không coi API GPS trả 200 là bằng chứng map đã tải.
Không commit file môi trường hoặc key. Xem [nghiệm thu frontend](../evidence/tv3-tracking-cloud-week8/report.md).

Để hiển thị tuyến đến điểm lấy và điểm giao trên cổng Driver, bật Maps Embed API trong project Google Cloud
đã bật billing. Dùng key dành riêng cho Maps Embed API, giới hạn theo website
Hosting được sử dụng (ví dụ `https://int3326e.web.app/*`). Khi chạy local, thêm
origin của Vite vào key thử nghiệm và đặt `VITE_GOOGLE_MAPS_EMBED_API_KEY` trong
`apps/web/.env.local`. GitHub Actions nhận biến này từ secret của environment
`production` khi build Hosting. Thiếu key thì chỉ đường trong trang không khả dụng.
[Cấu hình Maps Embed API](https://developers.google.com/maps/documentation/embed/get-api-key).

Sau khi deploy với key, kiểm trên điện thoại có một đơn đang giao và một đơn
chờ lấy. Cấp quyền GPS, mở tuyến đến điểm lấy ngay trong chi tiết đơn chờ lấy,
đối chiếu ghim đích và kiểm một mẫu mới đến màn theo dõi Customer của đơn đang
giao khi tuyến vẫn mở. Kiểm lại với tuyến đến điểm giao.

## API và Worker (Cloud Run)

API và Worker có Dockerfile riêng. Context build là gốc repo vì cả hai dùng `packages/types`:

```bash
docker build -f apps/api/Dockerfile -t parcelflow-api .
docker build -f apps/worker/Dockerfile -t parcelflow-worker .
```

Khi build thủ công bằng Cloud Build, dùng `cloudbuild-api.yaml` hoặc `cloudbuild-worker.yaml` và truyền `--substitutions=_TAG=<SHA>`.

Không dùng `--source=apps/worker` vì thư mục đó không chứa package dùng chung. Deploy Worker từ image:

```bash
gcloud run deploy worker-service \
  --project=int3326e \
  --region=asia-southeast1 \
  --image="$WORKER_IMAGE" \
  --port=8080 \
  --command="" \
  --args="" \
  --update-env-vars=GCP_PROJECT_ID=int3326e \
  --remove-env-vars=PUBSUB_EMULATOR_HOST
```

### Biến môi trường

| Dịch vụ | Biến | Ghi chú |
| --- | --- | --- |
| API | `PUBSUB_TOPIC_GPS_EVENTS` | Mặc định `gps-events` |
| API | `DATABASE_URL`, biến Firebase | Xem `apps/api/.env.example` |
| Worker | `PUBSUB_SUB_GPS_EVENTS` | Mặc định `gps-events-sub` |
| Worker | `DATABASE_URL` | Thiếu thì Worker chỉ ghi vào bộ nhớ, không ghi SQL |
| Cả hai | `GCP_PROJECT_ID` | `int3326e` |

Tên cũ `PUBSUB_TOPIC` và `PUBSUB_SUBSCRIPTION` không còn được đọc. Không đặt `PUBSUB_EMULATOR_HOST` trên Cloud Run. Service account dùng ADC.

### Health

`/healthz` trên Cloud Run bị Google chặn và trả 404 của Google; kiểm bằng `/health` (API và Worker đều có). Health chỉ xác nhận tiến trình HTTP đang chạy, không chứng minh pipeline GPS hoạt động.

### Rollback API về revision trước

1. Ghi lại cấu hình `spec.traffic`, định tuyến thực tế `status.traffic` và URL dịch vụ. Gọi `/health` để lấy kết quả trước khi chuyển.
2. Chọn revision trước bản đang phục vụ từ danh sách revision. Xác nhận `Ready=True` và kiểm tra tính tương thích với schema và cấu hình hiện tại. Dùng môi trường staging hoặc khung giờ đã được nhóm xác nhận nếu thử trên API dùng chung.
3. Đặt `PREVIOUS_REVISION` thành tên revision vừa xác nhận rồi chạy lệnh chuyển traffic.

```bash
gcloud run services describe backend-service --project=int3326e --region=asia-southeast1 \
  --format='yaml(status.url,spec.traffic,status.traffic)'
gcloud run revisions list --service=backend-service --project=int3326e --region=asia-southeast1
gcloud run services update-traffic backend-service --project=int3326e --region=asia-southeast1 \
  --to-revisions="${PREVIOUS_REVISION}=100"
```

4. Kiểm tra lại `status.traffic` đến khi revision đích nhận 100%. Gọi `/health` trên URL dịch vụ và đọc kết quả. Nếu có tài khoản và dữ liệu test, chạy thêm một ca đọc tracking API09 để kiểm tra hợp đồng ETA và truy cập dữ liệu.
5. Khi kết thúc diễn tập hoặc phát hiện lỗi, phục hồi cấu hình bước 1. Nếu ban đầu ghim một revision ở 100%, dùng lại lệnh chuyển traffic với tên revision ban đầu. Nếu ban đầu trỏ vào latest, dùng `--to-latest`. Nếu có chia traffic, phục hồi đúng từng tỷ lệ và mục tiêu. Kiểm tra lại `spec.traffic`, `status.traffic` và `/health` sau khi phục hồi.

Xem [báo cáo kiểm tra ngày 01/12/2026](../evidence/api-rollback-2026-12-01.md)
và [tài liệu định tuyến Cloud Run](https://docs.cloud.google.com/run/docs/rollouts-rollbacks-traffic-migration).

### API08 trả 503 khi publish GPS

API ghi mã lỗi kỹ thuật trong log `dependency_failure`, stage `locations.publish`,
kèm dòng lỗi chứa `eventId`. Không ghi message/details/metadata của SDK hoặc trả
các chi tiết này cho client. Lọc Logs Explorer bằng:

```text
resource.type="cloud_run_revision"
resource.labels.service_name="backend-service"
"locations.publish"
```

- `GRPC_PERMISSION_DENIED`: kiểm tra project/topic đích và quyền hiệu lực
  `pubsub.topics.publish` của runtime service account API. Chỉ thiếu role ở cấp
  project chưa đủ kết luận vì topic có thể cấp quyền riêng. Nếu thực sự thiếu,
  người quản lý IAM cấp `roles/pubsub.publisher` trên đúng topic `gps-events`.
- `GRPC_NOT_FOUND`: đối chiếu `GCP_PROJECT_ID`/`PUBSUB_PROJECT_ID` và
  `PUBSUB_TOPIC_GPS_EVENTS` với topic thực tế.
- `GRPC_UNAUTHENTICATED`: kiểm tra ADC và runtime service account.
- `GRPC_UNAVAILABLE`/`GRPC_DEADLINE_EXCEEDED`: kiểm tra kết nối/dịch vụ;
  `GRPC_RESOURCE_EXHAUSTED`: kiểm tra quota.
- `UNKNOWN`: chưa đủ mã lỗi để phân loại; không tự kết luận IAM.

Các mã theo [tài liệu Pub/Sub](https://cloud.google.com/pubsub/docs/reference/error-codes).
Phiên Console bị chặn xem topic IAM hoặc Policy Troubleshooter cần người có
quyền hỗ trợ; không cấp quyền rộng ở project để thử. Sau khi sửa nguyên nhân,
phải lấy `eventId` từ response 202 và đối chiếu Worker commit cùng hai bảng GPS
trước khi đóng W707. Bộ test local dùng broker mock không chứng minh Cloud đã sửa.

### Cơ chế nhận tin Pub/Sub của Worker (Chốt Streaming Pull)

TV2 (Na) và TV5 (Minh Anh) đã chốt dùng **Streaming Pull** thay vì HTTP Push Webhook:

- **Lý do**:
  1. Kiểm soát ACK/NACK ở mức transaction database (quy tắc D08: chỉ ACK sau khi commit SQL thành công; lỗi thì NACK để Pub/Sub gửi lại).
  2. Tích hợp Flow control (`@google-cloud/pubsub`) chống tràn bộ nhớ / quá tải Worker khi có burst GPS events.
  3. Bảo mật: Worker không cần mở endpoint HTTP public nhận webhook từ bên ngoài.
  4. Nhất quán với CLI Replay DLQ (`infra/pubsub/dlq-replay.mjs`).
- **Cấu hình Cloud Run cần cho Worker Streaming Pull chạy nền** (phải kiểm
  giá trị thực tế sau mỗi lần deploy):
  - `Minimum instances = 1` (Worker phải luôn chạy để duy trì stream lắng nghe tin nhắn).
  - `CPU allocation = Instance-based` (CPU luôn được cấp phát, không bị bóp nghẽn khi chạy ngầm).
- Ngày 18/11, Console thực tế của Worker `00025-hnp` là min 0 và Request-based;
  không dùng ghi nhận bàn giao cũ để kết luận đã cấu hình đúng. Lượt nghiệm thu
  bật tạm min 1/Instance-based trên `00026-xkd` theo xác nhận của người dùng,
  khôi phục đủ 17 mẫu trong SQL, rồi hoàn nguyên min 0/Request-based trước hạn
  20 phút để tránh chạy tính phí liên tục. Xem [bằng chứng](../evidence/driver-cloud-week8/evening-report.md).
  Vận hành GPS nền ổn định vẫn cần nhóm thống nhất cấu hình và chi phí; kết quả
  nghiệm thu không có nghĩa cấu hình tiết kiệm hiện tại bảo đảm Streaming Pull.

## Cloud SQL

Chạy file trong `packages/database/sql/` theo thứ tự số. Mỗi file chỉ tạo bảng mới và lỗi nếu bảng đã tồn tại; với DB đang có dữ liệu, kiểm tra bảng nào đã có trước khi chạy, không chạy lại cả file.

## Web (Firebase Hosting)

Tạo `apps/web/.env.production.local` với `VITE_API_URL`, `VITE_FIREBASE_*`, `VITE_VIETMAP_API_KEY` (mẫu ở `apps/web/.env.example`). Chạy trong `apps/web`, vì `firebase.json` nằm ở đó:

```bash
npm run build && npx --yes firebase-tools deploy --only hosting --project int3326e
```

Firebase CLI phải đăng nhập tài khoản có quyền vào `int3326e`. Kiểm tra: mở https://int3326e.web.app, xem nguồn trang, tên file `assets/index-*.js` phải khác bản trước.

Chi tiết biến môi trường frontend: [frontend-config-handoff](frontend-config-handoff.md).

## Pub/Sub local

```bash
docker compose -f infra/docker-compose.yml up -d pubsub-emulator
sh infra/pubsub/init-pubsub.sh
npm run test:gps-pubsub
```

Chế độ Cloud: `npm run test:gps-pubsub -- --cloud --project int3326e` với ADC. Xem [kiểm thử pipeline GPS](../history/gps-pipeline-validation.md).

## Migration cho đề nghị phân công

Áp dụng `005-manual-dispatch-offers.sql` sau `003-auto-dispatch.sql` và trước
khi deploy API/web có luồng phản hồi 30 giây. Kiểm tra quyền API trên
`auto_dispatch_offers`. Cổng Admin gửi đề nghị thủ công cả khi
`AUTO_DISPATCH_ENABLED=false`. [Các bước điều phối tự động](auto-dispatch.md#triển-khai-do-tv5-thực-hiện).
