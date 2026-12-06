# Frontend chung

Nguồn: [PF SPEC 01 nội dung v1.3](../contracts/spec-baseline.md), UI01–03.
Frontend dùng chung tại `apps/web`; cấu trúc code theo [ARCHITECTURE](../../ARCHITECTURE.md).
Không tạo app riêng cho từng role. React/Vite/TypeScript, Firebase Authentication
và Hosting được giữ theo package hiện có. Login, Customer và Admin dùng giao diện
Dark Minimal: nền đen than, bề mặt xám tối và điểm nhấn tím tiết chế. Driver giữ theme riêng.

## Routing và trách nhiệm

| Khu vực | Route | Trách nhiệm |
| --- | --- | --- |
| Phiên đăng nhập | `/login` | Auth dùng chung; điều hướng sau khi xác định role |
| Customer | `/customer`, `/customer/create`, `/customer/shipments`, `/customer/shipments/:id`, `/customer/history`, `/customer/notifications` | [Customer frontend](customer-frontend.md) |
| Admin | `/admin`, `/admin/shipments`, `/admin/shipments/:id`, `/admin/assignment`, `/admin/drivers`, `/admin/live-map`, `/admin/accounts` | [Phân công](admin-assignment.md) và [vòng đời đơn](shipment-lifecycle.md); Admin gồm điều phối |
| Driver | `/driver` | [Driver dashboard/GPS](driver-dashboard-gps.md) |

Roles chỉ gồm CUSTOMER, DRIVER, ADMIN theo [Auth/RBAC](../contracts/auth-rbac.md).
Route guard là kiểm soát giao diện; backend vẫn kiểm tra quyền từng request.
Client dùng API chung có Bearer token, timeout và abort; không truy cập Cloud SQL
hoặc Pub/Sub trực tiếp, không giả lập phiên thành công trong ứng dụng thật.

## Trạng thái tích hợp

Đối chiếu sau merge develop `4b6c56a` tại `11c4b97` ngày 02/11/2026: login,
Create, Customer Overview/List/Detail và Admin Shipments/Assignment/Drivers đã
có API client. Backend đã có Create, List/Detail, Assign và Admin directory.
UI Customer/Admin đã được kiểm tra cùng Nest và SQL local cô lập; kết quả
local không chứng minh endpoint đã deploy hoặc Cloud SQL đã đúng cấu hình.
Admin Overview đọc cùng API danh sách, chỉ đếm trên tối đa 20 đơn vừa tải;
không coi là số liệu toàn hệ thống. Customer History/Notifications và Admin
Accounts còn dữ liệu mẫu; phải phân biệt rõ với dữ liệu tài khoản.
Driver chưa có danh sách đơn thật.

Tổng quan Admin có biểu đồ cột theo ngày tạo (giờ Việt Nam) và biểu đồ phân bố
trạng thái từ tập đơn đã tải, kèm số liệu dạng chữ; không có đơn thì không vẽ
hoạt động mẫu. Bảng đơn gom mã/người nhận và rút gọn địa chỉ, thông tin đầy đủ
vẫn xem được qua chi tiết. Phân công giữ hai danh sách, chi tiết mở rộng trong
thẻ đơn đang chọn. Không hiện các dòng đếm theo trang hoặc ghi chú “đã tải” lặp.

Theme tập trung tại `apps/web/src/dark-dashboard.css`, giới hạn trong `.pf-dark`.
Customer dùng thanh điều hướng ngang phía trên, menu tài khoản và một nút tạo đơn.
Header và nội dung Customer căn cùng khung tối đa 1200px; menu nằm cạnh logo,
tra cứu gọn cạnh lời chào trên desktop và chuyển hàng trên mobile.
Tổng quan Customer dùng banner mở hòa vào nền và một thẻ đơn đang giao,
đọc trên tối đa 20 đơn vừa tải; không thêm danh sách đơn trùng hoặc số liệu mẫu.
Đường giao nhận động nằm trong banner; thông tin dịch vụ được gom vào chân trang.
Menu tài khoản Customer có nút giao diện sáng/tối, lưu lựa chọn trên trình duyệt;
form và cửa sổ chọn địa chỉ dùng cùng chế độ màu với trang.
Admin dùng `DashboardNavigation` với sidebar 240px có thể thu/mở và drawer mobile.
Tên trang chỉ xuất hiện trong nội dung; mục điều hướng active theo route.
Nút “Giao diện sáng” ở khu vực tài khoản cuối sidebar/drawer và trên toolbar
khi sidebar thu gọn. Chế độ sáng/tối Admin được lưu riêng với Customer.
Các điều chỉnh mật độ, phân cấp nội dung, bảng và biểu đồ Admin nằm tại
`apps/web/src/features/admin/admin-workspace.css`, được giới hạn bằng
`.admin-layout.pf-dark` để không ảnh hưởng các khu vực khác.
Form, bảng, trạng thái, skeleton, hộp thoại và intro đăng nhập cùng bảng màu;
không thay đổi API contract, cơ chế xác thực hoặc quyền thao tác.

Phần bổ sung tuần 4 frontend có [chi tiết/lịch sử cơ bản và báo thất bại Admin](shipment-lifecycle.md).
Backend Detail đã có; Fail vẫn cần được hoàn thiện để nghiệm thu luồng đó.
Tuần lịch 7: tab `/customer/history` đã dùng danh sách API theo trạng thái giao
thành công/thất bại, tìm mã và phân trang; mở Detail để xem lịch sử thực.
Kết quả local và gate Cloud xem [bàn giao vòng đời](shipment-lifecycle-handoff.md).
Phần tuần 5 nối [tracking và bản đồ tài xế](live-tracking.md) qua API09/11;
LiveMap không còn danh sách mẫu, chỉ hiển thị trang tài xế API đã tải.

Luồng trạng thái dùng chung là CREATED → ASSIGNED → PICKED_UP → DELIVERED hoặc
DELIVERY_FAILED. Không thêm DISPATCHER, CANCELLED hoặc thao tác sửa enum tùy ý.
Tuần 4 phản ánh vòng đời; polling/tracking đầu cuối thuộc tuần 5 theo nguồn.

## Giao diện đăng nhập — 27/11/2026

`/login` dùng ảnh xe giao bưu kiện nền trong suốt đã có trong repo qua
`DeliveryRider.tsx`, dùng chung giữa intro và vùng thương hiệu. Không thêm
dependency hoặc tải hình từ dịch vụ ngoài. Intro giữ timeline 1,6 giây, chạy
một lần mỗi phiên tab, bỏ qua khi có phiên hợp lệ hoặc giảm chuyển động.
Xe trượt vào vùng minh họa một lượt rồi dừng; không chạy vòng lặp khi nhập form.

Nút mặt trời bên phải “Chào mừng trở lại” chuyển sáng/tối, giữ nguyên dữ liệu
đang nhập. Lựa chọn lưu riêng tại `parcelflow:login-theme`; intro và màn hình
xác minh phiên dùng cùng lựa chọn, không đổi theme Customer/Admin/Driver.
Nếu storage bị chặn, vẫn đổi được trong lần mở hiện tại. Không thêm dependency.

Desktop có hai cột gần nhau, form tối đa 380px; mobile xếp thương hiệu trước
form. Font Segoe UI/system có hỗ trợ tiếng Việt, tiêu đề form 26px, khoảng cách
form 16px. Nút tím chỉ ghi “Đăng nhập” màu trắng, không có mũi tên; lỗi hiển thị
gọn bằng chữ. CSS riêng tại `features/auth/login-experience.css` và
`delivery-rider.css`; bỏ style quay bánh/recolor SVG cũ đã không dùng.

Giữ nguyên xác thực, kiểm tra trường, hiện/ẩn mật khẩu, chặn gửi lặp, chờ
backend xác định role và điều hướng. 37 test login/intro/motion/navigation
local đạt. Edge headless với Auth/HTTP fixture local đạt 390/768/1440px:
ảnh thật, timeline intro, không phát lại khi reload, validation/lỗi/thử lại,
chờ role, phiên hợp lệ, xác minh chậm, reduced motion và theme sáng/tối,
lưu lựa chọn/giữ input/thao tác bàn phím. Không kết luận
Firebase/Cloud thật từ fixture này; ảnh và JSON giữ local trong
`specs/004-dark-dashboard/login-evidence/`.

`npm run check` cuối đạt: lint, typecheck, build và test toàn repo
(198 Worker/shared/load, 2 health, 487 API, 648 web; 137 ca cần môi trường
riêng bỏ qua theo điều kiện hiện có). Chạy một worker test local do giới hạn
RAM, không nới test. Cảnh báo bundle trên 500kB vẫn còn. Chưa deploy UI mới.

## Kiểm tra

Từ gốc repo: `npm run lint:web`, `npm run build:web`,
`npm run test --workspace=@parcelflow/web`. Cách chạy và Hosting xem
[README frontend](../../apps/web/README.md) và [bàn giao cấu hình](frontend-config-handoff.md).
Nghiệm thu tuần 1 được lưu tại [báo cáo frontend](../history/frontend-week1.md).

Tuần lịch 6: `npm run test:integration --workspace=@parcelflow/web` build API,
kiểm tra kiểu bộ test rồi chạy UI → HTTP Nest → PGlite trong RAM. Bộ test không
đọc `.env`, không cần tài khoản Firebase/SQL thật; Auth và chọn địa chỉ là fixture,
panel GPS ngoài phạm vi. Không có chế độ đăng nhập thử trong ứng dụng production.
Kết quả và giới hạn xem [bàn giao phân công](admin-assignment-handoff.md).
