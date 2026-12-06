# Danh sách tính năng và trạng thái

## GPS — bổ sung bằng chứng Cloud REC01 và LT06, 06/12/2026

Tích hợp hồ sơ TV2 từ `develop`. Trong ca REC01 ngày 04/12, Worker ngừng
pull trong cửa sổ gửi 60 giây; 46 mẫu được nhận và đối chiếu đủ 46 dòng SQL,
xả backlog khoảng 4,84 giây từ lúc container khởi động. Ca LT06 cùng ngày
nhận 6 mẫu, lưu 4 dòng lịch sử và giữ một vị trí hiện tại mới nhất.
Môi trường và revision nằm trong [REC01](evidence/rec01-cloud-2026-12-04.md)
và [LT06](evidence/lt06-cloud-2026-12-04.md).

Manifest LT06, phép kiểm đối chiếu và ADR GPS được giữ nguyên từ nhánh TV2.
Script REC01 local dùng Map trong bộ nhớ; kết quả đó không phải phép đo
Worker/SQL trên Cloud.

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

## Đăng nhập Driver khi dùng API cũ — 04/12/2026

Web xác minh tài xế qua `/auth/me` rồi cho đăng nhập nếu API xác nhận chưa có
endpoint phiên (`404 RESOURCE_NOT_FOUND`). Khi CORS chặn `X-Driver-Session`, web
kiểm lại endpoint bằng Bearer token. Các lỗi khác vẫn chặn đăng nhập.
Kiểm local 48 ca auth với fixture và `npm run check` đạt (137 ca môi trường riêng
bỏ qua). Đã đối chiếu CORS và 404 trên API Cloud đang cấu hình cho web local.
Chưa kiểm đăng nhập Cloud với tài khoản thật.
[Luồng phiên Driver](features/customer-session-fixes.md#một-phiên-driver).

## Hồ sơ tài xế và làm mới tab Cài đặt — 05/12/2026

Bổ sung `GET /v1/drivers/me` trả hồ sơ tài xế chỉ đọc (`id`, `fullName`, `email`,
`phone`, `createdAt`) theo `BusinessUserGuard` và role `DRIVER`. Tab **Cài đặt**
tài xế được bố cục lại thành hai cột cân đối: cột trái hiển thị khối định danh
(ảnh đại diện, tên, huy hiệu vai trò, trạng thái hoạt động/thời gian tham gia),
danh sách thông tin **Họ và tên**, **Số điện thoại** (định dạng số Việt Nam),
**Email** cùng thẻ **Bảo mật tài khoản**; cột phải gồm **Chế độ nhận đơn**,
**Ảnh đại diện** (hoặc **Duyệt ảnh đại diện**) và **Phiên đăng nhập**.

Kiểm local: `npm run lint`, `npm run lint:web`, `npm run typecheck`,
`npm run typecheck --workspace=@parcelflow/api`, build `worker`/`api`/`web` đạt;
Worker/e2e `201 + 2` đạt (`8` skipped DB thật), API `865` đạt (`129` skipped DB
thật/emulator, gồm `driver-profile.spec.ts` `2/2` trên Nest HTTP + PGlite),
web `932` đạt (`77` file, gồm `driver-profile.spec.ts` `6/6` và
`DriverProfile.spec.tsx` `7/7`). Chưa chạy harness Edge do thiếu package
`playwright` trong môi trường; chưa triển khai hoặc nghiệm thu trên Cloud.
[Hướng dẫn tài xế](features/driver-shipments-handoff.md).

## Menu chế độ nhận đơn Driver — 04/12/2026
Nút cạnh GPS mở ba lựa chọn **Tự động nhận**, **Hỏi trước khi nhận** và **Tạm ngừng nhận**. Driver lựa chọn qua API và tự gia hạn AUTO/CONFIRM khi đang chia sẻ GPS. Tất GPS gửi chế độ đã chọn và báo dùng chia sẻ cho API.
`npm run check` local đạt 1.819 test, bỏ qua 137 ca môi trường riêng.
Edge với API giả lập ở 320/390/1440 px, sáng/tối. Chưa kiểm Cloud.
[Hướng dẫn Driver](features/driver-shipments-handoff.md#phần-hỏi-đề-nghị-phân-công).

## Thống kê đơn đã kết thúc của tài xế — 05/12/2026

Hai thẻ **Đang giao** và **Chờ lấy hàng** trên **Trang chủ** có nền chuyển
từ trắng sang xanh dương và vàng hổ phách về phía số đếm. Đã kiểm bố cục
và thao tác lọc trên Edge local với Auth/API giả lập ở 320, 390, 1440 và 1860 px.

Tab **Lịch sử** có hai thẻ **Giao thành công** và **Giao thất bại** thay ô
chọn trạng thái. Bấm thẻ để lọc đơn, bấm lại để bỏ lọc. API đếm toàn bộ đơn
đã kết thúc của tài xế, nên số trên thẻ giữ nguyên khi tìm kiếm hoặc phân
trang. Đề nghị từ chối, hết hạn hoặc hủy nằm trong mục **Lượt gán đã kết thúc**.
Khi API thống kê chưa có trên máy chủ, web đọc hết các trang danh sách theo
hai trạng thái giao hàng để tính cùng số đếm.
Thẻ **Chờ phản hồi** ở tab **Đơn mới** dùng nền tím nhạt và chuyển sang tông
đậm hơn khi có đơn cần xác nhận. Chỉ hiển thị số đếm cạnh nhãn.

`npm run check` đạt local với 1.991 test, 137 ca bỏ qua theo môi trường.
Đạt 20/20 ca tích hợp UI–Nest HTTP–PGlite với Firebase giả lập và 72/72 kịch
bản Edge với Auth/API giả lập. Đã kiểm hai thẻ Lịch sử ở 320, 390, 1440 và
1860 px và các trạng thái của thẻ Đơn mới. Chưa triển khai hoặc nghiệm thu Cloud.
[Hướng dẫn tài xế](features/driver-shipments-handoff.md#tìm-đơn-được-phân-công).

Sau khi cập nhật màu Trang chủ và hỗ trợ API cũ cho Lịch sử,
`npm run check` đạt local với 2.004 test và 137 ca bỏ qua theo môi trường.
Đạt 20/20 ca tích hợp UI–Nest HTTP–PGlite và 74/74 kịch bản Edge local, gồm
trường hợp thiếu route thống kê, lọc trạng thái, tìm kiếm, phân trang và hiển thị
số đếm ở tab Đơn mới.

## Tìm kiếm trên cả 3 tab Driver — 05/12/2026

Thống nhất thanh tìm kiếm trên cả ba tab **Trang chủ**, **Đơn mới** và **Lịch sử**:
tab **Đơn mới** hỗ trợ tìm theo địa chỉ lấy/giao và tên người nhận giống hai tab
còn lại (thêm `POST /v1/driver/dispatch-availability/offers/search`), và cả ba tab
đều khớp chuỗi con (một đoạn) của mã đơn, địa chỉ lấy/giao hoặc tên người nhận
(không phân biệt dấu tiếng Việt và hoa thường). Kiểm local (`npm run check` theo
từng workspace + loopback: 1.988 test đạt, 137 skipped theo môi trường DB thật/emulator;
tích hợp UI/Nest/PGlite `shipment-flow.spec.tsx` 19/19 đạt; lint/typecheck/build đạt).
Chưa deploy hoặc nghiệm thu trên Cloud.

## Bản đồ điểm dừng cho tài xế — 05/12/2026

Thêm **Bản đồ** giữa **Trang chủ** và **Cài đặt**. Mỗi đơn đang xử lý có một
ghim tại điểm lấy hoặc giao cần đến. Chạm ghim hoặc chọn trong danh sách để
xem địa chỉ, mở tuyến xe máy và đi tới chi tiết đơn. Bản đồ ưu tiên đơn đang
giao theo hạn và giữ ghim khi thiếu GPS hoặc lỗi tính tuyến.

Đã kiểm Edge local ở 320, 375, 390 và 1440 px với Auth/API giả lập và nền
OpenFreeMap thật. Đã kiểm chọn ghim, tuyến, quãng đường/thời gian và quay từ
chi tiết về đúng điểm dừng. Bộ hồi quy Edge đạt 72/72 kịch bản.
`npm run check` local đạt 1.986 test, 137 ca bỏ qua theo môi trường. Chưa
nghiệm thu bản này trên Cloud hoặc điện thoại thật.
[Hướng dẫn tài xế](features/driver-shipments-handoff.md#bản-đồ-điểm-dừng).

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

Backend trước sửa là `backend-service-00049-wc8`, chưa có key tính tuyến. Đã build image từ develop1@4e335d6, dùng secret VIETMAP và triển khai backend/web đồng bộ sau khi người dùng đồng ý. Revision `backend-service-00050-7zs` nhận 100% traffic. Báo giá production 200: tuyến xe máy 3.971,4 m, cước 25.000đ; hai lượt kiểm tra dùng cùng một báo giá thử, không tạo đơn. Web public khớp bundle build và hỗ trợ nguồn giá VIETMAP; chưa quay full demo. Gate local 1.984 test / 137 skipped, tích hợp 27/27 đạt. Biên bản: [nghiệm thu Cloud](evidence/pricing-cloud-20261205/report.md).


## Chế độ nhận đơn trong Cài đặt tài xế — 04/12/2026

**Cài đặt → Chế độ nhận đơn** hiển thị ba nút **Tự động**, **Xác nhận** và
**Tạm dừng** trên một hàng, có dấu chọn cho chế độ hiện tại và mốc 30 giây
cho **Xác nhận**. Đã kiểm bố cục ở 320, 375, 390 và 1440 px bằng Edge local
với Auth/API giả lập. Ca thao tác trên Edge xác nhận đổi đủ ba chế độ và
gia hạn điều phối sau khi chuyển sang **Lịch sử**.
[Hướng dẫn tài xế](features/driver-shipments-handoff.md).

## TV6 — Customer: nhập nhanh và giữ địa chỉ, 04/12/2026

Sửa đổi điểm bản đồ không xóa quận/phường; kết quả tra ngược thiếu được giữ
để kiểm tra thay vì ghi đè. Kết nối geocoding local dùng VIETMAP, nghiệp vụ vẫn
Cloud. Thêm nhập nhanh cho bên gửi/bên nhận bằng libphonenumber-js: tách tên,
SĐT, địa chỉ, ghi chú; không gửi thông tin liên hệ sang dịch vụ bản đồ, không
tự tạo đơn. Ví dụ dùng Đại học UET Kiều Mai theo yêu cầu. Gate local đạt 1.959 test,
137 skipped; tích hợp UI/client–Nest–PGlite 27/27 đạt. Chưa push/deploy.
[Bàn giao](features/customer-quick-fill.md).


## TV6 — thay bản đồ trên local, 04/12/2026

Theo yêu cầu Đạt, nhánh local từ develop1@d6a097d dùng OpenFreeMap cho ba cổng,
VIETMAP v4 cho địa chỉ và tuyến xe máy. Giữ UI Driver của Quang và pipeline GPS.
Báo giá mới ghi nguồn VIETMAP; vẫn đọc bản giá Google cũ. Chỉ đường kiểm tài xế
sở hữu đơn, lấy điểm đến từ SQL theo trạng thái và dùng ngân sách route chung.

Gate toàn repo đạt 1.937 test / 137 skipped theo môi trường, tích hợp client/UI →
Nest → PGlite 27/27 đạt. Đã gọi VIETMAP thật cho địa chỉ/reverse/tuyến mẫu Hà Nội;
Chrome tải nền thật và vẽ tuyến màu cam ở khung 390 px. Chưa nghiệm thu Cloud,
chưa push/PR/deploy. Key chỉ trong apps/api/.env gitignored. TV5 cần triển khai
API và web đồng bộ khi nhóm cho phép. [Bàn giao](features/vietnam-maps.md).

## Bảo mật hồ sơ tài xế — 04/12/2026

**Cài đặt → Bảo mật tài khoản** có **Đổi email** và **Đổi mật khẩu** cho tài
khoản tài xế dùng email và mật khẩu. Hai thao tác yêu cầu mật khẩu hiện tại.
Firebase cập nhật email sau khi tài xế mở liên kết gửi đến địa chỉ mới.
Đạt 5/5 test Hồ sơ với Firebase giả lập. Hai hộp thoại đã được kiểm trên
Edge ở 320 và 1440 px với Auth/API giả lập. `npm run check` trên bản tích
hợp đạt 1.969 test local, bỏ qua 137 ca cần môi trường riêng. Chưa nghiệm
thu gửi thư và xác nhận email trên Firebase Cloud.
[Hướng dẫn sử dụng](features/driver-shipments-handoff.md#bảo-mật-tài-khoản).

## Đơn đang xử lý trên cổng Driver — 04/12/2026

Trang chủ đặt dòng lời chào phía trên tiêu đề **Đơn đang xử lý**, tiếp theo là
hai thẻ thống kê số đơn **Đang giao** và **Chờ lấy hàng** (bấm trực tiếp vào
từng thẻ để lọc hoặc bỏ lọc danh sách), rồi đến thanh tìm kiếm tự lọc khi gõ
(debounce 300 ms, nút xóa nhanh `×`) và nút icon làm mới nằm trên một hàng
phía trên danh sách đơn. **Lịch sử** có bộ lọc trạng thái kết thúc.
Đơn đang giao đứng trước đơn chờ lấy, với hạn giao sớm ở đầu mỗi nhóm.

Cả ba màn dùng chung `DriverOrderCard`. Trang chủ hiển thị hành trình, người
nhận và nút mở chi tiết. **Đơn mới** hiển thị cước thu gọn, đồng hồ đếm
ngược và nút **Chấp nhận** / **Từ chối**. **Lịch sử** hiển thị hạn
giao và nút **Xem đơn**, với kiểu thẻ gọn hơn cho lượt gán đã kết thúc. Các thẻ
dùng toàn chiều rộng danh sách và xếp dọc nội dung trên màn hình hẹp.

Chi tiết đơn hiển thị tuyến lấy/giao, thông tin người nhận và bước xác nhận phù
hợp với trạng thái của đơn. Cước và lịch sử trạng thái nằm trong mục có thể mở
rộng. Bản chốt đạt `npm run check` local và 66/66 kịch bản Edge với Auth/API
giả lập, gồm cả thanh đầu mobile và công tắc GPS. Cloud và điện thoại thật
còn chờ nghiệm thu. [Hướng dẫn sử dụng](features/driver-shipments-handoff.md#đơn-đang-xử-lý).

## Điều hướng cổng Driver — 04/12/2026

Driver dùng thanh bên trái trên desktop. Trên điện thoại có thanh đầu trang
(logo ParcelFlow bên trái và nút chia sẻ GPS bên phải) cùng thanh điều hướng
ở đáy màn hình. **Lịch sử** đứng trên cùng ở thanh bên desktop và
ngoài cùng bên trái ở thanh điều hướng điện thoại, theo sau là **Đơn mới**,
**Trang chủ** và **Cài đặt**. Có thể chạm hoặc vuốt ngang để đổi mục. Trang chủ
mở mặc định. Tab **Cài đặt** dùng biểu tượng bánh răng, đã kiểm trên Edge local
với Auth/API giả lập ở 320, 375, 390 và 1440 px. Trang Cài đặt dùng hai cột trên
desktop, gộp thành một cột ở 960 px trở xuống. Trang có thông tin tài khoản,
phiên đăng nhập và ảnh đại diện. Khi bật `DRIVER_TRUST_ENABLED=true` thì hiện
**Duyệt ảnh đại diện**. Cảnh báo GPS hiển thị trong banner riêng.

Tab **Đơn mới** dùng tiêu đề trang để đặt tên cho danh sách chờ phản hồi.
Ô tìm kiếm cách thẻ **Chờ phản hồi** 20 px như ở **Trang chủ**. Tab **Lịch sử**
hiển thị hai nhóm **Đơn đã kết thúc** và **Lượt gán đã kết thúc** dưới bộ lọc.
Đã kiểm bố cục này trên Edge local với Auth/API giả lập ở 320–1440 px.

Đã kiểm các nhãn, bố cục, thao tác vuốt và thông báo đơn mới qua 6 kịch bản
Edge local với Auth/API giả lập ở 320–1440 px. Đạt 48 test local cho danh sách
đơn và cài đặt. `npm run check` đạt 1.969 test, bỏ qua 137 ca cần môi trường riêng.

**Đơn mới** hiển thị thẻ thống kê số đơn **Chờ phản hồi**
ngay dưới tiêu đề (đếm theo mã đơn khác nhau trên toàn bộ trang, cập nhật
ngay khi tài xế chấp nhận/từ chối) và chấm đỏ kèm tổng số đơn chờ phản hồi.
Trên desktop, nút chia sẻ GPS nằm ở cuối thanh bên trái. Giao diện
Driver dùng bảng màu sáng. Vuốt bắt đầu trong vùng bản đồ Google Maps không
đổi mục. Đã kiểm local bằng test giả lập thao tác chạm ở chiều rộng 390 px.

`npm run check` đạt local với 1.914 test, 137 ca cần môi trường riêng được bỏ
qua. Đạt 65 kịch bản local trên Edge với Auth/API giả lập, gồm bố cục ở 320,
375, 390 và 1440 px.
Kiểm vuốt ngang và cuộn dọc, vị trí GPS, lưu ba chế độ, gia hạn điều phối khi
đang ở Hồ sơ, đổi ảnh và mở lịch sử. Chưa kiểm trên Hosting hoặc thiết bị thật.
Đợt rút gọn còn ba mục đạt 67 test Driver và 66 kịch bản Edge local với
API giả lập. Đã kiểm điều hướng ở 320–1440 px, vuốt ở 390 px và chấm đỏ
ở 320 px khi có đơn mới, sau khi xem thông báo và khi hết đơn chờ phản hồi.
`npm run check` đạt local với 1.915 test, bỏ qua 137 ca cần môi trường riêng.

Đợt tách tab **Lịch sử** đạt 66/66 kịch bản Edge local với Auth/API
giả lập ở 320–1860 px. Bộ tích hợp luồng đơn đạt 17/17 với Nest HTTP, PGlite và
Firebase giả lập. `npm run check` đạt local với 1.922 test, bỏ qua 137 ca cần
môi trường riêng. Chưa nghiệm thu trên Cloud hoặc điện thoại thật.
[Hướng dẫn sử dụng](features/driver-shipments-handoff.md).

## Chẩn đoán lỗi tạo phiên Driver — 04/12/2026

Web báo dịch vụ đăng nhập tạm gián đoạn khi API trả 503. API ghi mã lỗi
được phép ghi khi truy vấn phiên thất bại. Kiểm local với Firebase giả lập
và PGlite đạt 104 test web auth và 8 test API phiên Driver. Ca thiếu bảng
xác nhận POST tạo phiên trả 503 và có thể thử lại sau khi khôi phục bảng.
`npm run check` đạt local với 1.905 test, 137 ca cần môi trường riêng bỏ qua.
Đã ghi nhận 503 từ Cloud Run trên web local. Nguyên nhân SQL cụ thể và kết quả
khôi phục đăng nhập Cloud còn chờ xác minh.
[Hướng dẫn kiểm tra](features/customer-session-fixes.md#đăng-nhập-nhận-503-khi-tạo-phiên-driver).
## Trang lịch sử đơn hàng Driver — 04/12/2026

Menu ảnh đại diện mở **Lịch sử đơn hàng** tại `/driver/history`, gồm đơn đã
kết thúc và lượt gán đã đóng. Tổng quan có hai tab **Đơn đang xử lý** và
**Đơn chờ xử lý**. Đường dẫn cũ `/driver?view=history` chuyển sang trang mới.

`npm run check` local trên base `develop1@2473b08` đạt 1.815 test, bỏ qua 137 ca
cần môi trường riêng.
Kiểm Edge với Auth/API giả lập ở 320, 390 và 1440 px. Cả ba ca mở lịch sử bằng
bàn phím, vào chi tiết và quay lại đều đạt. Ca bố cục thanh đầu trang ở 320 px
của bộ kiểm tra trình duyệt cũng thất bại trên bản gốc. Chưa kiểm Cloud.
[Hướng dẫn Driver](features/driver-shipments-handoff.md#lịch-sử-đơn-hàng).

## Duyệt ảnh và minh chứng tài xế — 04/12/2026

Đã triển khai local FE/API/SQL: avatar chờ Admin duyệt, selfie + kiện hàng khi
lấy, ảnh kiện hàng khi giao thành công, Customer báo cáo đúng lần phân công,
Admin xác minh/khóa/mở và bàn giao đơn đang giữ. Giữ ảnh đã duyệt theo từng
lần phân công; lỗi đồng bộ Firebase vẫn chặn Driver. Mặc định tắt bằng
`DRIVER_TRUST_ENABLED`; chưa deploy Cloud, chạy migration hoặc sửa IAM.
Đã gỡ toàn bộ phần chọn chế độ nhận đơn/standby GPS do chat này thêm trước đó
theo yêu cầu mới nhất; thành viên khác phụ trách phần đó.

Kiểm local: `npm run check` đạt (201 Worker/shared/load, 2 health, 795 API,
809 web; 137 ca cần môi trường riêng bỏ qua). Kiểm bổ sung API minh chứng
24/24 (17 minh chứng cùng khóa phiên + 7 phiên Driver), UI/adapter/camera mới
23/23 và tích hợp UI/Nest/PGlite 26/26 đạt khi chạy từng suite riêng.
Còn cảnh báo bundle >500 kB; chưa nghiệm thu Cloud/camera vật lý/PostgreSQL
native đồng thời. Sau ca chặn đầu vào mảng/object đã chạy lại lint, typecheck
API và 16 test nghiệp vụ. Không chụp ảnh. Bản tích hợp `tuan` giữ các sửa
Customer/phiên Driver của `develop1`; kết quả kiểm bản ghép ghi ở tuần 11.
[Quy trình và triển khai](features/driver-trust.md) ·
[Hợp đồng bổ sung](contracts/driver-trust.openapi.json) ·
[Ranh giới hai chat](coordination/driver-trust-session-handoff-20261204.md).
## Báo giá giao hàng và Google — 04/12/2026

Biên lai tạo đơn đã tự tính sau khi ngừng nhập 1,2 giây, bỏ thao tác xem giá.
Giữ xác nhận gửi đơn, hủy giá cũ khi sửa form, không chuyển focus. Cache tuyến
5 phút mỗi API instance giảm gọi Google khi chỉ đổi số đo/liên hệ. Local 31 test
form, 13 test báo giá và 1 ca UI/Nest/PGlite đạt; lint/typecheck/build liên quan
đã kiểm. Chưa push/deploy bản biên lai, chưa kiểm Google thật.

Theo yêu cầu nâng cấp của Tuấn: Google Maps JavaScript cho bản đồ, Geocoding
qua proxy có xác thực, Routes phía backend cho khoảng cách tính cước. Customer
nhập cân/kích thước thật, xem giá rồi xác nhận tạo đơn; lưu bản giá và chia
20% hệ thống / 80% tài xế trong transaction. Chưa có thanh toán. Giữ pipeline
GPS và quyền nghiệp vụ. Đơn cũ chưa có giá không hiển thị 0đ.

Kiểm local với Google/Firebase fixture và SQL PGlite: 219 test web liên quan,
110 test API liên quan và 17 ca tích hợp UI → Nest → SQL. Lint, typecheck API/web
và build API/web đã kiểm; web còn cảnh báo bundle có sẵn. Không chạy lại gate
toàn repo hoặc chụp ảnh theo yêu cầu người dùng; chưa nghiệm thu Google thật/Cloud.
Trước deploy cần migration 009, quyền SQL và key/quota Google đúng môi trường.
[Bàn giao và cấu hình](features/shipment-pricing.md).

## Customer và khóa phiên Driver — nhánh riêng 04/12/2026

`tuan-customer-session-fixes` sửa tìm tên/SĐT, overview toàn bộ đơn active,
địa chỉ mặc định server, đồng bộ đã đọc và khôi phục tên/ảnh Customer ở mọi route.
Thêm khóa phiên Driver phía API/web, không đổi luồng avatar/minh chứng của agent
khác. Các test phần việc đã chạy local; kết quả gate tổng thể ghi ở
[bàn giao](features/customer-session-fixes.md). Chưa deploy/kiểm Cloud.
Khóa Driver chỉ có hiệu lực trên API sau migration 006, cấp quyền SQL và bật
`DRIVER_SINGLE_SESSION_ENABLED=true`; cả cờ này và `AUTO_DISPATCH_ENABLED` nay
mặc định true theo yêu cầu merge develop1. Cần migration/quyền trước khi deploy.

Gate trước đổi mặc định runtime `npm run check` đạt local: 1813 test đạt, 137 ca môi trường riêng skipped;
lint/typecheck/build đạt. Tích hợp SQL/HTTP: 23 ca cũ và 3 ca Customer mới đã kiểm.
Sau đổi runtime: 90 test API liên quan, 6 ca tích hợp và typecheck/build API/lint đạt.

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

## Driver phản hồi đề nghị phân công — 04/12/2026

Cổng Driver có đề nghị ở **Đơn mới**, đơn đang xử lý ở **Trang chủ** và
đơn đã kết thúc ở **Lịch sử**. Cổng Admin gửi đề nghị thủ công cùng
luồng xử lý với đề nghị tự động ở chế độ CONFIRM.
Cổng Driver có **Đơn đang xử lý**, **Đơn chờ xử lý** và trang **Lịch sử đơn hàng**. Cổng Admin
gửi đề nghị thủ công cùng luồng xử lý với đề nghị tự động ở chế độ CONFIRM.
Driver có 30 giây theo giờ máy chủ để nhận hoặc từ chối. Lịch sử phân biệt
**Đã từ chối** và **Hết thời gian phản hồi**.

`npm run check` đạt local với 1.746 test, 137 ca cần môi trường riêng được bỏ
qua. Tích hợp web qua Nest/PGlite đạt 23/23 với Firebase giả lập.
Chưa áp dụng migration 005 hoặc nghiệm thu trên Cloud.
[Bàn giao Driver](features/driver-shipments-handoff.md#phản-hồi-đề-nghị-phân-công).

## Ảnh đại diện Driver — 04/12/2026

Mở **Cài đặt** → **Đổi ảnh đại diện** để chọn ảnh JPG, PNG
hoặc WebP tối đa 2 MiB. Ảnh lưu riêng theo tài xế, hiển thị ngay sau khi lưu
và sau khi tải lại. Khi chưa tải ảnh lên, ứng dụng dùng ảnh hồ sơ Firebase hoặc
chữ cái theo tài khoản. Đạt local `npm run check`, 3 ca API ảnh qua Nest/PGlite
với Firebase giả lập và 60 kịch bản Edge với Auth/API giả lập ở 320–1440 px.
Cloud cần áp dụng SQL 005 trước khi triển khai API và nghiệm thu.
[Hướng dẫn Driver](features/driver-shipments-handoff.md).

## Tích hợp Customer vào develop1 — 04/12/2026

Merge `tuan-frontend` cùng API Customer và tự động phân công đã có trên
`develop1`. Giữ cả hai module Customer, mọi route/hợp đồng cũ và nguyên logic
tự động phân công. Kiểm local 221 test API liên quan qua Nest/PGlite với
Firebase fixture, typecheck API/web đạt. Năm file SQL 001/002/hai file 003/004
chạy chung trong PGlite; OpenAPI giữ route/schema của cả hai nhánh.
Không chạy lại kiểm tổng thể hoặc chụp ảnh theo yêu cầu người dùng. Chưa deploy Cloud.

Nâng cấp sản phẩm ngày 04/12/2026 theo yêu cầu người dùng: backend có
`GET/PATCH /v1/customer/profile` và `GET /v1/customer/overview`. Hồ sơ đọc tên/điện
thoại nghiệp vụ, chỉ sửa trường được phép; tổng quan tính toàn bộ đơn đúng chủ,
tìm được đơn đang xử lý ngoài 20 đơn gần nhất. 64 test Nest HTTP/PGlite đạt với
Firebase fixture, gồm schema enum Cloud riêng. `npm run check` chạy lại đạt:
201 Worker/shared/load, 2 health, 595 API, 695 web (137 skipped theo điều kiện).
Lượt đầu timeout ở test Worker LT06 cũ, chạy riêng 2/2 và gate lại đạt mà không
sửa test/timeout. Chưa kết luận Cloud. Không sửa frontend.
Integration hiện có UI → Nest HTTP → PGlite đạt 19/19 sau bổ sung module Customer.
[Contract và roadmap mới](features/product-upgrade.md) · [Bàn giao](features/customer-api-handoff.md).

## Customer: tải hồ sơ và bỏ trang địa chỉ riêng — 04/12/2026

Đã bỏ trang địa chỉ độc lập và link trong avatar; URL cũ redirect replace về
hồ sơ. Tách tải hồ sơ/địa chỉ, có lỗi/thử lại địa chỉ riêng và không ghi đè
địa chỉ chưa tải được. Phân biệt settings404 với hết phiên/kết nối trong UI.
Chẩn đoán phiên Customer trên web local: API Cloud đang dùng trả404 cho các
endpoint hồ sơ mới; cần triển khai API Customer và SQL003/004 trước khi tải
hồ sơ được trên môi trường đó. Chưa deploy hoặc áp dụng SQLCloud.
62 test web liên quan, lint/typecheck web đạt local; không kiểm tổng thể.
[Phạm vi và chẩn đoán](features/customer-profile.md).

## Đăng nhập/đăng ký màu cam — 04/12/2026

Đã triển khai local hai màn hình màu cam, ảnh chung và desktop 50/50; form
420px, đăng ký 5 trường đúng hợp đồng backend. Đăng nhập chỉ dùng email, có
ghi nhớ phiên, quên mật khẩu, Google/Facebook qua Firebase; vẫn chờ backend
xác minh role. Bỏ intro khi mở web. Không tự thay cấu hình OAuth/Cloud.
65 test auth liên quan, lint và build web đạt local; DOM 1366×768 và mobile390
đã kiểm, không chụp ảnh, chưa chạy kiểm tổng thể theo yêu cầu người dùng.
Test đăng ký UI → Nest → PGlite riêng đạt 1/1 với Firebase fixture.
[Phạm vi, cấu hình và giới hạn](features/auth-orange.md).

## Hồ sơ Customer và backend — 04/12/2026

Đã triển khai local giao diện hồ sơ theo mẫu với sidebar hai tab, sửa thông
tin cá nhân/tên cửa hàng, upload/xóa ảnh và địa chỉ lấy hàng kèm tọa độ qua API.
Đổi mật khẩu dùng Firebase xác thực lại; không giả trạng thái SĐT đã xác thực.
SQL 004 bổ sung settings/ảnh riêng tư, chưa áp dụng Cloud. Không can thiệp gán đơn.
[Phạm vi và triển khai](features/customer-profile.md).
Kiểm liên quan local: 95 test API Customer qua Nest HTTP/PGlite với Firebase
fixture, 103 test web; typecheck API/web và lint web đạt. DOM desktop gọn
trong viewport; mobile 390px không tràn ngang. Không chụp ảnh minh chứng.
Chưa chạy lại kiểm tổng thể theo yêu cầu người dùng; chưa nghiệm thu Cloud.

## Customer API tự phục vụ — 04/12/2026

Đã triển khai API hồ sơ, địa chỉ mặc định, unread count/receipt và tìm đơn theo
mã, tên hoặc SĐT. Có schema bổ sung 003, quyền theo Customer hiện tại và batch
receipt atomic. Không đổi luồng tạo/phân công hoặc tự động gán đơn. Chưa deploy
Cloud hoặc chuyển frontend từ localStorage sang API mới.
[Phạm vi, hợp đồng và kiểm chứng](features/customer-api.md).
Kiểm local đạt `npm run check`: 201/2/608/727 test, 137 skipped; có 77 ca
Customer API qua Nest HTTP/PGlite và kiểm OpenAPI 12 mẫu. Firebase là fixture.
Hồi quy web → Nest/PGlite đạt 19/19; không nâng trạng thái Cloud.

## Layout Customer thống nhất — 04/12/2026

Đã triển khai local: mọi trang `/customer` dùng layout chung sáng, navbar ba
tab, CTA than đậm và avatar dropdown. Đường dẫn Lịch sử chuyển về Đơn hàng,
giữ bộ lọc. Có hồ sơ từ tài khoản hiện có, badge chưa đọc và địa chỉ mặc định
lưu riêng từng tài khoản trên trình duyệt theo lựa chọn người dùng. Địa chỉ
điền sẵn vào form tạo đơn; giao diện dùng tiếng Việt và ẩn mã tài khoản nội bộ.
Tổng quan đã chỉnh theo ảnh: lời chào `fullName`/“bạn”, hero tiếng Việt,
copy mã vận đơn có phản hồi và giữ bốn bước giao hàng. Các lời gọi API và tìm
kiếm hiện có giữ nguyên; tìm theo tên/SĐT chờ Customer API.
Kiểm local đạt `npm run check`: 201/2/531/727 test, 137 skipped; Chrome fixture
390/768/1366px đạt; integration Nest/PGlite 19/19. Firebase/địa chỉ là fixture.
Chưa deploy hoặc nâng trạng thái Cloud. [Chi tiết và kiểm tra](features/customer-frontend.md#layout-customer-thống-nhất--04122026).

Đăng ký Customer (yêu cầu bổ sung 03/12/2026): backend có
`POST /v1/auth/register-customer`, xác minh Firebase, liên kết DATA01 và cấp claim
CUSTOMER cố định; retry không tạo trùng, không đổi quyền tài khoản hiện có.
28 test đăng ký Nest HTTP/PGlite với Firebase fixture đạt; chưa nghiệm thu Cloud.

Frontend có `/register` và liên kết từ đăng nhập, form Customer cùng theme,
validation và thử lại sau lỗi; hoàn tất quay về đăng nhập với thông báo thành công.
Gate toàn repo đạt (201/2/531/695, 137 skipped), integration 19/19; Chrome
390/1440px sáng/tối đạt với Firebase fixture và API/SQL local thật.
[Đặc tả, triển khai và ảnh](features/customer-registration.md). Chưa deploy Cloud.

TV3 ngày 04/12/2026: đưa bộ frontend local vào nhánh `tuan` từ `develop1@f59e514`:
phân công chọn tài xế trước, xác nhận trong dialog, tải thêm khi cuộn và xếp các
đơn đã tải theo khoảng cách; bản đồ rộng, bộ lọc gọn và marker xe theo trạng thái
GPS tạm quy ước. Giữ các cập nhật Driver trên develop1 bằng merge ba chiều.
Gate `npm run check` local đạt (201 Worker/shared/load, 2 health, 503 API,
679 web; 137 ca cần môi trường riêng bị bỏ qua). Chưa deploy Hosting.

Cùng lượt tích hợp: đăng nhập/intro dùng ảnh xe nền trong suốt, form gọn hơn,
nút sáng/tối lưu riêng và giữ dữ liệu nhập; vạch màu Admin/Customer theo vai trò.
Integration UI → Nest HTTP → PGlite đạt 18/18 trên bộ frontend kết hợp này.
Đăng ký Customer mới đang được giữ riêng, chưa nằm trong hai commit UI.

Mỗi dòng là một tiêu chí nghiệm thu (AC) của đặc tả v1.4. Chỉ đổi trạng thái khi lệnh kiểm tra đã chạy đạt trong đúng môi trường ghi ở cột đó. Cập nhật file này trong cùng PR với thay đổi code.

Trạng thái: `chưa có` · `đang làm` · `local` (đạt trên máy, PostgreSQL thật hoặc mock như ghi chú) · `cloud` (đạt trên môi trường Cloud, kèm revision).

UI02 ngày 04/12/2026: Trang chủ Driver mở đầu bằng dòng “Chào buổi …, tên”
theo giờ thiết bị. Nếu tài khoản chưa có tên, lời chào dùng “bạn”.
Đạt local với `npm run check` và 65 kịch bản Edge dùng Auth/API giả lập, gồm
lời chào sáng, chiều và tối ở các kích thước từ 320 đến 1440 px. Còn kiểm trên Hosting.
[Hướng dẫn Driver](features/driver-shipments-handoff.md#lời-chào-trang-chủ).

UI02 ngày 04/12/2026: Driver bật/tắt GPS bằng nút ghim ở góc dưới trái.
Nút bị khóa khi còn đơn `PICKED_UP` và mở khóa khi đơn đang giao cuối cùng
kết thúc. Thông báo GPS và nút thử lại chỉ hiện ở đầu trang khi cần.
Đạt local với 154 ca Driver/GPS và 60 kịch bản Edge, dùng Auth/API
và tọa độ giả lập. `npm run check` đạt local. Còn nghiệm thu trên Hosting.
[Hướng dẫn GPS](features/driver-dashboard-gps.md#nút-chia-sẻ-gps-ở-góc-dưới-trái-04122026).

UI02 ngày 04/12/2026: Bỏ nút **Đơn hàng** trên thanh đầu trang Driver.
Danh sách **Đơn được phân công** nằm trong trang tổng quan. Edge local đạt
60 kịch bản với Auth/API giả lập, gồm kiểm bố cục ở 320, 375, 390 và 1440 px.
`npm run check` đạt local. Còn kiểm trên Hosting.
[Bàn giao Driver](features/driver-shipments-handoff.md).

TV4 ngày 02/12/2026 chạy baseline LT01 trên Cloud với
`backend-service-00045-qwt` và `worker-service-00037-mzz`. Cửa sổ đo đủ 10 phút
ở 62,5 event/s, API chấp nhận 37.500/37.500 request. **NF05 không đạt** với p95
647,20 ms so với ngưỡng dưới 150 ms. Cloud SQL xác nhận đủ 45.000 mẫu commit
trong cả lượt, gồm 37.500 mẫu của cửa sổ đo. Kết luận NF01 chờ đối chiếu tiêu
chí đặc tả v1.4. [Báo cáo baseline](evidence/gps-ingest-load/week-11-baseline.md).

UI02 ngày 03/12/2026: Driver tìm theo mã vận đơn đầy đủ hoặc một phần địa chỉ
lấy, địa chỉ giao hay tên người nhận, có dấu hoặc không dấu. Kết quả áp dụng
bộ lọc trạng thái và có phân trang. Sau khi cập nhật PR #97 theo `develop1`
ngày 04/12, đạt local 22/22 ca tích hợp Nest/PGlite với Firebase giả lập và
58/58 kịch bản Edge với Auth/API giả lập. Còn nghiệm thu trên Hosting.
[Hướng dẫn tài xế](features/driver-shipments-handoff.md#tìm-đơn-được-phân-công).

AC04/UI02 ngày 04/12/2026: khi mở lại đơn đang giao, cổng Driver tự gọi định vị
và để trình duyệt hỏi quyền nếu cần. Mục **Trạng thái GPS** chỉ hiện một nút
thử lại cho bước cần xử lý. Đạt local 23/23 ca phiên GPS và 59/59 kịch bản Edge
với Auth/API và tọa độ giả lập. `npm run check` đạt với 1.372 ca, 137 ca cần
môi trường riêng được bỏ qua. Còn kiểm trên Hosting và điện thoại thật.
[Hành vi GPS](features/driver-dashboard-gps.md#chia-sẻ-vị-trí-tự-động-02122026).

AC07/UI02 ngày 03/12/2026: Driver có thể chọn nhanh lý do giao thất bại hoặc
nhập lý do khác. Kiểm tra local đạt 38/38 ca Driver UI và adapter với API giả lập.
Edge local đạt 54/54 kịch bản với Auth/API giả lập, gồm ca chọn bằng bàn phím
và xác nhận ở 320 px. Còn kiểm trên Hosting.
[Hướng dẫn Driver](features/driver-shipments-handoff.md#chọn-lý-do-giao-thất-bại).

TV4 tuần 11 (30/11/2026) đã xác minh trên Cloud đủ 500 Driver test có claim
`DRIVER` và liên kết với `parcelflow.users`. Hai Driver thử đăng nhập và gọi
API đọc đơn thành công trên `backend-service-00043-tjb`. Ngày 01/12, chạy thử
LT01 trên Cloud với `backend-service-00045-qwt` và `worker-service-00037-mzz`:
11.251/11.251 accepted trong 3 phút đo ở 62,5 event/s, p95 714,02 ms. Hai
timeout xảy ra khi khởi động.
[Báo cáo chạy thử](evidence/gps-ingest-load/week-11-rehearsal.md).

TV4 đo tải GPS trên Cloud ngày 02–03/12/2026. LT01 đủ 10 phút, API nhận
37.500/37.500 mẫu, p95 647,20 ms nên NF05 chưa đạt ngưỡng dưới 150 ms. LT02
và LT03 đã chạy ở khung tải đỉnh. Kết quả NF02 và các mốc xả backlog có trong
[báo cáo tải Cloud](evidence/gps-ingest-load/week-11-peak.md).

TV6 tuần 10 (29/11/2026): AC09 và quyền chéo AC10 đạt local trên
`develop@3459351` với PostgreSQL 16 UTF-8 và Firebase giả lập. Tích hợp web
qua Nest/PGlite đạt 17/17. Cloud smoke đạt health 200, thiếu hoặc sai token
401. Ngày 29/11, Customer đăng nhập được nhưng danh sách đơn lỗi sau khi thử
lại. Ngày 30/11, Hosting đã có bundle ETA mới, phiên cũ chuyển về đăng nhập.
ETA và quyền chéo có đăng nhập chuyển sang tuần 11 sau khi chốt báo cáo
tuần 10 ngày 30/11. [Kết quả QA](tv6/week-10.md) · [Điều phối tuần 11](coordination/week-11.md).

TV4 tuần 10 (28/11/2026): profile LT01 đã kiểm local ở 62,5 event/s, 500 Driver,
warm-up 2 phút, đo 10 phút với ngưỡng p95 HTTP dưới 150 ms. Đạt 51 test config,
9 smoke k6/Nest với Firebase, lookup và Pub/Sub mock, và `npm run check`.
Dry-run Cloud API `backend-service-00041-g24`: 12 offered, 12 accepted, 0 lỗi,
p95 805,96251 ms, backlog 0 ở các mốc lấy mẫu. Worker nhận 12 mẫu history-only
do lệch đồng hồ. LT01/NF05 Cloud chờ pool 500 Driver test và lượt đo đủ tải.
[Báo cáo tuần 10](evidence/gps-ingest-load/week-10-cloud.md).

TV3 tuần 10 (25/11/2026): panel Customer/Admin đã hiển thị ETA từ API09,
null reasons, ẩn ETA stale/error/terminal, phân biệt hạn giao. Test liên quan
43/43, integration Nest/PGlite 17/17 và browser hai role 390/1440px đã đạt;
Auth/HTTP browser là mock. `npm run check` đạt: 198 Worker/shared/load,
2 health, 487 API, 635 web; 137 ca cần môi trường riêng bị bỏ qua. Chưa deploy
hoặc kết luận AC09/ETA Cloud. [Bàn giao và ảnh](features/tracking-eta-handoff.md).

TV3 ngày 22/11/2026: frontend Thông báo nối API10 thật, Admin Accounts nối
directory khách hàng; chi tiết Customer/Admin hiện cờ giao trễ từ server và
Driver có form fail theo API07. Đạt local: check toàn repo (181/2/465/621;
125 ca môi trường bỏ qua), UI→Nest/PGlite 15/15, browser 390/1440px với
Auth/HTTP mock. API07 vẫn chờ PR #51 merge; chưa kiểm fail qua Nest thật,
chưa deploy hoặc nâng AC07/AC08 Cloud. [Bàn giao](features/week9-frontend-handoff.md).

TV4 cập nhật UI02 ngày 21/11/2026: Driver có Express sáng và Midnight tối,
mặc định theo hệ thống. Giao diện tổng quan, danh sách và chi tiết đơn đã kiểm
local với Edge và Auth/API giả lập (49 kịch bản đạt, bố cục 320/390/1440 px).
Xem [bàn giao Driver](features/driver-shipments-handoff.md). Chưa kiểm giao
diện mới trên Cloud. Trạng thái nghiệm thu AC03 và AC04 giữ theo bảng bên dưới.

UI02 ngày 03/12/2026: cổng Driver làm mới danh sách khi tài xế quay lại tab
hoặc kết nối lại. Các đơn vừa được phân công sau lần đọc đầu hiện trong thông
báo có liên kết mở chi tiết. Đạt local ở 320 px trên Edge với Auth/API giả lập.
`npm run check` đạt local (1.357 test đạt, 137 ca cần môi trường riêng bỏ qua).
[Hành vi và phạm vi thông báo](features/driver-shipments-handoff.md#đơn-mới-được-phân-công).

TV3 tuần 9 (18/11/2026): công cụ đo API09 và kiểm UI dưới polling đã có,
local đạt sampler 11 test, smoke Nest/PGlite 5 kịch bản, 500 hook ở chu kỳ
5s/10s và browser Customer/Admin 390/1440px. `npm run check` đạt: 177
Worker/shared/load, 2 health, 465 API, 592 web; 125 ca môi trường bỏ qua.
LT04 Cloud hai lượt 500 poller × 10 phút **chưa chạy**, chưa kết luận NF04
hoặc nâng AC05 lên Cloud. [Phương pháp](features/tracking-read-load.md) ·
[Bằng chứng](evidence/tracking-read-week9/report.md).

TV3 sửa hai lỗi tracking ngày 18/11/2026: Customer/Admin tự đọc lại detail khi
status/driverId đổi, cập nhật lịch sử và khóa form theo snapshot cũ; GPS đổi
tọa độ không tải lại detail. Bản build local dùng CARTO đã cấu hình và có tile
thật; Hosting thêm predeploy build để không dùng dist cũ. Check toàn repo đạt
(166 Worker/shared/load, 2 health, 465 API, 589 web; 125 ca môi trường bỏ qua),
integration Nest/PGlite 12/12; Chrome 390/1440px cả hai role đạt, Auth/API mock.
Chưa deploy hoặc nghiệm thu bản sửa trên Cloud; không nâng toàn bộ AC05.
[Báo cáo và ảnh bản sửa](evidence/tv3-tracking-cloud-week8/report.md).

Ghi nhận mới nhất 18/11/2026: W707 đã đối chiếu GPS tới SQL, gồm khôi phục
9 mẫu DLQ, history đủ 17 mẫu và current đúng mẫu hợp lệ mới nhất. Nghiệm thu
chạy với Worker `00026-xkd` được bật tạm; đã hoàn nguyên min 0, Request-based
theo giới hạn chi phí của người dùng. Không nâng toàn bộ AC04/AC05 lên Cloud.
Xem [kết quả và giới hạn vận hành](evidence/driver-cloud-week8/evening-report.md).

Cập nhật: 15/11/2026, bản tích hợp `merge/gps-week8` gồm emitter `2585638` và k6 `930e59e`, từ `develop@f28365d`.
Kiểm tra bản kết hợp: `npm run check` đạt (web 584, API 454, Worker/shared/load 166,
health e2e 2); 116 ca PostgreSQL/Firebase emulator bỏ qua do thiếu cấu hình.

| AC | Hành vi | API / thành phần | Lệnh kiểm tra | Trạng thái |
| --- | --- | --- | --- | --- |
| AC01 | Customer tạo đơn, chống tạo trùng bằng `Idempotency-Key`, ghi đơn, lịch sử và thông báo trong một transaction | API01, DATA02 | `npm test --workspace=@parcelflow/api -- shipments.postgres` | local; Cloud 01/12 đạt (key lặp, key xung đột 409, thiếu key 400), xem [tuần 11](tv6/week-11.md) |
| AC02 | Admin gán và gán lại tài xế trước khi lấy hàng; khóa dòng chống gán cạnh tranh | API04, API11 | `npm test --workspace=@parcelflow/api -- assignments.postgres` | local; Cloud 01/12 đạt (gán song song, gán lại trước và sau lấy hàng), xem [tuần 11](tv6/week-11.md) |
| AC03 | Tài xế được gán lấy hàng rồi giao hàng; gọi lặp không ghi thêm; sai người hoặc sai bước bị chặn | API05, API06 | `npm test --workspace=@parcelflow/api -- assignments.postgres shipment-flow` | local; Cloud 01/12 đạt (gọi lặp, sai bước 409, tài xế cũ 403), xem [tuần 11](tv6/week-11.md) |
| AC04 | Driver gửi GPS; Worker ghi lịch sử và vị trí hiện tại, mẫu đầu tiên thắng, không lùi vị trí, ACK sau commit | API08, EVT01, DATA04, DATA05 | `npm test -- gps-writer gps-duplicate-order` (cần `WORKER_TEST_DATABASE_URL`, thiếu thì bị bỏ qua) | local; Cloud 01/12 đạt qua API (mẫu cũ không kéo lùi vị trí hiện tại, mẫu tương lai quá 60 giây bị 400); lịch sử trong SQL đối chiếu W707 ngày 18/11, xem [tuần 11](tv6/week-11.md) |
| AC05 | Customer chủ đơn xem vị trí tài xế gần real-time, ẩn hoặc hiện theo trạng thái, nhãn vị trí cũ | API09, UI01 | `npm test --workspace=@parcelflow/api -- assignments.postgres`, `npm run test:integration --workspace=@parcelflow/web`; web UI mock: `npm test --workspace=@parcelflow/web -- tracking` | local; Cloud 01/12 đạt (hiện vị trí khi đang giao, ẩn sau khi giao, nhãn GPS cũ), xem [tuần 11](tv6/week-11.md) |
| AC06 | Lịch sử trạng thái đúng thứ tự, đúng người thực hiện, đúng phạm vi quyền | API02, API03 | `npm test --workspace=@parcelflow/api -- shipment-flow` (TC06.1) | local; Cloud 01/12 đạt (đủ mốc, đúng thứ tự và người thực hiện), xem [tuần 11](tv6/week-11.md) |
| AC07 | Báo giao thất bại sau khi lấy hàng; phát hiện giao trễ | API07 | Web: `npm test --workspace=@parcelflow/web -- DriverShipments AdminShipmentDetailPage ShipmentTrackingJourney`; API: `npm test --workspace=@parcelflow/api -- assignments.postgres` | local; Cloud đạt: báo thất bại 23/11 ([tuần 9](tv6/week-09.md)), giao trễ 01/12 ([tuần 11](tv6/week-11.md)) |
| AC08 | Thông báo tạo cùng lúc đổi trạng thái; người dùng chỉ đọc thông báo của mình | API10, DATA06 | `npm test --workspace=@parcelflow/api -- notifications`; web: `npm run test:integration --workspace=@parcelflow/web` | local; Cloud đạt 23/11 ([tuần 9](tv6/week-09.md)) và 01/12 (mỗi sự kiện một thông báo, Customer khác không thấy), xem [tuần 11](tv6/week-11.md) |
| AC09 | ETA Haversine 20 km/h khi đơn đang giao và vị trí còn mới; không sửa hạn giao | ETA01, API09 | API: `npm test --workspace=@parcelflow/api -- assignments.postgres`; web: `npm test --workspace=@parcelflow/web -- ShipmentEta`, `npm run test:integration --workspace=@parcelflow/web` | local; Cloud 01/12 đạt (GPS mới, cũ, thiếu, đơn kết thúc; hạn giao giữ nguyên), xem [tuần 11](tv6/week-11.md) |
| AC10 | Phân quyền 3 role; sai quyền 403, chưa liên kết user 409, không token 401 | AUTH01 | `npm test --workspace=@parcelflow/api -- auth shipment-flow` (TC10.x) | local; Cloud 01/12 đạt (Customer khác, Driver chưa gán, Driver cũ và mới sau gán lại, không token 401), xem [tuần 11](tv6/week-11.md) |

UI02 ngày 03/12/2026: Driver có nút **Gọi người nhận** cạnh số điện thoại
trong chi tiết đơn đang giao. Kiểm local 53/53 kịch bản Edge với Auth/API
giả lập, gồm ca 320 px kiểm đúng liên kết `tel:` và nút ẩn sau khi giao.
`npm run check` đạt local (1.355 test đạt, 137 ca cần môi trường riêng bỏ
qua). Còn kiểm mở trình gọi trên điện thoại thật và Firebase Hosting.
[Hành vi](features/driver-shipments-handoff.md#gọi-người-nhận).

Phần client AC04/UI02: emitter lọc mẫu sai/cũ/accuracy, buffer RAM có giới hạn,
gửi bù có backoff, tách buffer/token theo tài khoản và dọn khi rời trang. Đạt
local: bộ emitter/dashboard/queue/adapter 113/113; Edge 47/47 với Auth/API mock,
layout 320/390/1440 px. Xem [bàn giao emitter tuần 8](features/gps-emitter-reliability-handoff.md)
và [báo cáo browser](evidence/gps-emitter-reliability/report.json). Không nâng
trạng thái Cloud của AC04 hoặc checkpoint tuần 8 từ các kiểm tra này.

AC04/UI02 ngày 02/12/2026: cổng Driver tự gửi vị trí thật sau khi API xác nhận
lấy hàng, giữ phiên khi chuyển trang và dừng khi kết thúc đơn đang giao cuối
cùng. Mở lại app tiếp tục nếu còn đơn đang giao và đã có quyền định vị. Đạt
local 135/135 ca Driver/GPS và 52/52 kịch bản Edge với Auth/API và tọa độ giả
lập. `npm run check` và 17/17 ca tích hợp web Nest/PGlite đạt local. Bộ check
bỏ qua 137 ca cần môi trường riêng. Thay đổi này chưa được triển khai hoặc
kiểm trên Cloud.
[Hành vi và cách kiểm](features/driver-dashboard-gps.md#chia-sẻ-vị-trí-tự-động-02122026).

UI02 ngày 02/12/2026: Driver xem tuyến Google Maps từ mẫu vị trí mới nhất đến
tọa độ giao ngay trong chi tiết đơn đang giao. Đạt local 44/44 ca Driver
liên quan và 53/53 kịch bản Edge với Auth, API, tọa độ và Google Maps giả lập.
Ca Edge 320 px xác nhận GPS gửi tiếp khi tuyến vẫn mở. `npm run check` đạt
local (1.355 test đạt, 137 ca cần môi trường riêng bỏ qua). Chưa kiểm với key
Maps Embed thật, trên điện thoại thật hoặc trên Hosting.
[Hành vi](features/driver-shipments-handoff.md#xem-đường-đến-điểm-giao).

AC04/UI02 ngày 02/12/2026: cổng Driver tự thử lại tối đa ba lần khi định vị lỗi
tạm thời và chỉ báo đang chia sẻ sau khi API xác nhận mẫu. Trạng thái gửi lỗi
và mất mạng hiển thị riêng. Đạt local 138/138 ca Driver/GPS và 52/52 kịch bản
Edge với Auth/API và tọa độ giả lập. Chưa kiểm bản sửa trên thiết bị thật hoặc Cloud.

AC04/UI02 ngày 02/12/2026: tự tạm dừng lấy và gửi GPS sau 60 giây không xác
nhận được còn đơn đang giao. App hủy request GPS đang gửi và chỉ tiếp tục khi
máy chủ xác nhận còn đơn `PICKED_UP`. Đạt local 142/142 ca Driver/GPS và
`npm run check` (653 ca web). Chưa kiểm bản sửa trên thiết bị thật hoặc Cloud.

UI02 ngày 03/12/2026: chi tiết đơn vừa được phân công có nút mở Google Maps
đến tọa độ điểm lấy. Đạt local 54/54 kịch bản Edge với Auth, API và Google
Maps giả lập. Ca mới ở 320 px kiểm đúng tọa độ và xác nhận ParcelFlow không
gửi GPS hoặc xác nhận lấy hàng khi mở tuyến. `npm run check` đạt local
(1.355 test đạt, 137 ca cần môi trường riêng bỏ qua). Còn kiểm trên điện thoại
thật và Firebase Hosting.
[Hành vi](features/driver-shipments-handoff.md#chỉ-đường-đến-điểm-lấy).

Ngày 04/12/2026, nút **Chỉ đường đến điểm lấy** (UI02) hiển thị tuyến ngay trong
chi tiết đơn. Nếu đang giao đơn khác, cổng Driver dùng mẫu GPS mới nhất và
tiếp tục gửi vị trí khi tuyến vẫn mở. Đạt local 66/66 test Driver và 3/3 ca
bản đồ ở 320 px trên Edge với Auth, API, định vị và Google Maps giả lập.
`npm run check` đạt local với 1.913 test, 137 ca cần môi trường riêng được bỏ qua.
Chưa kiểm Google Maps thật, điện thoại thật hoặc Firebase Hosting.
[Hành vi và cấu hình](features/driver-shipments-handoff.md#chỉ-đường-đến-điểm-lấy).

Ngày 03/12/2026, UI02 có mục **Việc hôm nay**. Mục này tải tất cả đơn đang giao
và chờ lấy của Driver qua API02, xếp theo hạn trong từng nhóm và hiển thị nhãn
quá hạn từ API. Đạt local với `npm run check` (1.357 test đạt, 137 ca môi trường riêng
bỏ qua), 17/17 ca tích hợp Nest/PGlite với Firebase giả lập và 53/53 kịch
bản Edge với Auth/API giả lập ở 320/390/1440 px.
Còn kiểm trên Firebase Hosting và điện thoại thật.
[Hành vi hiện tại](features/driver-shipments-handoff.md#đơn-đang-xử-lý).

UI02 ngày 03/12/2026: thanh đầu trang Driver dùng biểu tượng cho Đơn hàng,
GPS, đổi giao diện và đăng xuất. Bộ chọn đánh dấu chế độ hiện tại và lưu
lựa chọn qua lần tải lại. Đạt local 55/55 kịch bản Edge với Auth/API giả lập,
gồm bố cục 320/375/390/1440 px, chuyển chế độ và điều khiển bằng bàn phím.
`npm run check` đạt local (1.355 test đạt, 137 ca cần môi trường riêng bỏ qua).
Chưa kiểm trên Cloud. [Bàn giao](features/driver-shipments-handoff.md).

UI02 ngày 03/12/2026: cổng Driver dùng logo chữ ParcelFlow cỡ lớn theo chế độ
sáng và tối, với nhãn CỔNG TÀI XẾ nhỏ bên phải. Đạt local với `npm run check`
và bộ Edge giả lập Auth/API, gồm chọn logo theo hệ thống hoặc theo lựa chọn
đã lưu và kiểm bố cục ở 320/375/390/1440 px. Chưa kiểm trên Hosting.
[Bàn giao](features/driver-shipments-handoff.md).

UI02 ngày 04/12/2026: nhãn CỔNG TÀI XẾ nằm dưới logo ParcelFlow, căn theo
mép trái chữ logo. Đạt 58/58 kịch bản Edge local với Auth/API giả lập,
gồm kiểm bố cục ở 320/375/390/1440 px. Chưa kiểm trên Hosting.

Một số test chỉ chạy trên PostgreSQL thật, thiếu biến thì bị bỏ qua (vẫn báo đạt, nên đọc số "skipped"):

| Biến | Test |
| --- | --- |
| `SHIPMENT_TEST_DATABASE_URL` | `shipments.postgres`, `assignments.postgres` chế độ PostgreSQL thật (mặc định chạy PGlite) |
| `TV6_ADMIN_TEST_DATABASE_URL` | `shipment-flow`, `admin-directory.postgres` |
| `WORKER_TEST_DATABASE_URL` | `gps-writer.postgres`, `gps-duplicate-order` |

Mỗi biến phải trỏ tới DB loopback dùng tạm; test tự tạo và xóa schema riêng.

Kết quả từng tuần và bằng chứng Cloud ghi ở [điều phối theo tuần](coordination/README.md).

TV4 tuần 9 (21/11/2026) hoàn thiện [k6 API08](../infra/load/README.md) với tải
cố định tùy chọn, số offered/accepted, lỗi, p95 HTTP và số lượt bị bỏ. Kiểm
local đạt 48 test cấu hình/hợp đồng và 7/7 smoke bằng k6 thật → Nest HTTP,
với Firebase, lookup và Pub/Sub mock. `npm run check` đạt, 125 ca cần
PostgreSQL thật hoặc Firebase emulator bị bỏ qua. Dry-run Cloud đạt 12/12
accepted, 0 lỗi, p95 HTTP 1.209,90 ms. Các điểm đo `gps-events-sub` ghi tổng
backlog bằng 0. Worker nhận 12 mẫu history-only do clock skew. Xem
[báo cáo Cloud](evidence/gps-ingest-load/week-09-cloud.md).

Công cụ thử tải GPS tuần 8 (15/11/2026): nhánh `test/gps-ingest-load` từ
`develop@f28365d` có [script k6 và hướng dẫn](../infra/load/README.md) cho API08,
tham số số Driver/nhịp/thời gian, token riêng theo Driver và JSON summary.
Đạt local: 44/44 test config/contract và 5/5 smoke k6 thật → Nest HTTP với
Firebase/lookup/PubSub mock, 6/6 accepted từ 2 Driver × 3 mẫu. Bằng chứng ở
[report](evidence/gps-ingest-load/report.json). `npm.cmd run check` exit 0
(Worker/shared/load 166, API 454, web 538, health e2e 2; 116 ca môi trường bị
bỏ qua). Không thay trạng thái AC04/Cloud hoặc kết luận NFR từ smoke này;
base của lượt k6 riêng chưa bao gồm emitter. Bản kết hợp ngày 15/11 đã được
kiểm tra lại bằng check toàn repo và 5/5 smoke k6 (6/6 accepted); xem
[bằng chứng tích hợp](evidence/gps-week8-merge/report.json). Code hai phần giữ
nguyên, chỉ giải quyết xung đột tài liệu; chưa deploy/nghiệm thu Cloud.

Nghiệm thu TV4 trên Cloud ngày 17/11/2026: đã bật lại `int3326esql` theo
cho phép của người dùng, khắc phục lỗi đọc đơn do DB Stopped. **W713 đạt**:
đơn kiểm thử mới `PF20261117CGDANJ` được Customer tạo, Admin gán, Driver lấy
hàng 16:36 và giao thành công 16:39; đọc lại trên cả ba role khớp lịch sử,
ghi chú và tracking kết thúc. API revision `backend-service-00036-f67`.
**W707 còn mở**: sau khôi phục DB, GPS vẫn 503 tại publish, 6 mẫu/0 accepted;
chưa đối chiếu Worker/SQL. Cần người có quyền xác minh quyền publish cấp
topic của service account API; Console hiện tại không cho xem topic IAM.
`npm run check` đạt trên `8168a1a`, code giữ nguyên `develop@2ed8f04`
(125 ca môi trường bỏ qua). Không nâng toàn bộ AC03/AC04/AC05 lên Cloud.
Xem [bằng chứng và bước tiếp tục](evidence/driver-cloud-week8/report.md).

Chẩn đoán W707 ngày 17/11/2026 trên nhánh `fix/gps-publish-diagnostics`: API
đã bổ sung log mã gRPC an toàn ở `locations.publish`, giữ log `eventId` và
response 503 khi broker chưa xác nhận. Bộ API08/diagnostics local đạt 69/69
(Firebase/lookup/PubSub mock); `npm run check` đạt (Worker/shared/load 166,
API 465, web 584, health e2e 2; 125 ca môi trường bỏ qua). Chưa deploy bản log này. Console xác nhận topic
và subscription tồn tại nhưng phiên Editor không xem được IAM cấp topic,
không cấp được quyền project và không chạy được Policy Troubleshooter.
W707/AC04 giữ nguyên trạng thái chưa nghiệm thu Cloud; xem
[hướng chẩn đoán](features/deploy.md#api08-trả-503-khi-publish-gps).

Kiểm lại TV4 tối 17/11/2026 trên Cloud: người dùng đã bật DB (Console ghi
Started 20:57:04, Overview Runnable). Driver gửi GPS mô phỏng hơn hai phút,
17/17 accepted, pending 0; buffer tăng khi Offline và gửi hết sau khôi phục.
Đã lưu ảnh 390 CSS px, response 202 và cùng eventId qua API Broker Confirmed
(`backend-service-00037-4c5`) → Worker (`worker-service-00025-hnp`). Lỗi publish
503 không tái hiện; chưa xác minh thay đổi/SHA của các revision mới. Worker
từng lỗi kết nối SQL và nhận lại message; mẫu cuối history-only do lệch giờ.
W707/AC04 vẫn mở cho đối chiếu SQL; SQL Studio cần người dùng đăng nhập DB.
Chưa kiểm marker Customer/Admin trong lượt tối. Xem
[bằng chứng buổi tối](evidence/driver-cloud-week8/evening-report.md).

Đóng W707 ngày 18/11: SQL Studio database `parcelflow` xác nhận mẫu cuối đã
commit; phát hiện 9/17 mẫu ở DLQ sau timeout SQL. Người dùng cho phép bật
Worker min 1, Instance-based tối đa 20 phút: revision `worker-service-00026-xkd`
100% traffic từ 07:50:36. Phát lại đúng 9 payload, giữ eventId/clientTimestamp/
receivedAt; SQL sau replay có đủ seq 1–17, 17 eventId và timestamp riêng biệt.
Current là seq 11 `evt_448a87a7-8d70-4b87-a419-2bf4ec2092b1`, có cùng eventId
ở API Broker Confirmed, Worker, history và current. Các mẫu future không được
đổi timestamp khi replay. Đã xác nhận hoàn nguyên min 0, Request-based trước
08:08:33; cấu hình này không bảo đảm Streaming Pull chạy nền. Không ACK/xóa
bản gốc trong DLQ, không đổi schema/IAM/secret, không deploy code API. Check
toàn repo đạt ngày 18/11 trên `c344f50` đã tích hợp `develop@ef93b55`
(166 Worker/shared/load, 465 API, 584 web, 2 health;
125 ca môi trường bỏ qua). Marker Customer/Admin còn thuộc checkpoint nhóm.

## Nâng cấp điều phối tự động — 04/12/2026

Backend/Admin dùng luồng đề nghị → quyết định → phân công, hỗ trợ AUTO, CONFIRM, PAUSED và chia sẻ vị trí độc lập. Admin có nút tự gán trên toolbar. Driver chọn chế độ trong **Cài đặt** và bật GPS từ thanh điều hướng. Đợt Backend/Admin đạt local `npm run check` với 1.593 test, 137 ca môi trường riêng bỏ qua, tích hợp Nest/PGlite 22/22 và kiểm Chrome với fixture ở 390, 768 và 1440 px. Chưa nghiệm thu Cloud. [Hợp đồng và bàn giao](features/auto-dispatch.md) · [ảnh nghiệm thu](evidence/auto-dispatch/README.md).
