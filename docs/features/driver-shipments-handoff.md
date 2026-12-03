# Bàn giao TV4 — danh sách đơn và nhận/giao

Trên thanh đầu trang Driver, biểu tượng hộp dẫn đến danh sách đơn và biểu tượng
ghim dẫn đến phần GPS. Bấm ảnh đại diện để mở menu tài khoản với lựa chọn
giao diện và nút **Đăng xuất**. Ảnh lấy từ hồ sơ Firebase của tài xế. Khi chưa
có ảnh HTTPS hoặc ảnh tải lỗi, nút hiển thị chữ cái và màu theo tài khoản.

Logo chữ **ParcelFlow** trên thanh đầu trang đổi màu theo chế độ sáng hoặc tối.
Nhãn **CỔNG TÀI XẾ** nằm ngay dưới logo và căn theo mép trái của chữ ParcelFlow.
Trên màn hình hẹp, các nút trên thanh công cụ xuống hàng khi cần thêm chỗ.

Từ 03/12/2026, thanh đầu trang dùng biểu tượng hộp để đến danh sách đơn,
ghim để đến phần GPS, bảng màu để đổi giao diện và cửa có mũi tên để đăng xuất.

Thanh đầu trang dùng ghim để bật hoặc tắt chia sẻ GPS, bảng màu để đổi giao
diện và cửa có mũi tên để đăng xuất. Danh sách **Đơn được phân công** nằm trong
nội dung trang tổng quan. Nút ghim có trên tổng quan và chi tiết đơn, hiển thị
khóa khi còn đơn đang giao.
Thông báo lỗi GPS và nút thử lại hiện bên dưới thanh đầu trang khi cần.
Bộ chọn dùng màn hình cho **Hệ thống**, mặt trời cho **Express · Sáng** và
mặt trăng cho **Midnight · Tối**, có dấu tích ở lựa chọn hiện tại. Các nút có
nhãn khi rê chuột và khi dùng trình đọc màn hình. Có thể mở bộ chọn bằng
Enter, dùng Tab để đến từng lựa chọn và Escape để đóng.

Giao diện mặc định theo **Hệ thống**. Tài xế có thể chọn **Express · Sáng**
hoặc **Midnight · Tối**. Trình duyệt lưu lựa chọn và menu đánh dấu chế độ hiện
tại. Dùng Enter để mở menu, Tab để đến từng nút và Escape để đóng.

Trong môi trường local, xem tại `/driver` sau khi đăng nhập bằng tài khoản
Driver. Bộ kiểm tra trình duyệt bên dưới tạo phiên và đơn giả lập để kiểm
giao diện mà không cần cấu hình Cloud.

Ngày 08/11/2026. Nhánh `feature/driver-shipments` tạo từ
`origin/develop@cbec8fb93765fb12e78b01fac3f09778e7ed94de` sau fetch.
Working tree đầu lượt sạch. Các kết quả bên dưới được thu trước commit.
Sau bàn giao, người dùng cho phép commit/push và merge trực tiếp vào develop,
không cần PR. Không deploy; nghiệm thu backend thật và GPS Cloud vẫn còn mở.
Phạm vi do người dùng yêu cầu trực tiếp; [spec, D1–D5](driver-gps/spec.md),
[plan](driver-gps/plan.md), [checklist](driver-gps/checklist.md)
và [tasks W709–W713](driver-gps/tasks.md) bổ sung bộ TV4 hiện có.

## Tìm đơn được phân công

## Thỏ Giao Hàng

- Mở `/driver` để xem lời chào theo giờ thiết bị. Từ 18:00 đến trước 05:00,
  Thỏ đứng dưới đèn đường. Ban ngày, Thỏ chạy xe khi có đơn đang giao và
  vẫy tay ở điểm lấy hàng trong các trạng thái còn lại.
- Lời chào dùng chung lượt đọc tất cả đơn đang giao và chờ lấy với **Việc hôm
  nay**. Dữ liệu làm mới khi quay lại tab, có mạng trở lại hoặc bấm **Làm mới
  danh sách**. Khi đang giao, Thỏ nhắc “Đi đường an toàn nhé bạn!”.
- Thỏ xuất hiện trong thông báo đơn mới của cổng Driver. Tài xế có thể mở đơn
  hoặc đánh dấu đã xem ngay tại thông báo. Cảnh chuyển động nhẹ khi xuất hiện
  và đứng yên nếu thiết bị bật giảm chuyển động.

## Tìm đơn theo mã vận đơn

Trong **Đơn được phân công**, nhập mã vận đơn đầy đủ hoặc một phần địa chỉ
lấy hàng, địa chỉ giao hàng hay tên người nhận, rồi bấm **Tìm đơn** hoặc Enter.
Có thể gõ có dấu hoặc không dấu, ví dụ `duong so 7` cho `Đường Số 7`. Hệ thống
tìm trên toàn bộ đơn được giao cho tài xế và áp dụng bộ lọc trạng thái đang
chọn. Dùng **Trang tiếp** để xem thêm kết quả hoặc **Xóa tìm kiếm** để quay về
trang đầu của danh sách với bộ lọc trạng thái hiện tại.

Trong mỗi tab **Đơn hàng**, dán hoặc nhập mã đầy đủ rồi bấm **Tìm đơn**
hoặc Enter. Hệ thống bỏ khoảng trắng ở hai đầu, đổi chữ thường thành chữ hoa
và tìm qua API trên toàn bộ đơn được gán cho tài xế. Nếu đang lọc trạng thái,
đơn cũng phải khớp trạng thái đã chọn. Bấm **Xem đơn** để mở chi tiết hoặc
**Xóa tìm kiếm** để quay về danh sách ở trang đầu và giữ bộ lọc trạng thái.

## Đã làm

- `/driver`: danh sách đơn từ API hiện có, lọc trạng thái và phân trang cursor,
  loading/rỗng/lỗi/thử đọc lại. Scope do backend lấy từ phiên Driver; Firebase UID
  không bị dùng làm business driverId trong query hoặc để tự lọc kết quả.
- `/driver/shipments/:id`: trạng thái, địa chỉ lấy/giao, thông tin người nhận,
  ghi chú và history từ Detail. Tái sử dụng StatusBadge/ShipmentLifecycleDetails.
- ASSIGNED: xem lại rồi xác nhận đã lấy hàng. PICKED_UP: ghi chú tùy chọn tối đa
  255 Unicode code point, xem lại rồi xác nhận giao. Có hủy và khóa gửi lặp.
- Adapter theo OpenAPI: POST pickup không body; POST deliver chỉ có ghi chú tùy
  chọn; Bearer từ client chung, không actor/role/idempotency field trong body.
  Chỉ HTTP 200 với đúng shipment ID và trạng thái đích được xác nhận thành công.
- Không tự retry POST. Thành công hoặc kết quả chưa rõ đều đọc lại Detail;
  GET không được gọi là bằng chứng POST thành công. Đọc lỗi khóa thao tác;
  chỉ giữ snapshot POST đã được xác nhận. Mất quyền 401/403/404 xóa cả snapshot
  đã xác nhận, tránh giữ thông tin liên hệ sau phân công lại. Ý định cũ bị xóa.
- Rời route/đổi tài khoản/đăng xuất hủy request và bỏ response muộn. GPS/Auth
  hiện có được giữ; không sửa backend, schema, dependency hoặc contract.

## Chỉ đường đến điểm lấy

- Khi đơn vừa được phân công (`ASSIGNED`), mở chi tiết đơn và bấm **Chỉ đường
  đến điểm lấy**. Google Maps mở riêng với tọa độ điểm lấy của đơn. Maps dùng
  vị trí hiện tại của thiết bị nếu có hoặc cho tài xế chọn điểm xuất phát.
- Nút dùng liên kết Maps URLs và không cần khóa Maps Embed. Bấm nút không xác
  nhận lấy hàng hoặc bật chia sẻ GPS trong ParcelFlow.

## Phản hồi đề nghị phân công

- **Đơn được gán** hiển thị điểm lấy, điểm giao và đồng hồ đếm ngược theo giờ
  máy chủ. **Chấp nhận** đưa đơn sang **Đơn đang xử lý** và mở quyền lấy hàng.
  **Từ chối** kết thúc đề nghị. Máy chủ cũng kết thúc quyền phản hồi sau 30
  giây, kể cả khi Driver đóng trang.
- **Đơn đang xử lý** gồm đơn chờ lấy và đang giao. **Lịch sử** liệt kê đơn đã
  kết thúc và các lượt gán đã từ chối, hết thời gian hoặc bị hủy.
- Thông báo đề nghị mới xuất hiện trên các trang Driver. Liên kết mở đúng mã
  vận đơn trong **Đơn được gán**. Trang đang mở kiểm tra đề nghị mới mỗi 3
  giây và đọc lại khi quay lại trình duyệt hoặc kết nối phục hồi.

## Chọn lý do giao thất bại

Trong chi tiết đơn **Đang giao**, bấm **Báo giao thất bại** rồi chọn
**Không liên lạc được**, **Sai địa chỉ** hoặc **Người nhận từ chối**. Chọn
**Lý do khác** để nhập nội dung từ 5 đến 500 ký tự. Bấm **Xem lại báo cáo**
để kiểm tra lý do, sau đó bấm **Xác nhận giao thất bại** để gửi.

**Hủy xác nhận** quay lại form với lý do đã chọn. **Hủy báo cáo** bỏ lựa chọn
và nội dung đã nhập.

## Việc hôm nay

- Mở `/driver` để xem **Đang giao** và **Chờ lấy hàng** ở đầu phần đơn được
  phân công. Mục này lấy tất cả trang của hai trạng thái từ API02 theo phiên
  Driver, kể cả đơn còn mở từ ngày trước.
- Trong mỗi nhóm, đơn có hạn giao sớm hơn nằm trên. Đơn chưa có hạn xếp cuối.
  Nhãn **Quá hạn** phản ánh cờ `isLate` từ lần đọc API. Mỗi dòng hiển thị địa
  chỉ của điểm tiếp theo và mở chi tiết qua **Tiếp tục giao** hoặc **Xem đơn lấy hàng**.
- **Làm mới danh sách** tải lại cả hai phần. Bộ lọc trạng thái và phân trang
  áp dụng cho danh sách phía dưới, nơi tài xế cũng xem được đơn đã kết thúc.

## Xem đường đến điểm giao

- Khi đơn đang giao (`PICKED_UP`), tài xế bấm **Xem đường đến điểm giao** để
  mở tuyến Google Maps ngay trong chi tiết đơn. Điểm xuất phát là mẫu GPS đã
  kiểm tra của phiên hiện tại, tối đa 30 giây tuổi. Điểm đến lấy từ tọa độ giao
  của đơn. Nếu chưa có mẫu mới, màn hình hướng dẫn kiểm tra mục chia sẻ vị trí.
- Tuyến giữ điểm xuất phát lúc mở. Ẩn và mở lại để lấy điểm xuất phát mới.
  ParcelFlow tiếp tục lấy và gửi GPS theo phiên đang giao khi trang còn hiển
  thị. Khung bản đồ chỉ gửi tọa độ hai đầu tuyến cho Google khi tài xế mở.
- Cần [cấu hình Maps Embed API](deploy.md#frontend-firebase-hosting) để hiện nút.

## Gọi người nhận

- Trong chi tiết đơn đang giao (`PICKED_UP`), bấm **Gọi người nhận** cạnh số
  điện thoại để mở trình gọi của thiết bị với số trên đơn.

## Kiểm chứng

| Kiểm tra | Kết quả | Mức bằng chứng |
| --- | --- | --- |
| Toàn bộ frontend | 493/493, 36 file, exit 0 | jsdom/API mock, gồm 31 test bổ sung |
| Shipment integration | 10/10, exit 0 | UI → Nest HTTP → PGlite SQL; Firebase fixture, không phải Cloud |
| `npm.cmd run lint:web` | Exit 0 | ESLint |
| `npm.cmd run build:web` | Exit 0 | TypeScript + Vite; chưa deploy |
| Microsoft Edge 157.0.4341.42 | 39/39, exit 0 | Browser local, Auth/API mock; gồm 26 kịch bản GPS cũ |
| 320/390/1440 px | Không tràn ngang | Đã kiểm tra ảnh danh sách/chi tiết màn 320 và xác nhận giao |
| `git diff --check` | Exit 0 | Diff code/docs |

[Báo cáo browser](../evidence/driver-shipments/report.json) có source SHA-256,
base SHA và trạng thái chưa commit. Các hash source đã đối chiếu khớp.
Không có runtime error hoặc HTTP request ngoài origin thử. Ảnh tiêu biểu:
[danh sách 320 px](../evidence/driver-shipments/shipments-320.png),
[chi tiết 320 px](../evidence/driver-shipments/shipment-detail-320.png),
[xác nhận giao](../evidence/driver-shipments/delivery-confirmation.png).

Integration kiểm tra hai đơn gán hai Driver: mỗi Driver chỉ thấy đúng đơn;
Detail đọc đúng SQL/history; phân công lại làm Driver cũ mất quyền và UI xóa
thông tin đơn. POST pickup thật trả 404 vì base chưa có handler; UI chỉ đọc lại,
không báo đã lấy hàng và SQL vẫn ASSIGNED. Đây là bằng chứng xử lý thiếu API,
không phải bằng chứng nghiệp vụ pickup/deliver đã thành công.

Review/converge cuối đối chiếu D1–D5: không còn thiếu sót bắt buộc local.
Trong implement, test hồi quy từng FAIL vì còn giữ liên hệ sau GET 403 dù POST
đã thành công; đã sửa xóa snapshot khi mất quyền và suite frontend đạt như trên.
W713 và W707 còn mở; không dùng checklist yêu cầu để thay bằng chứng thực thi.

## Còn phụ thuộc

- TV1 cung cấp handler pickup/deliver đúng OpenAPI, quyền Driver được gán,
  transaction/history/notification, idempotency tự nhiên và bàn giao test SQL.
- TV5/TV6 bàn giao revision/config và tài khoản Driver thật có linkage. TV4
  chạy lại list → pickup → deliver, đối chiếu Detail/history và dữ liệu SQL.
- GPS Cloud W707 vẫn cần TV2/5/6 đối chiếu API → Pub/Sub → Worker → SQL.
  Lượt này không thao tác Cloud hoặc gửi dữ liệu thật.

## Chạy lại

Từ gốc repo, Node >=22.12 và dependency đã cài theo lockfile:

```powershell
npm.cmd run test --workspace=@parcelflow/web
npm.cmd run test:integration --workspace=@parcelflow/web
npm.cmd run lint:web
npm.cmd run build:web
$env:DRIVER_REVIEW_PLAYWRIGHT = 'C:\Users\_____\.cache\codex-runtimes\codex-primary-runtime\dependencies\node\node_modules\playwright'
$env:DRIVER_REVIEW_OUTPUT = 'Z:\INT3326E\.vitest\driver-shipments-review'
node --experimental-strip-types apps/web/scripts/verify-driver-dashboard.mjs
git diff --check
```

Harness dùng Edge headless, loopback 127.0.0.1:5179, fixture Auth/API riêng;
không truy cập phiên trình duyệt của người dùng. Harness vẫn có cảnh báo
MODULE_TYPELESS_PACKAGE_JSON của shared GPS type; exit 0. Dùng `npm.cmd` khi
PowerShell chặn npm.ps1; không cần thay ExecutionPolicy. Mở ứng dụng thật bằng
`npm.cmd run dev:web`, cấu hình Firebase/API như hướng dẫn frontend hiện có;
không có mock hoặc tài khoản demo được thêm vào runtime app.
