# Nợ kỹ thuật

Việc đã biết nhưng cố ý để sau. Thêm dòng khi hoãn một việc; xóa dòng khi đã xử lý (ghi PR vào file tuần).
| Ngày | Khu vực | Nợ | Lý do để sau | Rủi ro | Xem lại khi |
| --- | --- | --- | --- | --- | --- |
| 04/12/2026 | Driver/kiểm thử trình duyệt | Fixture chỉ đường chưa hỗ trợ `POST /shipments/:id/directions` của VIETMAP | Lỗi đã tái hiện trên develop1 trước thay đổi Hồ sơ | Bộ kiểm Edge đầy đủ dừng ở ca chỉ đường, các ca sau đó chưa chạy | Cập nhật fixture và kiểm lại luồng chỉ đường Driver cùng [tích hợp bản đồ](features/vietnam-maps.md) |
| 04/12/2026 | Customer/phiên Driver | Adapter Customer đã nối server và khóa phiên Driver đã kiểm local; còn triển khai/kiểm Cloud | Giữ Cloud SQL tắt theo yêu cầu, không tự deploy hoặc đổi quyền | Cloud cũ có thể 404 các API Customer; khóa Driver chưa có hiệu lực nếu chưa migration 006 và bật flag | Sau deploy API/web và cấp quyền SQL, kiểm hai thiết bị và hồi quy Customer. [Bàn giao](features/customer-session-fixes.md) |
| 04/12/2026 | Driver/chỉ đường | Chưa kiểm Google Maps Embed trên Hosting và điện thoại thật | Đã kiểm tuyến lấy và giao trên Edge với Google Maps giả lập | Chưa xác nhận giới hạn theo domain, tuyến thực tế và GPS đến Customer khi đang mở tuyến lấy | Sau khi cấu hình key và triển khai. [Cấu hình và cách kiểm](features/deploy.md#frontend-firebase-hosting) |
| 02/12/2026 | GPS/LT01 | NF05 không đạt, NF01 chờ đối chiếu tiêu chí | Baseline Cloud đủ 10 phút đo có p95 647,20 ms, 37.500/37.500 accepted và số mẫu tương ứng đã commit | Độ trễ vượt ngưỡng 150 ms. Tiêu chí nghiệm thu NF01 v1.4 còn cần xác minh | TV5/TV1 đo lại LT01 sau từng thay đổi cấu hình, TV4/TV6 đối chiếu đặc tả NF01. [Báo cáo](evidence/gps-ingest-load/week-11-baseline.md) |
| 03/12/2026 | GPS/NF02 | Chưa duy trì được tải đỉnh | LT02 có lỗi HTTP 5xx và k6 bỏ lượt gửi khi đủ 500 VU bận | Chưa chứng minh API chịu được 300 event/s trong 10 phút | Rà HTTP 5xx và năng lực máy phát tải trước khi đo lại. [Báo cáo Cloud](evidence/gps-ingest-load/week-11-peak.md) |
| 29/11/2026 | ETA/triển khai | Chưa nghiệm thu panel ETA mới trên Hosting/Cloud | API/UI đã tích hợp và QA local đạt. Hosting có bundle ETA mới ngày 30/11, còn kiểm với tài khoản và xác minh revision API | Chưa có bằng chứng cho checkpoint ETA Cloud | Tuần 11: TV5 triển khai và ghi nguồn, TV6 kiểm GPS mới/cũ/thiếu, trạng thái kết thúc và quyền chéo. [Kết quả QA](tv6/week-10.md) |
| 23/11/2026 | Phân quyền | Chưa chạy trên Cloud ca Customer khác và tài xế khác sau gán lại mở đơn (AC10, 403) | Tài khoản thứ hai đăng nhập được mới có ngày 23/11 | Chưa có bằng chứng Cloud cho ranh giới quyền giữa hai Customer, hai Driver | Tuần 11 (TV6), cùng QA phân quyền chéo |
| 23/11/2026 | Triển khai frontend | Còn xác nhận giới hạn domain cho key basemap CARTO | Key mới đã chạy trên Hosting 23/11. Ngày 30/11, người thao tác xác nhận đã xóa hai API Access Token CARTO cũ `eyJh…` từng nằm trong bundle | Key basemap có thể bị dùng ngoài domain dự kiến nếu chưa giới hạn | Tuần 11 (TV5) |
| 23/11/2026 | Worker/Cloud | Chưa xác nhận Worker có quyền publish lên `gps-events-dlq` | Code PR #57 đã deploy | Lỗi vĩnh viễn bị NACK tới hết 5 lần rồi mới vào DLQ, tốn lượt thử | Tuần 11 (TV5) |
| 18/11/2026 | Tracking/NF04 | Chưa đo LT04 đầy đủ trên Cloud | Công cụ, hook stress, HTTP smoke và browser local đã có; chờ cửa sổ đo với TV4/TV5 | Không biết p95/đủ offered load khi 500 poller dùng API/SQL thật | Hai lượt 5s/10s, mỗi lượt 10 phút; lưu config/revision, raw JSON và stale/null trong tải; TV6 đối chiếu NFR |
| 18/11/2026 | Worker/Cloud | Chưa đủ deployment record và kiểm chi phí cho cấu hình chạy nền ổn định | Người dùng báo đã cấu hình lại và GPS mới đã tới Customer/Admin; chưa đọc lại revision/config đầy đủ | Không suy rộng ca kiểm sang vận hành liên tục hoặc NF11; 9 bản gốc DLQ trước đó chưa xác minh dọn | TV5/TV2 ghi billing/CPU/min/max, revision/source và chi phí thực; dọn bản DLQ đã xác minh theo quy trình nhóm |
| 30/11/2026 | Triển khai | Chưa đủ nghiệm thu rollback và restore SQL | Có bằng chứng đổi traffic API ngày 01/12 trong [biên bản](evidence/api-rollback-2026-12-01.md), còn thiếu smoke nghiệp vụ sau rollback và chưa restore SQL | Chưa chứng minh luồng nghiệp vụ hoạt động sau khôi phục | Tuần 11 (TV5), cùng TV6 kiểm sau phục hồi |
| 14/11/2026 | Cloud | Subscription thử nghiệm tuần 4 `int3326e_subcription` | Người thực hiện xác nhận đã xóa topic thử nghiệm `int3326e_pubsub` trên GCP. Trạng thái subscription cần xác nhận riêng | Còn tài nguyên thử nghiệm nếu subscription vẫn tồn tại | Khi TV5 dọn GCP |
| 14/11/2026 | Test | Test PostgreSQL thật bị bỏ qua khi thiếu biến môi trường, `npm run check` vẫn báo đạt | Không có DB trong máy mọi người | Lỗi SQL thật không bị phát hiện | Khi có CI với service PostgreSQL |

## Tự động phân công — 04/12/2026

- Chưa kiểm trên Hosting với quyền vị trí thật và kết nối chập chờn sau khi đưa ba chế độ vào cổng Driver. Nếu thiếu GPS hoặc lease, điều phối tự động tiếp tục chờ tài xế đủ điều kiện. [Bàn giao](features/auto-dispatch.md).
- Chưa nghiệm thu nhiều connection trên PostgreSQL native, đo tải scanner hoặc Cloud Run scheduler/CPU. PGlite tuần tự không chứng minh khóa giữa instance. TV5/QA cần kiểm trước khi bật production.
- Mỗi cặp đơn/tài xế đã từ chối hoặc hết hạn không được mời lại tự động; nếu chỉ có một người thì đơn chờ Admin xử lý. Chính sách cooldown/re-offer để sau.

## Duyệt ảnh và minh chứng Driver — 04/12/2026

- Ảnh riêng tư đang lưu bytea có giới hạn mỗi ảnh, chưa có retention, rate limit
  số lần gửi ảnh hoặc tự dọn ảnh chờ bị thay. Có nguy cơ tăng dung lượng/chi phí
  DB; trước khi mở rộng production cần chốt thời gian lưu, hạn mức và cân nhắc
  private object storage. Không tự xóa bằng chứng đang gắn báo cáo.
- Camera UI không chứng minh người chụp hoặc nguồn ảnh của HTTP upload. Admin
  phải đối chiếu/liên hệ xác minh; không dùng ảnh hoặc báo cáo làm kết luận tự động.
- Chưa thử nhiều connection/instance với PostgreSQL native, camera vật lý hay
  Firebase disable/revoke/IAM thật. PGlite tuần tự và Firebase fixture chỉ chứng
  minh luồng local. Cần QA/TV5 kiểm trước khi bật flag Cloud.
- Khi còn khóa SQL chưa đồng bộ Firebase, tắt `DRIVER_TRUST_ENABLED` sẽ bỏ guard
  SQL. Giữ flag bật và khắc phục quyền/đồng bộ; không dùng tắt flag như rollback
  thông thường trong trạng thái này. Xem [bàn giao](features/driver-trust.md).
## Báo giá/Google — 04/12/2026

- Chưa cấu hình key/quota hoặc nghiệm thu Google thật/Cloud. Thiếu server key
  thì không có báo giá; thiếu browser key thì không có bản đồ. TV5 cần rollout
  migration 009, quyền SQL và key trước API/web mới. [Bàn giao](features/shipment-pricing.md).
- Chưa có tác vụ dọn báo giá hết hạn chưa xác nhận; chúng chứa nội dung đơn nháp.
  Cần chốt thời gian lưu và job dọn trước vận hành lâu dài; không xóa bản đã xác nhận
  vì đang là bằng chứng cước của đơn. Dữ liệu có thể tăng và giữ nháp quá lâu.
- Giới hạn Routes trong SQL không kiểm soát tổng Maps/Geocoding trên billing account.
  Cần quota và theo dõi usage Google Cloud, kiểm chính sách lưu dữ liệu của dịch vụ.
- Chưa triển khai thanh toán, ví, đối soát hay chuyển tiền; 20/80 chỉ là phân bổ
  cước đã chốt, không được dùng để thông báo đã trả tiền cho Driver.
