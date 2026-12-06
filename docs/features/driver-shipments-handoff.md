# Bàn giao TV4 — danh sách đơn và nhận/giao

Cổng Driver dùng giao diện sáng. Năm mục theo thứ tự là
**Lịch sử**, **Đơn mới**, **Trang chủ**, **Bản đồ** và **Cài đặt**. Lịch sử nằm
trên cùng của thanh bên trái trên desktop và ngoài cùng bên trái của thanh
điều hướng điện thoại. Điện thoại có thanh đầu trang phía trên cùng (chứa
logo ParcelFlow và nút chia sẻ GPS), thanh điều hướng ở đáy màn hình và hỗ trợ
vuốt ngang trong nội dung tổng quan. Cử chỉ bắt đầu trong vùng bản đồ được dành cho
bản đồ. Trang chủ chứa đơn đang xử lý. **Đơn mới** hiển thị thẻ thống kê
số đơn **Chờ phản hồi** ngay dưới tiêu đề (cập nhật ngay sau khi tài xế phản
hồi đề nghị) và chấm đỏ kèm tổng số đơn chờ phản hồi.
Chấm đỏ tiếp tục hiển thị sau khi tài xế đánh dấu đã xem thông báo và ẩn
khi hết đơn chờ phản hồi.

Mở **Cài đặt → Chế độ nhận đơn** để chọn **Tự động**, **Xác nhận** hoặc
**Tạm dừng**. Khi chọn **Xác nhận**, tài xế có 30 giây để phản hồi đề nghị.
[Điều kiện tham gia điều phối](auto-dispatch.md#api-driver-và-chế-độ-sẵn-sàng).

**Cài đặt** hiển thị thông tin hồ sơ tài xế (họ và tên, số điện thoại chỉ đọc từ
`GET /v1/drivers/me`, email đăng nhập, ngày tham gia), chế độ nhận đơn, ảnh đại
diện, bảo mật tài khoản và **Đăng xuất**. Dùng **Đổi ảnh đại diện** để chọn ảnh
JPG, PNG hoặc WebP tối đa 2 MiB khi quy trình duyệt ảnh tắt. Ảnh được lưu và hiển
thị lại sau khi đăng nhập. Khi thiếu ảnh đã lưu, giao diện dùng ảnh HTTPS của
Firebase hoặc chữ cái và màu theo tài khoản.

Khi triển khai, áp dụng một lần SQL `005-driver-avatars.sql` và cấp cho tài
khoản cơ sở dữ liệu của API quyền `SELECT`, `INSERT`, `UPDATE` trên bảng
`driver_avatars`. [Hướng dẫn SQL](../../packages/database/README.md).

Nút GPS nằm ở cuối thanh bên trái trên desktop và góc trên phải của thanh đầu
trang điện thoại, truy cập được cả từ chi tiết đơn. Các mục điều hướng hoạt
động bằng chạm, chuột và bàn phím. Logo ParcelFlow và nhãn CỔNG TÀI XẾ hiển
thị trên thanh bên desktop và thanh đầu trang điện thoại.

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

## Bản đồ điểm dừng

Mở **Bản đồ** giữa **Trang chủ** và **Cài đặt**. Mỗi đơn đang xử lý có một ghim.
Đơn **Chờ lấy** ghim điểm lấy hàng, đơn **Đang giao** ghim điểm giao. Bản đồ
hiện toàn bộ ghim khi mở và chọn sẵn đơn đang giao có hạn sớm nhất nếu có,
sau đó ưu tiên đơn chờ lấy theo hạn. Danh sách tự tải lại khi quay lại tab
trình duyệt và mỗi 30 giây khi trang hiển thị.

Chạm ghim hoặc chọn một hàng trong **Điểm dừng** để xem địa chỉ, mã đơn và
trạng thái. **Chỉ đường** vẽ tuyến xe máy và hiện quãng đường, thời gian ước
tính. Nếu chưa có GPS mới hoặc tuyến chưa tải được, vẫn xem được ghim và địa
chỉ. **Xem chi tiết** mở luồng lấy hoặc giao hàng của đơn. **Về bản đồ** mở
lại điểm dừng đó nếu đơn còn đang xử lý.

Cổng Driver dùng nền OpenFreeMap và API chỉ đường VIETMAP hiện có. Chỉ tính
tuyến khi tài xế yêu cầu. [Bàn giao bản đồ và cấu hình](vietnam-maps.md).

## Bảo mật tài khoản

Mở **Cài đặt → Bảo mật tài khoản** với tài khoản tài xế dùng email và mật khẩu.

- **Đổi email**. Nhập mật khẩu hiện tại và địa chỉ mới, rồi chọn **Gửi xác nhận**.
  Mở liên kết Firebase gửi đến địa chỉ mới để hoàn tất. Sau đó đăng nhập lại
  bằng địa chỉ mới. Mã tài khoản và các đơn đã gán vẫn gắn với cùng Firebase UID.
- **Đổi mật khẩu**. Nhập mật khẩu hiện tại, gõ mật khẩu mới hai lần, rồi chọn
  **Lưu mật khẩu**. Dùng mật khẩu mới cho lần đăng nhập tiếp theo.

Đặt `DRIVER_REVIEW_FILTER` thành `Profile security dialogs` khi chạy harness
Edge ở cuối tài liệu để kiểm riêng hai hộp thoại trên điện thoại và desktop.

## Lời chào Trang chủ

Cập nhật 06/12/2026: giữ lời chào trong bố cục hiện tại; tên là email hoặc
mã tài khoản được thay bằng “bạn”. Đã kiểm các mốc 05:00, 12:00, 14:00 và
18:00 bằng test local. Bản tích hợp chưa nghiệm thu trên Cloud.

Mở `/driver` để xem dòng “Chào buổi …, tên” phía trên tiêu đề **Đơn đang xử
lý**, ngay bên dưới là hai thẻ thống kê số đơn **Đang giao** và **Chờ lấy hàng**
(bấm vào từng thẻ để lọc nhanh hoặc bỏ lọc danh sách). Lời chào theo giờ thiết
bị, dùng “sáng” từ 05:00, “trưa” từ 12:00, “chiều” từ 14:00 và “tối” từ 18:00. Khi tài khoản chưa
có tên, lời chào dùng “bạn”. Xem các đơn đang giao và chờ lấy trong **Đơn đang
xử lý**.

## Tìm đơn được phân công

Trang chủ, Đơn mới và Lịch sử tự động lọc theo từ khóa khi gõ (debounce
300 ms, hỗ trợ nhấn Enter để tìm ngay và nút `×` xóa tìm kiếm) theo một phần mã
vận đơn, địa chỉ lấy/giao hoặc tên người nhận, có dấu hoặc không dấu. Thanh
công cụ trên Trang chủ và Lịch sử gồm ô tìm kiếm và nút làm mới. Lịch sử
có hai thẻ **Giao thành công** và **Giao thất bại** ngay dưới tiêu đề. Số trên
thẻ tính theo toàn bộ đơn đã kết thúc của tài xế, kể cả khi tìm kiếm hoặc
chuyển trang. Với máy chủ chưa có API thống kê, web đọc các trang của từng
trạng thái để tính tổng. Bấm thẻ để lọc **Đơn đã kết thúc**, bấm lại để bỏ lọc.
**Lượt gán đã kết thúc** lọc theo ô tìm kiếm. Đổi từ
khóa, trạng thái hoặc tab đưa danh sách về trang đầu. **Xóa tìm kiếm** giữ bộ
lọc trạng thái; thông báo đề nghị mới vẫn mở đúng tab Đơn mới và lọc theo mã.
Lịch sử đề nghị phân biệt từ chối, hết hạn và hủy.
Tab Đơn đang xử lý và trang Lịch sử đơn hàng tìm theo mã đầy đủ hoặc một phần địa chỉ
lấy/giao, tên người nhận, có dấu hoặc không dấu. Kết quả chỉ thuộc tài xế,
khớp bộ lọc trạng thái và tab đang xem, có phân trang. Đổi từ khóa/tab phải
đặt lại cursor. Dùng Trang tiếp hoặc Xóa tìm kiếm để quay về trang đầu.
Tab Đơn chờ xử lý tìm đề nghị bằng mã vận đơn đầy đủ. Thông báo đề nghị mới
mở đúng tab và mã. Lịch sử đề nghị phân biệt từ chối, hết hạn và hủy.
Việc hôm nay và Thỏ dùng chung danh sách đang giao/chờ lấy, đọc đủ các trang;
đổi tab không làm mất hoặc tạo lại luồng đọc chung này.

## Đã làm

- `/driver`: danh sách đơn từ API hiện có, lọc trạng thái và phân trang,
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
  đến điểm lấy** để xem tuyến xe máy VIETMAP ngay trên trang. Điểm đến là tọa độ
  lấy hàng của đơn. Nếu phiên GPS có mẫu mới, app dùng mẫu đó làm điểm xuất phát
  và tiếp tục gửi GPS cho các đơn đang giao trong khi tuyến mở.
- Khi chưa có mẫu GPS mới, app xin vị trí một lần để dựng tuyến. Nếu trình
  duyệt từ chối, cho phép định vị rồi bấm lại. Thao tác chỉ đường không bật chia
  sẻ GPS hoặc xác nhận lấy hàng. Ẩn và mở lại tuyến để lấy điểm xuất phát mới.
- API lấy điểm đến từ đơn và tính tuyến qua VIETMAP.
  [Cấu hình bản đồ](vietnam-maps.md#cấu-hình-local).

## Phản hồi đề nghị phân công

- Nút **Chế độ nhận đơn** cạnh GPS mở menu **Tự động nhận**, **Hỏi trước khi
  nhận** và **Tạm ngừng nhận**. Dấu tích đánh dấu lựa chọn đã lưu. Tắt GPS giữ
  chế độ đã chọn và thông báo dừng chia sẻ cho hệ thống điều phối. Bật GPS lại
  dùng chế độ đã lưu khi API nhận được mẫu vị trí.
- **Tạm ngừng nhận** dừng điều phối tự động cho tài xế. Các đơn đã nhận vẫn
  tiếp tục và Admin vẫn có thể gửi đề nghị thủ công.
- **Đơn được gán** hiển thị điểm lấy, điểm giao và đồng hồ đếm ngược theo giờ
- **Đơn chờ xử lý** hiển thị điểm lấy, điểm giao và đồng hồ đếm ngược theo giờ
  máy chủ. **Chấp nhận** đưa đơn sang **Đơn đang xử lý** và mở quyền lấy hàng.
- **Đơn mới** hiển thị điểm lấy, điểm giao và đồng hồ đếm ngược theo giờ
  máy chủ. Thẻ tím **Chờ phản hồi** hiển thị tổng số đơn đang chờ và nhãn
  **Cần xác nhận** khi có đơn. **Chấp nhận** đưa đơn vào danh sách tại
  **Trang chủ** và mở quyền lấy hàng.
  **Từ chối** kết thúc đề nghị. Máy chủ cũng kết thúc quyền phản hồi sau 30
  giây, kể cả khi Driver đóng trang.
- **Trang chủ** gồm đơn chờ lấy và đang giao. Tab **Lịch sử**
  liệt kê đơn đã kết thúc và các lượt gán đã từ chối, hết thời gian hoặc bị hủy.
- Thông báo đề nghị mới xuất hiện trên các trang Driver. Liên kết mở đúng mã
  vận đơn trong **Đơn mới**. Trang đang mở kiểm tra đề nghị mới mỗi 3
- **Đơn đang xử lý** gồm đơn chờ lấy và đang giao.
- Thông báo đề nghị mới xuất hiện trên các trang Driver. Liên kết mở đúng mã
  vận đơn trong **Đơn chờ xử lý**. Trang đang mở kiểm tra đề nghị mới mỗi 3
  giây và đọc lại khi quay lại trình duyệt hoặc kết nối phục hồi.

## Lịch sử đơn hàng

- Bấm ảnh đại diện → **Lịch sử đơn hàng** để mở `/driver/history`. Trang liệt kê
  đơn giao thành công hoặc thất bại và các lượt gán đã từ chối, hết hạn hoặc bị hủy.
- Dùng bộ lọc trạng thái, tìm kiếm hoặc phân trang để xem đơn đã kết thúc.
  **Về tổng quan** mở lại hai tab **Đơn đang xử lý** và **Đơn chờ xử lý**.
- Đường dẫn cũ `/driver?view=history` tự chuyển đến trang lịch sử.

## Chọn lý do giao thất bại

Trong chi tiết đơn **Đang giao**, bấm **Báo giao thất bại** rồi chọn
**Không liên lạc được**, **Sai địa chỉ** hoặc **Người nhận từ chối**. Chọn
**Lý do khác** để nhập nội dung từ 5 đến 500 ký tự. Bấm **Xem lại báo cáo**
để kiểm tra lý do, sau đó bấm **Xác nhận giao thất bại** để gửi.

**Hủy xác nhận** quay lại form với lý do đã chọn. **Hủy báo cáo** bỏ lựa chọn
và nội dung đã nhập.

## Đơn đang xử lý

- Trang chủ có một danh sách gồm đơn đang giao và chờ lấy, kể cả đơn còn mở
  từ ngày trước. Tìm kiếm và lọc trạng thái áp dụng ngay trên danh sách này.
  Giao diện đọc hết các trang khớp từ API02 trước khi sắp xếp và hiển thị
  tối đa 20 đơn mỗi trang.
- Đơn đang giao đứng trước đơn chờ lấy. Trong từng trạng thái, hạn giao sớm
  đứng trước, đơn thiếu hạn giao xếp cuối. Nhãn **Quá hạn** theo cờ `isLate`
  từ API. Bấm **Tiếp tục giao** hoặc **Xem đơn lấy hàng** để mở chi tiết.
- **Trang chủ**, **Đơn mới** và **Lịch sử** dùng chung
  `DriverOrderCard`. Thẻ chiếm toàn chiều rộng danh sách và xếp nội dung dọc
  ở màn hình từ 640 px trở xuống.
  - **Trang chủ** hiển thị dải tiêu đề hồng nhạt, hành trình lấy/giao,
    **Người nhận** và nút **Tiếp tục giao** hoặc **Xem đơn lấy hàng**.
  - **Đơn mới** hiển thị hành trình, cước thu gọn, đồng hồ đếm ngược
    và hai nút **Chấp nhận** / **Từ chối**.
  - **Lịch sử** hiển thị người nhận, hạn giao và nút **Xem đơn**.
    Lượt gán đã kết thúc hiển thị mã đơn, trạng thái và thời điểm xử lý.
- Thẻ hiển thị `...` cho giá trị trống. Địa chỉ và tên dài được rút gọn trên
  thẻ, có thể đọc đầy đủ trong chi tiết đơn.
- Chi tiết đơn đặt tuyến lấy/giao và số điện thoại ở đầu trang. Nút chỉ đường
  nằm ngay dưới địa chỉ tương ứng. Khi đơn còn
  xử lý, tài xế thấy thao tác xác nhận tương ứng và ảnh minh chứng nếu được
  yêu cầu. Chi tiết tính cước có thể mở rộng. Lịch sử trạng thái mặc định
  mở khi đơn đã kết thúc.
- Mở `/driver` để xem **Đang giao** và **Chờ lấy hàng** ở đầu phần đơn được
  phân công. Mục này lấy tất cả trang của hai trạng thái từ API02 theo phiên
  Driver, kể cả đơn còn mở từ ngày trước.
- Trong mỗi nhóm, đơn có hạn giao sớm hơn nằm trên. Đơn chưa có hạn xếp cuối.
  Nhãn **Quá hạn** phản ánh cờ `isLate` từ lần đọc API. Mỗi dòng hiển thị địa
  chỉ của điểm tiếp theo và mở chi tiết qua **Tiếp tục giao** hoặc **Xem đơn lấy hàng**.
- **Làm mới danh sách** tải lại cả hai phần. Bộ lọc trạng thái và phân trang
  áp dụng cho danh sách đơn đang xử lý phía dưới.

## Xem đường đến điểm giao

- Khi đơn đang giao (`PICKED_UP`), tài xế bấm **Xem đường đến điểm giao** để
  mở tuyến xe máy VIETMAP ngay trong chi tiết đơn. Điểm xuất phát là mẫu GPS đã
  kiểm tra của phiên hiện tại, tối đa 30 giây tuổi. Điểm đến lấy từ tọa độ giao
  của đơn. Nếu chưa có mẫu mới, màn hình hướng dẫn kiểm tra mục chia sẻ vị trí.
- Tuyến giữ điểm xuất phát lúc mở. Ẩn và mở lại để lấy điểm xuất phát mới.
  ParcelFlow tiếp tục lấy và gửi GPS theo phiên đang giao khi trang còn hiển
  thị. API chỉ gửi tọa độ hai đầu tuyến cho VIETMAP khi tài xế mở.
- [Cấu hình bản đồ](vietnam-maps.md#cấu-hình-local).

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
