# Tuần 11 (30/11–06/12/2026)

## Tích hợp lời chào Driver và sửa lỗi ghép nhánh — 06/12/2026

PR #109 dùng lời chào trên bố cục Driver hiện tại: sáng từ 05:00, trưa từ
12:00, chiều từ 14:00, tối từ 18:00 đến trước 05:00. Ưu tiên tên hồ sơ;
khi tên là email hoặc mã tài khoản thì dùng “bạn”.

Menu nhận đơn và phần Cài đặt dùng chung một phiên đồng bộ, tránh gửi hai
lượt cập nhật/gia hạn cho cùng trạng thái GPS. Khi mở chi tiết từ lịch sử,
nút quay lại giữ đúng điểm vào: tab `/driver?view=history` hoặc trang
`/driver/history`.

Kiểm local: `npm run check` đạt; Worker 201, e2e 2, API 865, web 958 test
đạt, tổng 2.026; 137 ca cần DB thật/emulator được bỏ qua. Có kiểm các mốc
đổi buổi, tên tài khoản, cập nhật GPS khi yêu cầu đang chờ và hai đường quay
về lịch sử. Chưa chạy lại Edge hoặc nghiệm thu bản tích hợp này trên Cloud.

## Sửa đăng nhập Driver với API cũ — 04/12

API Cloud đang cấu hình cho web local trả `404 RESOURCE_NOT_FOUND` cho endpoint
phiên Driver và chưa cho phép `X-Driver-Session` qua CORS. Web kiểm lại endpoint
bằng Bearer token khi gặp lỗi mạng ở bước claim, rồi cho vào trang Driver nếu
API xác nhận thiếu endpoint và `/auth/me` đã xác minh tài xế.
48 ca auth đạt local với fixture. `npm run check` local đạt, bỏ qua 137 ca môi
trường riêng. Đã kiểm HTTP/CORS trên API Cloud. Chưa kiểm tài khoản thật hoặc
triển khai bản sửa.

## Hồ sơ tài xế và giao diện tab Cài đặt — 05/12/2026

- Thêm `GET /v1/drivers/me` (`DriverProfileController`, `UsersRepository.findDriverProfile`)
  trả `{id, fullName, email, phone, createdAt}` chỉ đọc từ bảng `users`, giữ
  `/v1/auth/me` độc lập với DB nghiệp vụ.
- Làm mới bố cục hai cột cho tab **Cài đặt** (`DriverProfile.tsx`, `driver.css`):
  hiển thị họ tên, số điện thoại, email, thời gian tham gia cùng ghi chú giải
  thích thông tin do quản trị viên quản lý, cân đối giữa thông tin/bảo mật và
  chế độ nhận đơn/ảnh đại diện/đăng xuất.
- Kiểm local: `npm run lint`, `npm run lint:web`, `npm run typecheck`,
  `npm run typecheck --workspace=@parcelflow/api`, build `worker`/`api`/`web` đạt;
  Worker/e2e `201 + 2` đạt (`8` skipped DB thật), API `865` đạt (`129` skipped DB
  thật/emulator), web `932` đạt (`77` file). Chưa chạy Edge local (thiếu `playwright`)
  và chưa deploy/nghiệm thu Cloud.
  
## Driver chọn chế độ nhận đơn — 04/12

Thêm menu cạnh GPS cho AUTO/CONFIRM/PAUSED, đánh dấu chế độ đã lưu và nối trạng thái chia sẻ GPS với điều phối. Khi GPS tắt trong lúc đang gia hạn, client gửi trạng thái mới ngay sau khi lượt ghi đang chạy kết thúc.
`npm run check` local đạt 1.819 test, bỏ qua 137 ca môi trường riêng.
Kiểm Edge với API giả lập ở 320/390/1440 px sáng/tối, Enter/Escape và tải lại.
PR vào `develop1` theo yêu cầu. Chưa deploy hoặc xác minh Cloud.

## TV4 — Thống kê trong tab Lịch sử tài xế, 05/12

- Hai thẻ **Đang giao** và **Chờ lấy hàng** trên **Trang chủ** có nền chuyển
  màu nhẹ về phía số đếm. Đã kiểm bấm lọc và bố cục trên Edge local ở 320,
  390, 1440 và 1860 px với Auth/API giả lập.

- Hai thẻ **Giao thành công** và **Giao thất bại** lọc mục **Đơn đã kết thúc**.
  Tổng đếm lấy từ `GET /v1/shipments/history-summary` theo tài xế xác thực.
- Khi máy chủ chưa có route thống kê, web đếm đơn của tài xế qua từng trang
  của hai trạng thái. Đã kiểm Edge local với máy chủ giả lập thiếu route.
- Thẻ **Chờ phản hồi** ở tab **Đơn mới** dùng tông tím, đậm hơn khi có đơn
  cần xác nhận. Cách hiển thị số đếm giống Trang chủ.
- Kiểm local 20/20 ca tích hợp UI–Nest HTTP–PGlite (Firebase giả lập), gồm
  phân trang, tìm kiếm và phạm vi tài xế. Đạt 72/72 kịch bản Edge với Auth/API
  giả lập, kiểm hai thẻ Lịch sử ở 320, 390, 1440 và 1860 px và các trạng thái
  của thẻ Đơn mới. `npm run check` đạt local với 1.991 test, 137 ca bỏ qua
  theo môi trường. Chưa nghiệm thu trên Cloud.
- Sau đợt cập nhật Trang chủ và tương thích API cũ, `npm run check` đạt local
  với 2.004 test và 137 ca bỏ qua theo môi trường. Đạt 20/20 ca tích hợp
  và 74/74 kịch bản Edge local, gồm số đếm ở tab Đơn mới.

## Tìm kiếm trên cả 3 tab Driver — 05/12/2026

- Tab **Đơn mới** và phần lượt gán ở **Lịch sử** gọi `POST /v1/driver/dispatch-availability/offers/search`
  khi có từ khóa, cho phép tìm theo một phần mã đơn, địa chỉ lấy/giao và tên người nhận.
- `POST /v1/shipments/search` sửa khớp `trackingCode` từ so khớp toàn chuỗi sang khớp chuỗi con
  (`strpos`), thống nhất trên cả ba tab **Trang chủ**, **Đơn mới** và **Lịch sử**.
- Kiểm local: `npm run lint`, `npm run lint:web`, `npm run typecheck`, `npm run typecheck --workspace=@parcelflow/api`,
  `tsconfig.integration.json`, build `worker`/`api`/`web` đạt; Worker/e2e `201 + 2` đạt (`8` skipped DB thật),
  API `863` đạt (`129` skipped DB thật/emulator), web `922` đạt (`76` file), tích hợp UI/Nest/PGlite
  `shipment-flow.spec.tsx` `19/19` đạt. Chưa deploy hoặc nghiệm thu Cloud.

## TV4 — Bản đồ điểm dừng cho tài xế, 05/12

- Thêm `/driver?view=map` sau **Trang chủ**, dùng danh sách đơn đang xử lý và
  API chỉ đường hiện có. Hỗ trợ chọn ghim, xem tuyến của một đơn và quay lại
  bản đồ từ chi tiết đơn.
- Đã kiểm Edge local với Auth/API giả lập và nền OpenFreeMap thật ở 320, 375,
  390 và 1440 px. Bộ Edge đạt 72/72 kịch bản, gồm cả luồng chỉ đường trong
  chi tiết đơn với fixture VIETMAP đã cập nhật. `npm run check` local đạt
  1.986 test, 137 ca bỏ qua theo môi trường. Cloud và điện thoại thật còn
  chờ nghiệm thu.
  [Hướng dẫn tài xế](../features/driver-shipments-handoff.md#bản-đồ-điểm-dừng).

## Nhận diện tab trình duyệt — 05/12/2026

Đổi tên tab từ `frontend` thành `ParcelFlow`; favicon SVG dùng biểu tượng
kiện hàng của app, nét trắng trên nền cam. Đổi phiên bản URL favicon để
trình duyệt lấy icon mới. Chỉ sửa HTML và SVG, không đổi nghiệp vụ.
Đã kiểm `npm run check`: 1.984 test đạt / 137 skipped, lint/typecheck/build
đạt. Đã phát hành Hosting version `86d8c9af55800d1c`, chỉ thay `/index.html`
và `/favicon.svg`; đối chiếu web public trả title/icon mới đúng nguồn (200).
Backend/Worker và các file bundle nghiệp vụ giữ nguyên.
## TV6 — sửa bảng báo giá Cloud, 05/12/2026

Cloud SQL `int3326esql` đang RUNNABLE; lỗi không phải do instance tắt. Cloud SQL Studio xác nhận database/user `parcelflow`, schema `public` thiếu cả ba bảng của SQL 009. Đã áp dụng migration trong transaction, có giới hạn thời gian chờ khóa; bảng hiện có và dữ liệu đơn/tài khoản không bị sửa. Studio đã kiểm tra có `shipment_quotes`, `shipment_pricing`, `shipment_routing_budget` và quyền của chủ sở hữu. Kết nối SQL đang dùng user `parcelflow`.

Backend trước sửa là `backend-service-00049-wc8`, chưa có key tính tuyến. Đã build image từ develop1@4e335d6, dùng secret VIETMAP và triển khai backend/web đồng bộ sau khi người dùng đồng ý. Revision `backend-service-00050-7zs` nhận 100% traffic. Báo giá production 200: tuyến xe máy 3.971,4 m, cước 25.000đ; hai lượt kiểm tra dùng cùng một báo giá thử, không tạo đơn. Web public khớp bundle build và hỗ trợ nguồn giá VIETMAP; chưa quay full demo. Gate local 1.984 test / 137 skipped, tích hợp 27/27 đạt. Biên bản: [nghiệm thu Cloud](../evidence/pricing-cloud-20261205/report.md).


## Rút gọn điều hướng tài xế, 04/12

- Đổi nhãn và tiêu đề thành **Lịch sử**, **Đơn mới** và **Cài đặt**. Bỏ tiêu
  đề phụ **Đề nghị phân công** trên danh sách đơn chờ phản hồi.
- Đã kiểm 6 kịch bản Edge local với Auth/API giả lập ở 320–1440 px, gồm
  điều hướng, vuốt và thông báo đơn mới. Đạt 48 test Driver và
  `npm run check` local (1.969 đạt, 137 bỏ qua theo môi trường).
- Đổi biểu tượng tab **Cài đặt** thành bánh răng. Đạt 4 kịch bản điều hướng
  Edge local với Auth/API giả lập ở 320, 375, 390 và 1440 px.
- Đưa ô tìm kiếm **Đơn mới** về cùng khoảng cách 20 px với **Trang chủ** và
  bỏ tiêu đề phụ **Đơn và lượt gán** trong **Lịch sử**. Đã kiểm cả hai thay
  đổi ở bốn kích thước trên bằng Edge local với Auth/API giả lập.

## Chuyển chế độ nhận đơn vào Hồ sơ tài xế, 04/12

- Gom ba chế độ thành một thẻ trong **Hồ sơ**. Mục **Đơn được gán** tiếp tục
  hiển thị số đơn chờ phản hồi và danh sách đề nghị.
- Đã kiểm Edge local với Auth/API giả lập ở 320, 375, 390 và 1440 px. Đã
  đổi ba chế độ, kiểm công tắc GPS và gia hạn điều phối khi rời Hồ sơ.
  [Hướng dẫn tài xế](../features/driver-shipments-handoff.md).
- Bộ Edge đầy đủ còn vướng fixture chỉ đường có sẵn trên develop1.
  [Nợ kỹ thuật](../tech-debt.md).

## TV6 — tích hợp bản đồ và Customer vào develop1 mới nhất, 04/12

Gộp ba commit 1a9c0da, 2db4334, c474f7b với develop1@c3a6e45 (5 commit Driver
mới). Giữ bố cục, tab lịch sử, thẻ đơn và test Driver mới của Quang. Xung đột
chỉ nối shipmentId cho chỉ đường mới, giữ CSS mới với selector bản đồ, giữ
các test UI mới và thêm ca chỉ đường API/SQL. Tích hợp ở worktree riêng để
không làm gián đoạn trang local người dùng đang thử.

Báo giá Cloud còn trả 503 / pricing.database / 42P01; revision cũ chưa có key
route. Chưa chạy SQL 009 hoặc deploy. [Chẩn đoán và bàn giao](../features/customer-quick-fill.md).


## TV6 — Customer: nhập nhanh và giữ địa chỉ, 04/12/2026

Sửa đổi điểm bản đồ không xóa quận/phường; kết quả tra ngược thiếu được giữ
để kiểm tra thay vì ghi đè. Kết nối geocoding local dùng VIETMAP, nghiệp vụ vẫn
Cloud. Thêm nhập nhanh cho bên gửi/bên nhận bằng libphonenumber-js: tách tên,
SĐT, địa chỉ, ghi chú; không gửi thông tin liên hệ sang dịch vụ bản đồ, không
tự tạo đơn. Ví dụ dùng Đại học UET Kiều Mai theo yêu cầu. Gate local đạt 1.959 test,
137 skipped; tích hợp UI/client–Nest–PGlite 27/27 đạt. Chưa push/deploy.
[Bàn giao](../features/customer-quick-fill.md).


## TV6 — cổng đăng nhập bản local, 04/12/2026

Đã xác định lỗi đăng nhập tester do origin 127.0.0.1:5188 bị key Firebase chặn
403; tài khoản/mật khẩu không sai. Chạy web tại http://localhost:5173, đã kiểm
Firebase login 200 và auth/me 200 đúng role Admin. Không đổi cấu hình Cloud.

## TV6 — thay bản đồ trên local, 04/12/2026

Theo yêu cầu Đạt, nhánh local từ develop1@d6a097d dùng OpenFreeMap cho ba cổng,
VIETMAP v4 cho địa chỉ và tuyến xe máy. Giữ UI Driver của Quang và pipeline GPS.
Báo giá mới ghi nguồn VIETMAP; vẫn đọc bản giá Google cũ. Chỉ đường kiểm tài xế
sở hữu đơn, lấy điểm đến từ SQL theo trạng thái và dùng ngân sách route chung.

Gate toàn repo đạt 1.937 test / 137 skipped theo môi trường, tích hợp client/UI →
Nest → PGlite 27/27 đạt. Đã gọi VIETMAP thật cho địa chỉ/reverse/tuyến mẫu Hà Nội;
Chrome tải nền thật và vẽ tuyến màu cam ở khung 390 px. Chưa nghiệm thu Cloud,
chưa push/PR/deploy. Key chỉ trong apps/api/.env gitignored. TV5 cần triển khai
API và web đồng bộ khi nhóm cho phép. [Bàn giao](../features/vietnam-maps.md).



## Bảo mật hồ sơ tài xế, 04/12

- Thêm **Đổi email** và **Đổi mật khẩu** vào Hồ sơ. Tài xế nhập mật khẩu hiện
  tại để xác thực lại. Email mới có hiệu lực sau khi mở liên kết xác nhận.
  [Hướng dẫn tài xế](../features/driver-shipments-handoff.md#bảo-mật-tài-khoản).
- Đạt 5/5 test Hồ sơ với Firebase giả lập. Hai kịch bản Edge dùng Auth/API
  giả lập đã kiểm mở, đóng bằng bàn phím, trả focus và bố cục ở 320 và
  1440 px. `npm run check` trên bản tích hợp đạt 1.969 test local, bỏ qua
  137 ca cần môi trường riêng. Chưa xác nhận luồng nhận thư trên Firebase Cloud.

## TV4 — đưa Lịch sử đơn hàng lên thanh điều hướng Driver, 04/12

- **Lịch sử đơn hàng** đứng đầu thanh bên desktop và ngoài cùng bên trái trên
  thanh điều hướng điện thoại. Tab dùng đường dẫn `/driver?view=history`, gồm
  bộ lọc, tìm kiếm, phân trang và luồng xem chi tiết hiện có.
- Đạt 45/45 test giao diện Driver, 66/66 kịch bản Edge local với Auth/API
  giả lập ở 320–1860 px và 17/17 ca tích hợp luồng đơn với Nest HTTP, PGlite
  và Firebase giả lập. `npm run check` đạt local với 1.922 test, bỏ qua 137 ca
  cần môi trường riêng. Cloud và điện thoại thật còn chờ nghiệm thu.

## TV4 — chốt bốn cập nhật giao diện Driver, 04/12

- Tiếp tục từ `develop1@3aa29d9`. Đã đối chiếu chi tiết đơn, bộ đếm **Chờ
  phản hồi**, thẻ đơn trên ba màn và thanh đầu mobile có logo cùng nút GPS.
- Giới hạn tên người nhận còn hai dòng trên thẻ. Chi tiết đơn hiển thị tên
  đầy đủ và đặt nút chỉ đường dưới địa chỉ tương ứng. Bộ Edge kiểm tra từng
  thẻ theo bố cục dọc ở mobile và hai cột nội dung ở desktop.
- Đạt 66/66 kịch bản Edge local với Auth/API giả lập ở 320–1860 px.
  Tích hợp luồng đơn đạt 17/17 với Nest HTTP, PGlite và Firebase giả lập.
  `npm run check` đạt local với 1.922 test, bỏ qua 137 ca cần môi trường riêng.
  Cloud và điện thoại thật còn chờ nghiệm thu.
  [Bàn giao Driver](../features/driver-shipments-handoff.md).

## TV4 — hoàn thiện giao diện Hồ sơ và cảnh báo GPS cổng Driver, 04/12

- Sắp xếp lại trang **Hồ sơ** (`DriverProfile`) theo bố cục 2 cột full-width trên desktop (tự gộp 1 cột dưới `960 px`): cột trái hiển thị định danh (`DriverAvatar`, email, badge **Tài xế**) và khối **Phiên đăng nhập / Đăng xuất** (`SessionControls`), cột phải hiển thị khối ảnh đại diện (**Duyệt ảnh đại diện** khi `DRIVER_TRUST_ENABLED=true`, giữ fallback **Đổi ảnh đại diện** khi flag tắt) và hàng điều hướng **Lịch sử đơn hàng**.
- Bọc thông báo/lỗi GPS (`DriverGpsSession`) thành banner có khung viền, icon và nút **Thử lại định vị** căn phải.
- Đã kiểm local (mock/fixture): `DriverProfile.spec.tsx` (2/2), `npm run lint:web`, `npm test --workspace=@parcelflow/web` (73/73 file, 877/877 test), `npm run build:web`, `npm run lint`, `npm run typecheck`, `npm run typecheck --workspace=@parcelflow/api`, `npm test` (12 pass / 2 skip DB thật), `npm run test:e2e`, `npm test --workspace=@parcelflow/api` (42 pass / 5 skip DB thật/emulator), `npm run build`, `npm run build --workspace=@parcelflow/api`. Chưa nghiệm thu trên Cloud.

## TV4 — thống kê đơn chờ phản hồi ở Đơn được gán, 04/12

- Thêm thẻ thống kê **Chờ phản hồi** ngay dưới tiêu đề **Đơn được gán** (`DriverPendingStats`), đếm số đơn chờ phản hồi theo mã đơn trên toàn bộ danh sách (kể cả khi đang lọc theo mã vận đơn) và cập nhật tức thì khi tài xế chấp nhận hoặc từ chối.
- Hiển thị trạng thái đang tải (`—`), có đơn chờ (`Cần xác nhận` + hiệu ứng nhấn mạnh nhẹ) và trống (`0 đơn`), đồng bộ với chấm đỏ trên thanh điều hướng.
- Đã kiểm local (mock/fixture): `DriverShipments.spec.tsx` (42/42), `npm test --workspace=@parcelflow/web` (72/72 file, 875/875 test), `npm run test:integration --workspace=@parcelflow/web -- integration/shipment-flow.spec.tsx` (17/17 với Nest HTTP + PGlite), `verify-driver-dashboard.mjs` (66/66 kịch bản Edge ở 320–1860 px, không tràn ngang), `lint:web` và `build:web`. Chưa nghiệm thu trên Cloud.

## TV3/TV5 — lỗi tạo phiên Driver, 04/12

Web local gọi Cloud Run, POST `/v1/auth/driver-session` trả 503. Web hiển thị
lỗi dịch vụ, API bổ sung log lỗi SQL đã lọc. Đã kiểm 104 ca web auth và 8 ca
API phiên Driver local với Firebase giả lập/PGlite. `npm run check` đạt
local với 1.905 test, 137 ca cần môi trường riêng bỏ qua. TV5 cần đối chiếu log
revision đang nhận request, migration 006 và quyền SQL trước khi xác nhận
khôi phục đăng nhập.
[Bàn giao](../features/customer-session-fixes.md#đăng-nhập-nhận-503-khi-tạo-phiên-driver).

## TV3 — báo giá và chuyển Google, 04/12

Điều chỉnh theo ảnh: sidebar tạo đơn là biên lai gọn, tự cập nhật giá sau 1,2 giây
ngừng nhập; khách chỉ bấm xác nhận gửi. Thêm cache tuyến RAM 5 phút, không sửa
thanh toán hay GPS. Nhánh `tuan-price-receipt`: 31 test form, 13 API và 1 tích hợp
UI/Nest/PGlite đạt với provider fixture; lint/typecheck/build liên quan đạt.
Không chạy lại gate toàn repo hoặc chụp ảnh; chưa push/deploy bản này.

Phạm vi mới do Tuấn giao: cân thực/kích thước, tuyến Google, báo giá 10 phút,
xác nhận rồi mới tạo đơn; chốt cước và chia 20/80, chưa làm thanh toán. Bản đồ
đang dùng chuyển Maps JavaScript; địa chỉ qua Google Geocoding phía server.
Không sửa luồng GPS hay workspace avatar/minh chứng của agent khác.

Nhánh `tuan-shipment-pricing`: local 110 test API, 219 test web liên quan,
17 ca tích hợp UI/Nest/PGlite với provider fixture; lint/typecheck/build đã kiểm.
Chưa chạy lại `npm run check`, chưa dùng Google thật, migration hoặc deploy Cloud.
TV5 chuẩn bị SQL 009, quyền bảng và key/quota Maps JavaScript/Geocoding/Routes,
sau đó QA kiểm các vai trò với Google thật. [Bàn giao](../features/shipment-pricing.md).
## Chuyển lịch sử đơn hàng Driver vào menu ảnh đại diện — 04/12

- Tổng quan chỉ còn **Đơn đang xử lý** và **Đơn chờ xử lý**. Lịch sử mở tại
  `/driver/history` từ menu ảnh đại diện, giữ tìm kiếm, lọc, phân trang và
  danh sách lượt gán đã kết thúc. URL cũ tự chuyển sang trang mới.
- `npm run check` local trên base `develop1@2473b08` đạt 1.815 test, bỏ qua 137
  ca cần môi trường riêng.
- Ba ca Edge với Auth/API giả lập ở 320, 390 và 1440 px đạt. Bộ kiểm tra trình
  duyệt dừng ở ca bố cục thanh đầu trang 320 px, tái hiện trên bản trước khi
  chỉnh sửa. Chưa kiểm Cloud.

## TV3 — sửa Customer và phiên Driver trên nhánh riêng 04/12

Theo yêu cầu người dùng, xử lý sáu vấn đề đã review trên
`tuan-customer-session-fixes`, từng phần một commit. Giữ workspace của agent
avatar/minh chứng Driver; không chỉnh Cloud/SQL runtime. Bổ sung kiểm tra rộng
toàn repo và tích hợp UI/API/SQL local. Kết quả cuối và yêu cầu triển khai tại
[customer-session-fixes.md](../features/customer-session-fixes.md).

Kết quả cuối local: `npm run check` exit 0, 1813 test đạt / 137 skipped theo môi
trường; 23 ca tích hợp hiện có và 3 ca Customer bổ sung đã kiểm. Chưa deploy,
khóa Driver cần migration 006 và bật flag khi rollout API/web đồng bộ.

Yêu cầu tiếp theo: merge vào develop1, mặc định `DRIVER_SINGLE_SESSION_ENABLED`
và `AUTO_DISPATCH_ENABLED` thành true. Không đổi policy Admin hoặc cấu hình Cloud;
biến môi trường khai báo false vẫn cần đổi khi người phụ trách deploy.
Thay đổi runtime đã qua 90 test API liên quan, 6 ca tích hợp, typecheck/build API
và lint; giữ nguyên policy Admin và không thao tác Cloud.

## TV3 — API Customer cho đợt nâng cấp 04/12

Người dùng mở phạm vi nâng cấp toàn diện và giao frontend Customer cho agent khác.
Backend làm riêng trên `tuan`, có profile GET/PATCH và overview đếm toàn bộ đơn,
giữ contract Auth/Shipments hiện có. 64 test API/PGlite/Firebase fixture đã đạt;
gate toàn repo chạy lại đạt 201 Worker/shared/load, 2 health, 595 API, 695 web;
137 ca môi trường riêng skipped. Lượt đầu timeout 5s ở test Worker LT06 cũ
(chạy riêng 2/2 đạt, không sửa test/timeout). Chưa chạy Cloud hoặc migration. Tài liệu bàn giao tại
[customer-api-handoff.md](../features/customer-api-handoff.md). Theo yêu cầu người
dùng, hoàn tất lượt này rồi dừng, agent tiếp nhận phần Customer sau đó.

Integration UI → Nest HTTP → PGlite hiện có đạt 19/19; không sửa frontend. Nhánh
`tuan` chứa backend để agent tiếp nhận; không tự merge vào workspace frontend,
không deploy API hoặc bắt đầu sổ địa chỉ/thông báo trong lượt này.

## TV3 — đăng ký Customer, yêu cầu bổ sung 03/12

Triển khai backend đăng ký và liên kết khách hàng trên nhánh `tuan`, sau khi bộ UI
cũ đã tích hợp `develop1@f8ed070`. Chỉ tự đăng ký CUSTOMER; mật khẩu không đi qua API
ParcelFlow. Test local kiểm role, dữ liệu sai, SQL/Firebase lỗi và retry; không
tạo tài khoản thật hoặc thay cấu hình Cloud. Đây là phạm vi mới do người dùng giao.

Frontend đăng ký và link Login đã hoàn tất local. Check toàn repo đạt
201 Worker/shared/load, 2 health, 531 API, 695 web (137 skipped theo điều kiện);
integration 19/19 và Chrome 390/1440px sáng/tối đạt. Ảnh và giới hạn môi trường
tại [bàn giao đăng ký](../features/customer-registration.md). Cloud do TV5 triển khai
API/web và xác nhận quyền custom claims trước lượt nghiệm thu thật.

## TV3 — tích hợp frontend local ngày 04/12

Theo yêu cầu người dùng, dùng nhánh `tuan` và đích tích hợp `develop1` cho bộ
UI đang sửa local. Nhập thay đổi bằng merge ba chiều từ workspace chính, giữ
code Driver mới trên `develop1@f59e514`; không đưa `.env.example`, script LT04
đang dở hoặc phần đăng ký Customer mới vào lượt UI này. Gate toàn repo local
đạt: 201 Worker/shared/load, 2 health, 503 API, 679 web; 137 skipped theo điều kiện
môi trường. Không thay API, Worker, SQL, IAM hoặc deploy Cloud.

Chia hai commit chức năng: Admin/phân công/bản đồ và đăng nhập/intro/theme.
Integration sau nhập code đạt 18/18 (UI → Nest HTTP → PGlite, Firebase fixture).

Mục lục [Điều phối theo tuần](README.md).

Mục tiêu là hệ thống ổn định trên Cloud, hoàn tất nghiệm thu ETA và phân quyền, chuẩn bị kịch bản phục hồi. Phần dưới ghi điều phối các việc tồn sau khi chốt tuần 10 ngày 30/11.

**Kế hoạch hoàn thành toàn bộ dự án trong 5 ngày (01/12–05/12):** [hoan-thanh-du-an.md](hoan-thanh-du-an.md).

## Việc chuyển từ tuần 10

| Thành viên | Phần việc cần hoàn tất | Đầu ra |
| --- | --- | --- |
| TV1 – Nguyễn Lê Nam Khánh | Hỗ trợ tích hợp, sửa lỗi nghiệp vụ do QA báo; tham gia review bản chốt tuần | PR sửa lỗi nếu phát sinh, kết quả review |
| TV2 – Nguyễn Thị Lê Na | Phối hợp TV5/TV6 kiểm API ETA trên Cloud, xử lý lỗi ETA/Worker thuộc phạm vi phụ trách | Kết quả API09 trên revision triển khai; xác nhận đường gửi DLQ cùng TV5 |
| TV3 – Lê Đình Anh Tuấn | Phối hợp kiểm ETA Customer/Admin trên Hosting, sửa lỗi hiển thị nếu có | Kết quả giao diện fresh/stale/missing/terminal |
| TV4 – Trần Đại Quang | Chuẩn bị pool 500 Driver cùng TV5, đồng bộ giờ máy phát, chạy LT01 ở 62,5 event/s sau warm-up 2 phút, đo 10 phút | Báo cáo offered/accepted, lỗi, p95 và backlog; đánh giá NF05 |
| TV5 – Nguyễn Minh Anh | Xác nhận SHA/revision API, Worker và bản Hosting; kiểm cấu hình WIF/CD (cấp `roles/artifactregistry.writer` trên `cloud-run-source-deploy` và `worker-repo` cho tài khoản deploy, vì CD #1 lỗi quyền đẩy image), rồi chạy lại CD; chạy triển khai và thử rollback; chuẩn bị backup/restore; xử lý cấu hình key bản đồ và quyền DLQ còn mở | Biên bản triển khai, rollback và phục hồi, cùng bằng chứng cấu hình |
| TV6 – Đỗ Đức Đạt | Nghiệm thu ETA và quyền chéo trên Cloud; chạy hồi quy 8 use case; phối hợp TV5 kiểm sau phục hồi | Bảng ca AC01–AC10 có kết quả thực, SHA/revision và báo cáo QA |

## Thứ tự thực hiện

1. Người review duyệt các PR chốt tuần. TV5 kiểm nguồn triển khai và môi trường Cloud, bàn giao SHA/revision cùng tài khoản test.
2. TV6 kiểm ETA với GPS mới/cũ/thiếu và trạng thái kết thúc, kiểm Customer khác và Driver cũ/mới sau gán lại. TV1, TV2, TV3 hỗ trợ xử lý lỗi phát sinh.
3. TV4 và TV5 bố trí khung giờ chạy tải, dùng tài khoản test và ghi số liệu. TV6 đối chiếu kết quả với NFR.
4. TV5 cùng TV6 chạy backup/restore và rollback có biên bản, kiểm lại luồng nghiệp vụ sau phục hồi.

## Điều kiện nghiệm thu phần chuyển tiếp

- Chỉ ghi ETA đạt Cloud khi có đơn test, GPS và kết quả thực trên bản triển khai xác định được.
- Ca phân quyền chéo ghi rõ quan hệ giữa người gọi và đơn, mã HTTP mong đợi/thực tế.
- CI xanh xác nhận code qua bộ kiểm tra. CD và rollback cần lượt chạy thực kèm bằng chứng.
- Mẫu dry-run 12 request của tuần 10 dùng để kiểm đường gửi GPS. Kết luận NF05 cần lượt tải đúng profile.

## Tự tiếp tục GPS khi mở lại cổng Driver ngày 04/12/2026

- Khi máy chủ xác nhận còn đơn đang giao, app tự gọi định vị kể cả khi trình
  duyệt không báo trước trạng thái quyền. Trình duyệt hỏi quyền nếu cần.
- Biểu tượng ghim mở **Trạng thái GPS**. Khi có nhiều lỗi, app chỉ hiện nút
  thử lại cho bước cần xử lý trước.
- Đạt local 23/23 ca phiên GPS và 59/59 kịch bản Edge với Auth/API và tọa độ
  giả lập. `npm run check` đạt với 1.372 ca, 137 ca cần môi trường riêng được
  bỏ qua. Còn kiểm trên Firebase Hosting và điện thoại thật.
  [Hành vi GPS](../features/driver-dashboard-gps.md#chia-sẻ-vị-trí-tự-động-02122026).

## Lời chào Trang chủ Driver ngày 04/12/2026

- Phần đầu Trang chủ chỉ hiển thị dòng “Chào buổi …, tên” theo giờ thiết bị.
  Thông báo phân công dùng nội dung văn bản và liên kết mở đơn.
- Đạt 65 kịch bản Edge local với Auth/API giả lập, gồm bố cục lời chào theo
  ba buổi ở 320, 390 và 1440 px. `npm run check` đạt local với 1.915 test,
  137 ca cần môi trường riêng được bỏ qua. Còn kiểm trên Hosting.

## Báo đơn mới trên cổng Driver ngày 03/12/2026

- Khi tài xế quay lại tab hoặc có mạng trở lại, danh sách tải lại trang đang
  xem. Đơn vừa được phân công hiện trong thông báo của phiên Driver hiện tại.
- Ca Edge local ở 320 px với Auth/API giả lập kiểm cập nhật danh sách, thông
  báo và đường dẫn mở đơn. Bộ Driver/GPS đạt 78/78 ca và `npm run check` đạt
  local (1.357 test đạt, 137 ca cần môi trường riêng bỏ qua). Còn kiểm trên
  Firebase Hosting và điện thoại thật.
  [Bàn giao](../features/driver-shipments-handoff.md#đơn-mới-được-phân-công).

## Tìm mã vận đơn trên cổng Driver ngày 03/12/2026

- Nhập hoặc dán mã đầy đủ để tìm trên toàn bộ đơn được phân công. Kết quả
  tuân theo bộ lọc trạng thái. Xóa tìm kiếm đưa danh sách về trang đầu.
- Tích hợp Nest/PGlite với Firebase giả lập đạt 18/18. Ca Driver tìm được
  đơn ngoài 20 đơn đầu và tài xế khác tìm cùng mã nhận danh sách rỗng.
- Edge local đạt 3/3 kịch bản ở 320, 390 và 1440 px với Auth/API giả lập,
  gồm nhập mã, kết quả rỗng, xóa tìm kiếm và mở chi tiết. Còn kiểm trên Hosting.
- `npm run check` đạt local (1.357 test đạt, 137 ca cần môi trường riêng bỏ qua).

## Mở rộng tìm kiếm đơn trên cổng Driver ngày 03/12/2026

- Ô tìm kiếm nhận mã vận đơn đầy đủ hoặc một phần địa chỉ lấy hàng, địa chỉ
  giao hàng hay tên người nhận. Có thể nhập có dấu hoặc không dấu. Danh sách
  kết quả áp dụng bộ lọc trạng thái và có phân trang.
- Tích hợp local đạt 18/18 ca với Nest/PGlite và Firebase giả lập, gồm tìm
  đơn ngoài trang đầu, phân trang, kết hợp trạng thái, cursor sai từ khóa
  và phạm vi theo tài xế được phân công.
- Edge đạt 58/58 kịch bản với Auth/API giả lập, gồm nhập từ khóa, kết quả
  rỗng và xóa tìm kiếm ở 320, 390 và 1440 px. Còn kiểm trên Firebase Hosting.
- `npm run check` đạt local với 1.369 ca đạt và 137 ca cần PostgreSQL thật hoặc
  Firebase emulator được bỏ qua.
- Ngày 04/12, cập nhật PR #97 theo `develop1`. Giữ tìm kiếm mã, tên và số điện
  thoại qua GET, và tìm kiếm địa chỉ của Driver qua POST. Kiểm lại local đạt
  22/22 ca tích hợp Nest/PGlite với Firebase giả lập và 58/58 kịch bản Edge
  với Auth/API giả lập, gồm kiểm cursor POST và quyền của Driver. `npm run check`
  đạt local với 1.739 ca đạt và 137 ca cần môi trường riêng được bỏ qua.

## Chọn nhanh lý do giao thất bại ngày 03/12/2026

- Chi tiết đơn đang giao có ba lý do chọn nhanh và mục **Lý do khác** để
  nhập nội dung từ 5 đến 500 ký tự. Driver xem lại lý do trước khi gửi qua API07.
- Kiểm tra local đạt 38/38 ca Driver UI và adapter với API giả lập, bao gồm
  chọn lý do, kiểm tra nội dung nhập, hủy và xác nhận.
- Edge local đạt 54/54 kịch bản với Auth/API giả lập. Ca mới ở 320 px kiểm
  chọn bằng bàn phím, mở ô Lý do khác và gửi đúng lý do sau xác nhận. Còn kiểm
  trên Hosting.
  [Hướng dẫn Driver](../features/driver-shipments-handoff.md#chọn-lý-do-giao-thất-bại).
- `npm run check` đạt local với 1.356 ca đạt và 137 ca cần môi trường riêng
  được bỏ qua.

## Kết quả TV4 ngày 30/11/2026

- Firebase Auth dự án `int3326e` xác minh 500/500 UID test có claim `DRIVER`.
  Cloud SQL `int3326esql`, database `parcelflow`, xác minh 500/500 liên kết
  theo UID, 0 xung đột khi chèn và 0 Driver test đã được gán đơn.
- Hai Driver thử lấy ID token mới và gọi `GET /v1/auth/me` cùng
  `GET /v1/shipments?status=PICKED_UP&limit=1` đều trả 200. API nhận 100% traffic
  ở `backend-service-00043-tjb`. Worker ở `worker-service-00037-mzz`.
- Local trên `db27da1`: `npm run check` đạt với `VITEST_MAX_WORKERS=1`
  (201 Worker/shared/load, 2 health, 503 API và 635 web đạt, 137 ca môi trường
  riêng bỏ qua). PGlite kiểm chèn 500 dòng, chạy lại chèn 0 và chặn UID xung đột.
- Máy k6 đo nhanh khoảng 2,11 giây so với NTP. Còn đồng bộ giờ, xác nhận khung
  chạy với TV5 và lấy ID token sát giờ đo. Chưa chạy baseline LT01 trên Cloud.

## Kết quả chạy thử LT01 ngày 01/12/2026

- Khung 15:00 ICT đã báo nhóm. Cloud SQL `int3326esql` ở trạng thái `RUNNABLE`,
  Worker có tối thiểu 1 instance và 5 luồng Streaming Pull trước khi chạy.
- Đã lấy 500 ID token Driver mới trước giờ chạy. Bốn mẫu NTP ngay trước khi
  phát tải lệch tối đa 21,23 ms, dưới ngưỡng 100 ms.
- k6 chạy đủ 5 phút trên Cloud ở 62,5 event/s. Trong 3 phút đo, API chấp nhận
  11.251/11.251 request và p95 là 714,02 ms. Hai timeout xảy ra trong 2 phút
  khởi động. Lượt baseline 10 phút đo và kết luận NF05 còn mở.
  [Báo cáo và revision](../evidence/gps-ingest-load/week-11-rehearsal.md).

## Gọi người nhận trên cổng Driver ngày 03/12/2026

- Trong chi tiết đơn đang giao, nút **Gọi người nhận** mở trình gọi với số
  điện thoại trên đơn.
- Đạt local 53/53 kịch bản Edge với Auth/API giả lập. Ca 320 px kiểm đúng số
  trên liên kết và nút ẩn sau khi giao. `npm run check` đạt local
  (1.355 test đạt, 137 ca cần môi trường riêng bỏ qua). Còn kiểm trên điện
  thoại thật và Firebase Hosting.
  [Bàn giao](../features/driver-shipments-handoff.md#gọi-người-nhận).

## Nút GPS trên thanh đầu trang Driver ngày 04/12/2026

- Bật/tắt GPS trên tổng quan và chi tiết đơn. GPS vẫn tự bật khi xác nhận
  lấy hàng và nút bị khóa cho đến khi đơn đang giao cuối cùng kết thúc.
- Bỏ thẻ **Chia sẻ vị trí** trên hai trang. Lỗi và thao tác thử lại GPS
  hiện ở đầu trang khi cần.
- Local đạt 154 ca Driver/GPS và 60 kịch bản Edge với Auth/API và tọa độ
  giả lập, gồm bật/tắt bằng bàn phím và cấp lại quyền rồi thử lại ở 320 px.
  Còn nghiệm thu trên Hosting.
- `npm run check` đạt local với 1.371 test đạt và 137 ca cần môi trường
  riêng được bỏ qua.
- Bỏ nút **Đơn hàng** trên thanh đầu trang. Chạy lại 60 kịch bản Edge local
  với Auth/API giả lập, gồm kiểm nút đã được gỡ và mục **Đơn được phân công**
  hiển thị ở 320, 375, 390 và 1440 px. Còn kiểm trên Hosting.

## GPS tự động cổng Driver ngày 02/12/2026

- Bắt đầu gửi vị trí thật khi xác nhận lấy hàng, tự tiếp tục khi mở lại app
  với quyền đã cấp và dừng sau đơn đang giao cuối cùng. Cổng Driver kiểm tra
  còn đơn đang giao trước khi gửi bù sau mất mạng.
- Đạt local 135/135 ca Driver/GPS và 52/52 kịch bản Edge với Auth/API và tọa
  độ giả lập. `npm run check` đạt (201 Worker/shared/load, 2 health, 503 API,
  646 web, 137 ca môi trường riêng bỏ qua). Tích hợp web Nest/PGlite đạt 17/17.
  Chưa kiểm GPS trên thiết bị thật hoặc Cloud.
  [Bàn giao](../features/driver-dashboard-gps.md#chia-sẻ-vị-trí-tự-động-02122026).

## Tuyến đến điểm giao trên cổng Driver ngày 02/12/2026

- Nhúng Google Maps khi tài xế bấm **Xem đường đến điểm giao** trong chi tiết
  đơn đang giao. Lấy điểm xuất phát từ phiên GPS hiện có.
- Đạt local 44/44 ca Driver liên quan và 53/53 kịch bản Edge (Auth/API, tọa độ
  và Google Maps giả lập). Ca mở tuyến ở 320 px xác nhận mẫu GPS tiếp theo
  được gửi khi bản đồ vẫn mở. `npm run check` đạt (201 Worker/shared/load,
  2 health, 503 API và 649 web, 137 ca cần môi trường riêng bỏ qua).
- Còn kiểm với key Maps Embed thật, điện thoại thật và Firebase Hosting.
  [Cấu hình và cách kiểm](../features/deploy.md#frontend-firebase-hosting).

## Kết quả baseline LT01 ngày 02/12/2026

- TV4 chạy Cloud lúc 15:00–15:12 ICT với 500 Driver, 62,5 event/s, khởi động
  2 phút và đo 10 phút. NTP lệch tối đa 4,70 ms trước khi chạy.
- API chấp nhận 45.000/45.000 request cả lượt, gồm 37.500/37.500 trong cửa sổ
  đo. K6 ghi 0 lỗi và 0 lượt bỏ. **NF05 không đạt**, p95 647,20 ms so với ngưỡng
  dưới 150 ms.
- Worker nhận đủ 45.000 event ID, Pub/Sub đếm 45.000 ACK và backlog về 0 ở
  mốc 15:14. Cloud SQL xác nhận 45.000 event đã commit, gồm 37.500 mẫu của
  cửa sổ đo. Kết luận NF01 chờ đối chiếu tiêu chí đặc tả v1.4.
  [Báo cáo và số liệu](../evidence/gps-ingest-load/week-11-baseline.md).

## Kết quả đo tải GPS Cloud ngày 02–03/12/2026

- LT01 ngày 02/12 đủ 2 phút khởi động và 10 phút đo với 500 Driver. Cửa sổ đo
  có 37.500/37.500 accepted, p95 647,20 ms, NF05 chưa đạt.
- LT02 ngày 03/12 phát tải từ 15:00 ICT trong 10 phút. API nhận 144.757 trên
  166.637 request đã gửi, 13.364 lượt lên lịch bị bỏ, p95 2.657,31 ms. Backlog
  cao nhất theo phút là 159 và về 0 lúc 15:13 ICT.
- LT03 bắt đầu lúc 15:13:37 ICT sau khi backlog LT02 về 0, trên cùng revision
  API và Worker. API nhận 42.329/42.797 request, 1.452 lượt bị bỏ, p95 khoảng
  1,58 giây theo console k6. Backlog cao nhất 167 và về 0 lúc 15:24 ICT.
  [Số liệu, kết luận và phần đối chiếu SQL còn thiếu](../evidence/gps-ingest-load/week-11-peak.md).

- Bản sửa tiếp theo tự thử lại tối đa ba lần khi định vị lỗi tạm thời. Cổng
  Driver báo đang chia sẻ sau khi API xác nhận mẫu và đổi trạng thái khi gửi
  lỗi hoặc mất mạng. Đạt local 138/138 ca Driver/GPS và 52/52 kịch bản Edge
  với Auth/API và tọa độ giả lập. `npm run check` đạt với 649 ca web,
  137 ca cần môi trường riêng được bỏ qua. Chưa kiểm trên thiết bị thật hoặc Cloud.
- Cổng Driver tạm dừng lấy và gửi GPS nếu quá 60 giây kể từ xác nhận gần nhất
  còn đơn `PICKED_UP`. Hồi quy local xác nhận API đọc đơn trả `503` liên tục
  sẽ làm app hủy request GPS đang gửi. Khi API phục hồi, app chỉ gửi lại nếu
  còn đơn đang giao. Đạt 142/142 ca Driver/GPS và `npm run check` local (653
  ca web, 137 ca môi trường riêng được bỏ qua). Chưa kiểm trên Cloud.

## Tuyến đến điểm lấy trên cổng Driver ngày 03/12/2026

- Khi đơn vừa được phân công, nút **Chỉ đường đến điểm lấy** mở riêng Google
  Maps với tọa độ lấy hàng, không cần khóa Maps Embed.
- Đạt local 54/54 kịch bản Edge (Auth, API và Google Maps giả lập). Ca 320 px
  kiểm đúng điểm đến và không gửi GPS hoặc xác nhận lấy hàng khi mở tuyến.
  `npm run check` đạt local (1.355 test đạt, 137 ca cần môi trường riêng bỏ
  qua). Còn kiểm trên điện thoại thật và Firebase Hosting.
  [Bàn giao](../features/driver-shipments-handoff.md#chỉ-đường-đến-điểm-lấy).

### Nhúng tuyến đến điểm lấy ngày 04/12/2026

- Bấm **Chỉ đường đến điểm lấy** để mở tuyến trên trang chi tiết đơn. Cổng
  Driver dùng mẫu GPS mới nếu đã có, hoặc lấy vị trí một lần cho tuyến.
- Đạt local 66/66 test Driver và 3/3 ca Edge ở 320 px với Auth, API, định vị
  và Google Maps giả lập. Edge kiểm cổng Driver vẫn ở cùng tab, mẫu GPS mới
  vẫn được gửi khi có đơn khác đang giao và thao tác chỉ đường không tự bật
  chia sẻ GPS khi chỉ có đơn chờ lấy.
- `npm run check` đạt local với 1.913 test, 137 ca cần môi trường riêng được
  bỏ qua. Đã sửa riêng thẻ bọc tiêu đề báo giá để trang Customer giữ một
  `header` và đạt lại kiểm tra bố cục.
- Script Edge đầy đủ dừng ở kiểm tra vị trí thanh công cụ so với logo trên
  màn hình hẹp. Chạy lại script gốc của `develop1` gặp cùng lỗi.
- Chưa nghiệm thu trên điện thoại thật hoặc Hosting.
  [Bàn giao](../features/driver-shipments-handoff.md#chỉ-đường-đến-điểm-lấy).

## Việc hôm nay trên cổng Driver ngày 03/12/2026

- Hiển thị hai nhóm **Đang giao** và **Chờ lấy hàng** theo hạn giao, lấy đủ
  các trang của từng trạng thái. Nhãn **Quá hạn** lấy từ API. Phần danh sách
  phía dưới vẫn dùng bộ lọc trạng thái và phân trang.
- `npm run check` đạt local với 1.357 test đạt, 137 ca môi trường riêng bỏ
  qua. Tích hợp Nest/PGlite với Firebase giả lập đạt 17/17. Edge đạt 53/53
  kịch bản với Auth/API giả lập, gồm mở chi tiết từ mục mới và mở tuyến Google
  Maps giả lập ở 320 px trong khi GPS gửi tiếp.
- Còn kiểm trên Firebase Hosting và điện thoại thật.
  [Bàn giao hiện tại](../features/driver-shipments-handoff.md#đơn-đang-xử-lý).

## Thanh công cụ bằng biểu tượng trên cổng Driver ngày 03/12/2026

- Dùng biểu tượng cho Đơn hàng, GPS, đổi giao diện và đăng xuất. Ba lựa chọn
  giao diện có hình riêng và dấu tích ở chế độ hiện tại.
- Đạt local 55/55 kịch bản Edge với Auth/API giả lập, kiểm bố cục ở
  320/375/390/1440 px và thao tác bàn phím. `npm run check` đạt local
  (1.355 test đạt, 137 ca cần môi trường riêng bỏ qua). Chưa kiểm trên Hosting.
  [Bàn giao](../features/driver-shipments-handoff.md).

## Logo chữ trên cổng Driver ngày 03/12/2026

- Tăng kích thước logo chữ ParcelFlow ở cả giao diện sáng và tối. Nhãn
  **CỔNG TÀI XẾ** nhỏ nằm bên phải. Trên màn hình hẹp, các nút xuống hàng.
- `npm run check` đạt local. Edge local với Auth/API giả lập kiểm bố cục
  320/375/390/1440 px, chuyển logo theo chế độ hệ thống và giữ lựa chọn
  khi tải lại. Chưa kiểm trên Firebase Hosting.

## Nhãn Cổng tài xế ngày 04/12/2026

- Đặt nhãn dưới logo ParcelFlow và căn theo mép trái chữ logo. Edge local
  đạt 58/58 kịch bản với Auth/API giả lập, gồm kiểm bố cục ở 320/375/390/1440 px.
  Chưa kiểm trên Firebase Hosting.

## Review và tích hợp PR ngày 03/12/2026 (TV6)

- Đối chiếu PR #79, #81, #82, #86, #87, #88, #90, #91, #92, #94, #95, #96 trên nhánh thử riêng từ `develop` `dddc4c8`; giữ code tác giả, chỉ ghép các phần bị xung đột và sửa dữ liệu kiểm thử bị ảnh hưởng.
- Giữ đồng thời tìm kiếm mã vận đơn, thông báo đơn mới và mục Việc hôm nay. Tìm kiếm kiểm trên danh sách có phân trang; Việc hôm nay vẫn đọc toàn bộ đơn đang hoạt động. Kiểm riêng Driver khác không đọc được đơn.
- Giữ mẫu GPS phục vụ chỉ đường, đồng thời áp dụng phục hồi định vị và dừng gửi khi xác nhận đơn hết hạn.
- Sửa các dòng nợ kỹ thuật bị lặp trong PR #94; bảng NFR ghi rollback API mới có bằng chứng chuyển traffic, còn smoke nghiệp vụ sau rollback và restore SQL.
- Kiểm local: `npm run check` đạt (Worker 201, e2e 2, API 503, web 663; tổng 1.369 test đạt). Có 137 test cần PostgreSQL/Firebase emulator bị bỏ qua vì chưa cấu hình môi trường này.
- `npm run test:integration --workspace=@parcelflow/web` đạt 18/18 với Nest HTTP và SQL cô lập, Firebase fixture. Không dùng kết quả này thay nghiệm thu Cloud hay điện thoại thật.
- NF05 vẫn không đạt ngưỡng p95 150 ms; tải đỉnh NF02 và các mục chưa đo vẫn giữ kết luận trong bảng NFR.

## Tự động phân công — Tuấn, 04/12/2026

Phạm vi nâng cấp theo người dùng: backend và Admin; giữ UI/GPS Driver cho agent khác. Một luồng đề nghị và quyết định chung cho AUTO/CONFIRM; PAUSED và tắt chia sẻ loại khỏi tự gán. Admin chỉ có một nút tự gán trên toolbar. `npm run check` đạt local (1.593 test đạt, 137 ca môi trường riêng bỏ qua); tích hợp Nest/PGlite 22/22; Chrome fixture 390/768/1440px sáng/tối, bàn phím và reduced-motion đạt. [Bàn giao](../features/auto-dispatch.md) gồm API, migration 003 và runtime. Chưa triển khai Cloud; cần agent Driver nối và TV5 cấu hình rồi nghiệm thu thật.

## Layout Customer thống nhất — 04/12/2026

- TV3 chỉnh riêng cổng Customer: navbar ba tab, dropdown hồ sơ/địa chỉ/đăng xuất,
  redirect Lịch sử giữ bộ lọc và design system sáng, CTA `#18181B`.
- Theo yêu cầu bổ sung, dấu thông báo đã đọc và địa chỉ lấy hàng mặc định lưu
  riêng từng tài khoản trên trình duyệt; chờ API để đồng bộ nhiều thiết bị.
  Giữ guard, payload tạo đơn và luồng xác nhận; không thay backend hoặc Cloud.
- Nội dung chuyển sang tiếng Việt tự nhiên; lịch sử Customer ẩn ID nội bộ,
  Admin giữ dữ liệu đối soát. Giữ các commit đăng ký đã có trên `develop1`.
- Làm trên nhánh `tuan-frontend`; chỉ merge `develop1` khi người dùng yêu cầu.
  [Bàn giao và giới hạn kiểm chứng](../evidence/customer-layout-20261204/report.md).
- Yêu cầu Tổng quan theo ảnh: đổi nội dung hero, lời chào dùng `fullName` hoặc
  “bạn”, giữ API và truy vấn cũ. Thêm copy mã vận đơn với phản hồi rõ ràng,
  kiểm local 1366/390px và giữ bốn bước ngang. Không làm Customer API đang
  được giao cho agent BE; chờ nối tìm kiếm tên/SĐT sau khi có hợp đồng.
- Kiểm local: `npm run check` đạt (201/2/531/727, 137 skipped), Chrome fixture
  390/768/1366px không tràn ngang; copy đúng mã và badge 3 → ẩn sau khi đọc.
  Integration Nest HTTP/PGlite 19/19, Firebase và địa chỉ fixture; chưa Cloud.

## Customer API tự phục vụ — 04/12/2026

- Theo yêu cầu bổ sung, triển khai module riêng cho hồ sơ Customer, địa chỉ
  mặc định, unread count và receipt; mở rộng filter đọc đơn theo tên/SĐT/mã.
- Thêm SQL 003; giữ nguyên schema 001/002, Worker, tạo đơn và luồng phân công.
  Không can thiệp phần tự động gán đơn do agent khác làm.
- Frontend chưa chuyển localStorage sang các endpoint mới; không tự upload
  dữ liệu local. Chưa chạy migration/deploy trên Cloud.
  [Bàn giao backend và kết quả kiểm](../features/customer-api.md).
- `npm run check` đạt local (201/2/608/727, 137 skipped), gồm 77 Customer API
  và hồi quy quyền/phân công hiện có. SQL là PGlite, Firebase fixture;
  OpenAPI đạt 12 mẫu kiểm JSON Schema. Chưa nghiệm thu PostgreSQL server/Cloud.
- Hồi quy web → Nest HTTP/PGlite đạt 19/19, Firebase fixture; chưa nối adapter
  frontend mới hoặc chạy SQL 003 trên database dùng chung.

## Hồ sơ Customer và backend — 04/12/2026

- Giao diện hồ sơ hai tab, địa chỉ mặc định nằm trong thông tin cá nhân;
  sửa hồ sơ/tên cửa hàng, ảnh đại diện và địa chỉ/tọa độ đều nối API.
- Thêm SQL 004, xử lý ảnh WebP riêng tư bằng sharp; đổi mật khẩu qua Firebase
  xác thực lại. Không đổi module phân công hoặc can thiệp agent gán đơn.
- Kiểm local: 95 API Customer qua Nest HTTP/PGlite/Firebase fixture và 103 web;
  typecheck API/web, lint web đạt. DOM desktop không cuộn, mobile 390px không tràn.
  Không chụp ảnh; chỉ chạy kiểm tra liên quan theo yêu cầu người dùng.
- Chưa áp dụng SQL 004 hoặc nghiệm thu Auth/Cloud thật. Chưa chạy lại
  `npm run check` tổng thể; giữ làm lượt kiểm cuối khi người dùng yêu cầu.
  [Phạm vi và triển khai](../features/customer-profile.md).

## Merge tuan-frontend → develop1 — 04/12/2026

- Theo yêu cầu người dùng, tích hợp Customer vào develop1; giữ API Customer
  và tự động phân công đã có, không sửa logic tự gán hoặc màn hình Admin.
- Giải quyết xung đột đăng ký module, diagnostic và tài liệu/OpenAPI bằng
  cách giữ đủ chức năng của cả hai nhánh. README SQL liệt kê rõ hai file 003.
- Kiểm local 221 test API liên quan đạt qua Nest HTTP/PGlite/Firebase fixture;
  typecheck API/web đạt. Năm file SQL chạy chung và OpenAPI đủ route/schema.
  Không chạy toàn bộ test hoặc chụp ảnh; không triển khai Cloud.

## Đăng nhập/đăng ký màu cam — 04/12/2026

- Theo mẫu mới, login/register nền trắng/cam, chung ảnh tách nền và desktop
  50/50; register thu form còn 420px, input50px. Chỉ email, không thêm username;
  register giữ 5 trường, quy tắc và payload backend hiện có.
- Thêm callback tách UI/adapters, ghi nhớ phiên, reset email và OAuth Firebase;
  vẫn chờ role backend. Bỏ intro mở web; không sửa Admin/Driver hoặc tự gán đơn.
- Local đạt 65 test auth liên quan, lint/build web; DOM desktop/mobile không
  tràn ngang, desktop form gọn trong viewport. Không chụp ảnh/kiểm tổng thể.
- Test đăng ký UI → Nest → PGlite riêng đạt 1/1 với Firebase fixture.
- Chưa nghiệm thu OAuth thật, cấu hình Meta/Firebase hoặc triển khai Cloud.
  [Cấu hình và giới hạn](../features/auth-orange.md).

## Customer: tải hồ sơ và bỏ trang địa chỉ riêng — 04/12/2026

- Chẩn đoán thực tế: web5173 đang gọi API Cloud; các route hồ sơ settings,
  default-address, customers/me và customer/profile đều404 với phiên Customer.
  Chưa deploy revision Customer hoặc chạy SQL003/004 trên database Cloud.
- Bỏ page địa chỉ riêng/menu avatar, URL cũ redirect replace về profile.
  Tách đọc hồ sơ/địa chỉ, thử lại độc lập; không giả địa chỉ trống khi API lỗi.
- 62 test web liên quan, lint/typecheck web đạt local, không chụp ảnh hoặc
  kiểm tổng thể. [Chi tiết](../features/customer-profile.md).

## Driver phản hồi đề nghị phân công — 04/12/2026

- Trên nền `develop1`, Admin gửi đề nghị thủ công qua luồng điều phối chung.
  Driver phản hồi trong 30 giây và xem **Đơn đang xử lý**, **Đơn được gán**,
  **Lịch sử**. Khi gửi lại đề nghị cho cùng tài xế trong thời gian chờ, máy chủ
  giữ hạn ban đầu.
- `npm run check` đạt local với 1.746 test, 137 ca môi trường riêng bỏ qua.
  Tích hợp web qua Nest/PGlite đạt 23/23 với Firebase giả lập, gồm chấp nhận,
  từ chối, hết hạn, phân quyền, lấy hàng và đối chiếu sau mất phản hồi.
- Áp dụng `005-manual-dispatch-offers.sql` trước khi deploy API/web. Còn nghiệm
  thu Cloud và PostgreSQL native. [Bàn giao](../features/auto-dispatch.md#gán-thủ-công-và-phản-hồi-trong-cổng-driver).

## Menu tài khoản Driver — 04/12/2026

- Ảnh đại diện trên thanh đầu trang mở menu đổi giao diện và Đăng xuất.
  Nút dùng ảnh hồ sơ Firebase hoặc chữ cái và màu theo tài khoản.
- Kiểm local đạt `npm run check`, 12 ca AuthContext và 59 kịch bản Edge với
  Auth/API giả lập, gồm thao tác bàn phím, ảnh lỗi và chuyển tài khoản.
  PR vào `develop1` theo yêu cầu. Chưa nghiệm thu Cloud.
  [Hướng dẫn Driver](../features/driver-shipments-handoff.md).
- Bổ sung **Profile** để tài xế đổi ảnh riêng trong menu. Đạt local
  `npm run check`, 3 ca API ảnh với Nest/PGlite và Firebase giả lập, áp dụng
  chung sáu file SQL trong PGlite và 60 kịch bản Edge với Auth/API giả lập,
  gồm đổi ảnh và tải lại ở 320 px.
  Cập nhật PR #105 vào `develop1`. Cloud cần SQL `005-driver-avatars.sql`.

## Tích hợp auth và PR Driver #97–#105 — 04/12/2026

Theo yêu cầu người dùng, tích hợp `tuan-frontend` (login/register cam, bỏ intro,
Customer profile/menu fixes) cùng 7 PR của AkaLissandra: #97, #98, #101, #102,
#103, #104, #105; bao gồm cập nhật avatar mới `ae994ba` của #105.

Xử lý xung đột để giữ đủ tìm kiếm theo địa chỉ/tên có dấu hoặc không dấu,
ba tab đơn, cursor khóa từ khóa/tab, Thỏ và Việc hôm nay dùng chung lượt đọc,
GPS tự khôi phục cùng nút bật/tắt có khóa khi đang giao, logo sáng/tối và menu
avatar. Sau chấp nhận đơn, quay về Đơn đang xử lý làm mới Việc hôm nay.
Giữ API phân công trực tiếp tương thích; đề nghị thủ công qua luồng 30 giây.

Kiểm local: 270 test web liên quan, 246 test API liên quan đạt; 17 ca vận đơn
và 1 ca đăng ký tích hợp UI → Nest/PGlite đạt với Firebase fixture. Kiểm thêm
avatar Driver/Customer sau cập nhật #105; kết quả chi tiết trong báo cáo.
Typecheck API/web, lint web và build web đạt. Các cảnh báo lint API có sẵn
không được nới; bundle web vẫn có cảnh báo kích thước. Kiểm các migration
và OpenAPI giữ mọi path/schema của các nhánh. Không chạy `npm run check`
tổng thể hoặc tạo ảnh minh chứng theo yêu cầu người dùng.

Chưa deploy Cloud hoặc áp dụng migration. Khi triển khai cần đối chiếu tên
đầy đủ: `005-manual-dispatch-offers.sql` và `005-driver-avatars.sql` là hai file
khác nhau, cùng cần chạy một lần sau các phụ thuộc hiện có. Giữ nguyên
giới hạn Driver chưa tự gia hạn lease tự động và nghiệm thu GPS/Cloud thật.

[Báo cáo tích hợp](features/driver-auth-integration-20261204.md).

## Duyệt ảnh, minh chứng và khóa Driver — 04/12/2026

Theo yêu cầu người dùng, làm local trên `tuan-frontend`, chưa commit/push/merge.
Đã triển khai avatar chờ duyệt, ảnh camera theo bước lấy/giao, Customer báo cáo,
Admin xác minh/khóa/mở và bàn giao giữ nguyên trạng thái đơn đã lấy. Flag
`DRIVER_TRUST_ENABLED=false` mặc định; migration `008-driver-trust.sql` chưa
áp dụng Cloud. Không cần bật Cloud SQL để phát triển/test PGlite.

Phần chọn chế độ nhận đơn và các sửa đổi standby GPS trước đó đã gỡ theo
yêu cầu người dùng vì thành viên khác phụ trách. Không xóa backend điều phối
đã có; chỉ thêm kiểm tra Driver có avatar được duyệt và không bị khóa.
Giữ nguyên thay đổi sẵn có của người dùng ở env, tài liệu và load scripts.
Kênh nhắn chat kia trả `already has an active writer`; đã ghi
[ranh giới local](driver-trust-session-handoff-20261204.md), không coi là đã
gửi thành công hoặc tự nhận phần auth/session của chat kia.

`npm run check` đạt local: 201 Worker/shared/load + 2 health + 795 API +
809 web, 137 ca môi trường riêng bỏ qua; lint/typecheck/build đều đạt, còn
cảnh báo bundle web >500 kB và các cảnh báo lint có sẵn. Sau đó thêm kiểm
chặn đầu vào mảng/object, chạy lại lint/typecheck API và 16/16 test minh chứng.
UI/adapter/camera mới 23/23; tích hợp UI/Nest/PGlite 23/23 đạt.

Máy 8 GB gặp OOM khi WebAssembly biên dịch nhiều luồng: giới hạn một API
worker, một luồng biên dịch WASM và một web worker; không xóa/nới assertion
hoặc tăng timeout. Có một lượt tích hợp tìm kiếm Driver timeout ở giới hạn
15 giây; ca chạy riêng đạt, toàn bộ 23 ca chạy lại đạt. Ca 500 poller từng
timeout khi chạy nhiều worker cũng đạt sau khi giảm worker. Giữ các timeout
và tải kiểm thử ban đầu; không sửa test tìm kiếm hoặc giảm số đơn chuẩn bị.
Không chụp ảnh minh chứng theo yêu cầu, chưa kiểm camera vật lý/Cloud IAM hay
khóa đồng thời trên PostgreSQL native. [Bàn giao](../features/driver-trust.md).


## Push tuan và tích hợp develop1 — 04/12/2026

Theo yêu cầu mới, chuẩn bị/push từ worktree riêng `tuan`, ghép nền
`develop1@2473b08`; giữ nguyên Customer fixes và cơ chế một phiên Driver.
Không đưa chỉnh sửa env/tài liệu/load scripts sẵn có ở workspace gốc vào commit.
Không thêm phần chọn chế độ nhận đơn Driver do thành viên khác phụ trách.

Điểm giao được sửa trong module driver-trust: khóa/mở cũng thu hồi phiên
ứng dụng khi một phiên Driver đang bật, tránh lease cũ chặn đăng nhập sau
mở khóa. 17 ca minh chứng chạy cùng khóa phiên và 7 ca phiên hiện có đạt.
`npm run check` bản ghép đạt: 201 Worker/shared/load, 2 health, 806 API,
846 web (1.855 đạt), 137 ca môi trường riêng bỏ qua; lint/typecheck/build đạt.
Tích hợp đủ 26/26 ca đạt bằng năm tiến trình riêng tuần tự, heap 1 GB.
Lệnh chạy chung từng timeout hook khởi tạo PGlite 30 giây trên máy 8 GB;
không nới timeout hoặc giảm assertion/số ca. Giữ cảnh báo bundle >500 kB.
OpenAPI giữ đủ 38 path cũ, thêm 19 path và xác minh 193 tham chiếu mở rộng.
Chưa deploy, áp dụng SQL Cloud hoặc đổi IAM; DRIVER_TRUST_ENABLED vẫn tắt
mặc định, cần migration/quyền trước khi bật.

## Điều hướng cổng Driver ngày 04/12/2026

- Thanh bên trái trên desktop và thanh đáy trên điện thoại, với Trang chủ ở
  giữa. Vuốt ngang để đổi mục. Mục 1 và Mục 4 để dành cho nội dung sau.
- Hồ sơ chứa Lịch sử đơn hàng và thông tin tài khoản. Nút GPS nằm dưới trái.
  Ba chế độ nhận đơn nằm trong Đơn được gán, dùng API điều phối hiện có.
- Đạt 65 kịch bản local với Edge và Auth/API giả lập, gồm bố cục ở 320, 375,
  390 và 1440 px. `npm run check` đạt local với 1.913 test, 137 ca cần môi
  trường riêng được bỏ qua. Chưa nghiệm thu Cloud hoặc điện thoại thật.
  Tích hợp trực tiếp vào `develop1` theo yêu cầu trong phiên làm việc.
- Đã chặn đổi mục khi thao tác vuốt bắt đầu trong bản đồ Google Maps. Test
  local ở 390 px tái hiện lỗi trước khi sửa và xác nhận vuốt ngoài bản đồ
  vẫn đổi mục. Đạt 70 test Driver và adapter bản đồ với API/SDK giả lập.
  `npm run check` đạt local với 1.914 test, 137 ca cần môi trường riêng được
  bỏ qua. Bản sửa gộp trực tiếp vào `develop1` theo yêu cầu.

### Rút gọn điều hướng và đếm đơn Driver

- Cổng Driver còn **Đơn được gán**, **Trang chủ** và **Hồ sơ**. Chấm đỏ ở
  **Đơn được gán** đếm các đơn đang chờ phản hồi trên toàn bộ danh sách.
  Sau khi xem thông báo, số đơn vẫn hiển thị đến khi hết đơn chờ.
- Đạt 67 test Driver và 66 kịch bản Edge local với API giả lập. Đã kiểm
  ba mục ở 320, 375, 390 và 1440 px, thao tác vuốt ở 390 px và chấm đỏ
  ở 320 px. Chưa kiểm trên Cloud hoặc thiết bị thật.
- `npm run check` đạt local với 1.915 test, bỏ qua 137 ca cần môi trường
  riêng. Tích hợp trực tiếp vào `develop1` theo yêu cầu.

## Thống nhất thẻ đơn Driver ngày 04/12/2026

- Trang chủ dùng một danh sách **Đơn đang xử lý**. Bộ lọc và tìm kiếm dùng
  API02. Giao diện sắp xếp toàn bộ kết quả theo trạng thái và hạn giao rồi
  hiển thị 20 đơn mỗi trang. Lịch sử tiếp tục phân trang bằng cursor từ API.
- Đơn đang xử lý và đơn đã kết thúc dùng chung mẫu thẻ. Trường trống dùng
  `...`, địa chỉ dài được rút gọn và xem đầy đủ khi mở chi tiết đơn.
- Kiểm local đạt 100 test Driver, 26 ca tích hợp Nest/PGlite với Firebase
  giả lập và 65 kịch bản Edge với Auth/API giả lập. Đã so chiều rộng thẻ
  Trang chủ và Lịch sử, kiểm trường trống và địa chỉ dài ở 320, 390 và
  1440 px. Chưa nghiệm thu Cloud hoặc trên thiết bị thật.
- `npm run check` đạt local với 1.915 test và 137 ca cần môi trường riêng
  được bỏ qua. Đích tích hợp trực tiếp là `develop1` theo yêu cầu.

### Căn lại bố cục thẻ Driver

- Dùng chung khung thẻ cho Trang chủ, Đơn được gán và Lịch sử đơn hàng. Lưới
  giữ kích thước cột khi chỉ có một đơn. Vị trí người nhận, hạn giao và nút
  mở đơn được căn đều khi địa chỉ hoặc tên dài và khi có nhãn Quá hạn.
- Đạt 73 test Driver và 5 kịch bản Edge local với Auth/API giả lập ở 320, 390,
  1440 và 1860 px, gồm một thẻ Trang chủ, nhiều thẻ Lịch sử và đề nghị có nút
  phản hồi. Bộ Edge đầy đủ hết thời gian chờ ở ca vuốt sang Mục 4 trên cả
  bản gốc lẫn bản sửa. Chưa nghiệm thu trên Cloud hoặc thiết bị thật.
- `npm run check` đạt local với 1.915 test và 137 ca cần môi trường riêng
  được bỏ qua. Tích hợp trực tiếp vào `develop1` theo yêu cầu.

## Phục hồi REC01, manifest LT06 và ADR module GPS ngày 03/12/2026 (TV2)

- **Kịch bản REC01 (NF06):** Đã tạo tài liệu quy trình local & Cloud tại [worker-recovery-rec01.md](../features/worker-recovery-rec01.md) và script mô phỏng local [rec01-backlog-drain.mjs](../../infra/pubsub/rec01-backlog-drain.mjs). Chạy local với 3.750 mẫu / 500 Driver đạt 3.750/3.750 committed (`missingEvents: 0`, `nf06LocalPass: true`).
- **Manifest & đối chiếu LT06 (NF08):** Đã tạo manifest [lt06-manifest.json](../../infra/load/lt06-manifest.json), test tự động [lt06-reconcile.spec.ts](../../infra/load/lt06-reconcile.spec.ts) và hướng dẫn đối chiếu SQL [lt06-manifest-guide.md](../features/lt06-manifest-guide.md). Chạy `lt06-reconcile.spec.ts` đạt 1/1 (giữ đúng 4 dòng `location_history` first-write-wins, `current_locations` tiến đúng tới mẫu mới nhất `evt_lt06_04_new`).
- **ADR module GPS:** Đã chốt các quyết định kiến trúc (API08 tách ghi `202`, Streaming Pull, transaction + ACK sau commit, phân loại lỗi DLQ vs NACK, gộp ETA01 và `ETA_SPEED_KMH`) tại [adr-gps-module.md](../features/adr-gps-module.md).
- **Còn thiếu trên Cloud:** Chưa chạy REC01 thực tế (dừng `worker-service` 60 giây trên GCP) và chưa chạy LT06 trên Cloud SQL; cần phối hợp TV5 khi bật DB.

### Cập nhật tích hợp ngày 06/12/2026

Giữ nguyên công việc Driver/Customer trên develop1 và bổ sung phần TV2 từ
develop: manifest LT06, phép kiểm đối chiếu, script diễn tập local, ADR GPS
và hai biên bản Cloud ngày 04/12. Các mục “còn thiếu trên Cloud” ở báo cáo
ngày 03/12 là trạng thái tại thời điểm viết; kết quả sau đó xem
[REC01](../evidence/rec01-cloud-2026-12-04.md) và
[LT06](../evidence/lt06-cloud-2026-12-04.md).

REC01 Cloud đối chiếu 46 mẫu và xả backlog trong khoảng 4,84 giây từ lúc
container khởi động. Con số 3.750 mẫu trong script local là diễn tập dùng
Map trong bộ nhớ, không thay cho phép đo năng lực Worker/SQL trên Cloud.

Kiểm tra bản tích hợp ngày 06/12: `npm run check` đạt local với Worker 202,
e2e 2, API 865 và web 958 test (tổng 2.027); 137 ca cần môi trường riêng
được bỏ qua. Lint, typecheck và build đạt. Bản ghép không thay code ứng
dụng; chưa dùng kết quả local này thay cho nghiệm thu Cloud của bản phát hành.
