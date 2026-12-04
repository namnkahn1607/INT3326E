# Customer frontend

Nâng cấp 04/12/2026: chọn địa chỉ/tracking dùng Google Maps, tra địa chỉ qua proxy
có xác thực; tạo đơn thêm bước báo giá và xác nhận. Các mô tả VietMap/raster bên
dưới ghi quyết định trước đây. [Cước và Google](shipment-pricing.md).

Nguồn: [PF SPEC 01 nội dung v1.3](../contracts/spec-baseline.md), AUTH01, API01–03 và UI01.
Đây là phạm vi Customer; không định nghĩa lại Auth hoặc API nghiệp vụ.

## Luồng sử dụng

- Customer đăng nhập bằng tài khoản đã provision; không chọn role hoặc tự cấp quyền.
  Phiên và lỗi xác thực tuân theo [Auth/RBAC](../contracts/auth-rbac.md).
- Tạo đơn gồm địa chỉ/điểm lấy, địa chỉ/điểm giao, tên và điện thoại người nhận;
  thông tin bưu kiện, ghi chú, cân nặng và hạn giao là tùy chọn theo API01.
- Một lần xác nhận là một ý định tạo. Chặn gửi lặp; mất phản hồi giữ payload và
  Idempotency-Key, không tự retry nền hoặc tạo key mới để bỏ qua kết quả chưa rõ.
- Chỉ báo thành công sau response hợp lệ. Hiển thị mã vận đơn server; muốn biết
  trạng thái hiện hành phải đọc Detail, không dùng snapshot Create replay.
- Danh sách dùng filter trạng thái/mã chính xác và cursor của server; số lượng
  chỉ thuộc trang hiện tại. Detail đọc từ ID trong URL, theo quyền Customer.
- Loading, rỗng, lỗi và thử lại được phân biệt; lỗi không biến thành danh sách
  rỗng hoặc dữ liệu mẫu. Hủy đọc cũ khi đổi query, route hoặc tài khoản.

## Địa chỉ và bản đồ

Địa chỉ và tọa độ được gửi cùng nhau; người dùng chọn điểm trên bản đồ thay vì
phải gõ kinh/vĩ độ. Chỉ dẫn riêng cho tài xế được giữ khi thay đổi điểm chọn.
Demo hiện dùng Leaflet/raster và tra cứu VIETMAP theo quyết định bổ sung;
provider, giới hạn và ngoại lệ key demo được ghi tại [API contract](../contracts/api-contract.md).
Đây là thay đổi sau checkpoint Customer tuần 2, không phải điều kiện tuần 1.

Tên/SĐT bên gửi hiện chỉ là ô nhập giao diện, chưa gửi vào field API riêng và
không tự nhét vào notes. Chờ contract backend bổ sung trước khi nối dữ liệu này.

## Contract và ranh giới

Frontend gọi POST `/v1/shipments`, GET `/v1/shipments`, GET `/v1/shipments/{id}`
theo [API contract](../contracts/api-contract.md) và [OpenAPI](../openapi.json). Create nhận HTTP201;
List/Detail nhận HTTP200, dùng trackingNumber/customerId/dropoff* và data/pagination.
Không gửi customerId, role hoặc trạng thái do client tự xác định.

Không đăng ký/cấp quyền, tính giá, COD hoặc tạo chức năng ngoài yêu cầu.
Notification, tracking và ETA được tích hợp theo từng milestone;
màn hình mẫu không được coi là chức năng đã chạy thật.
Lịch sử trạng thái nằm trong chi tiết đơn; đường dẫn `/customer/history`
chuyển về danh sách đơn và giữ nguyên bộ lọc trong URL.

## Layout Customer thống nhất — 04/12/2026

- Mọi route `/customer/*` dùng một `CustomerLayout`, có guard Customer,
  navbar, vùng nội dung và footer chung. Navbar chỉ có Tổng quan (`/customer`),
  Đơn hàng (`/customer/shipments`), Thông báo (`/customer/notifications`).
- Giữ logo khối lập phương tím, CTA `+ Tạo đơn mới` đi tới `/customer/create`;
  avatar lấy chữ viết tắt của tài khoản. Dropdown chỉ có Hồ sơ cá nhân
  (`/customer/profile`) và Đăng xuất. Trang địa chỉ riêng đã bỏ; đường dẫn cũ
  `/customer/addresses` redirect thay thế về hồ sơ, địa chỉ quản lý trong hồ sơ.
  Đóng bằng Escape, chuyển trang, bấm ra ngoài hoặc chuyển focus ra ngoài.
- Dùng nền `#FFFFFF`, viền `#E5E7EB`, CTA `#18181B`, badge trạng thái pill pastel.
  Cổng Customer dùng giao diện sáng cố định, gồm các dialog địa chỉ/bản đồ;
  không thay lựa chọn theme của Admin, Driver, đăng nhập hay đăng ký.
- Nội dung Customer dùng tiếng Việt, bỏ tên endpoint, HTTP code và hướng dẫn
  kỹ thuật. Lịch sử Customer không hiện ID tài khoản; Admin vẫn giữ phần đối soát.
- Badge đỏ đếm ID thông báo chưa xem từ API thật, đọc các trang theo cursor,
  hiển thị `99+` khi vượt 99. Cập nhật sau 10 giây, không chồng request; lỗi
  hoặc chưa tải xong thì ẩn số. Chỉ đánh dấu các thông báo trên trang đã mở.
- Theo lựa chọn người dùng, frontend hiện lưu dấu đã đọc và một địa chỉ lấy hàng mặc định
  trong localStorage với khóa riêng từng tài khoản. Các thông báo cũ chưa có
  dấu đã đọc cũng được tính là chưa đọc. Xóa dữ liệu trình duyệt sẽ mất dấu này;
  chưa đồng bộ thiết bị hoặc lưu lên backend. Không dùng localStorage làm quyền truy cập.
- Địa chỉ mặc định dùng lại dialog chọn địa chỉ hiện có, giữ tọa độ và khu vực,
  điền sẵn lúc tạo đơn mới và vẫn sửa được. Không tự gửi đơn hoặc thay đổi payload API.
  Khi lưu thất bại, UI báo lỗi và không báo đã lưu thành công.
- Hồ sơ hiển thị thông tin tài khoản đăng nhập hiện có; chưa bổ sung API sửa hồ sơ.

[Kết quả kiểm tra local](../evidence/customer-layout-20261204/report.md).

## Trang Tổng quan theo ảnh tham chiếu — 04/12/2026

- Giữ lời gọi `getShipments({ limit: 20 })`, hủy request khi đổi tài khoản,
  chọn đơn đang hoạt động gần nhất trong trang đã tải và điều hướng tìm đơn hiện có.
- Lời chào dùng `fullName` từ profile đã xác minh; thiếu hoặc trống thì hiện
  “Xin chào, bạn”, không lấy username/email hệ thống. Frontend nhận trường này
  khi API trả về; chưa yêu cầu backend phải có để đăng nhập được.
- Hero tiếng Việt theo ảnh, giữ ảnh kiện hàng 3D, đường nét đứt và carousel.
  Header trang có ô tìm kiếm rộng hơn, placeholder theo yêu cầu và nút than đậm.
- Card giữ badge và bốn bước ngang. Copy gửi đúng mã vận đơn vào clipboard,
  chỉ báo thành công khi trình duyệt xác nhận; lỗi thì giữ mã để sao chép thủ công.
  Thông báo tự ẩn sau 3,5 giây, chặn bấm lặp trong lúc chờ và hủy timer khi rời trang.
- Ghi chú và link “Xem chi tiết đơn hàng” dùng đúng nội dung người dùng cung cấp,
  link giữ ID đơn hiện có. Điều chỉnh riêng CSS Tổng quan, không đổi dữ liệu nghiệp vụ.
- Placeholder nhắc tên/SĐT theo thiết kế; hiện truy vấn vẫn dùng mã vận đơn như
  trước. Backend đã bổ sung [Customer API](customer-api.md) cho tên đầy đủ,
  tìm tên/SĐT, địa chỉ mặc định và receipt. Frontend còn chờ nối adapter;
  không tự chuyển dữ liệu local lên server.

## Bàn giao và kiểm tra

[Báo cáo Customer](customer-frontend-handoff.md) giữ kết quả theo từng checkpoint;
các mô tả màu cam và scaffold trong báo cáo là lịch sử, không thay thiết kế tím
hiện hành. Chạy lint/build/test frontend theo [hướng dẫn chung](frontend-guide.md).
Luồng thật phụ thuộc API đã deploy, Firebase và liên kết business user đúng.

Ngày 02/11/2026 đã merge backend List/Detail/Assign từ develop `4b6c56a` và
kiểm tra form tạo đơn → mở đơn vừa tạo → danh sách → chi tiết bằng HTTP Nest và
SQL local cô lập. Admin đọc được cùng đơn, gán/gán lại; Customer tải lại thấy
lịch sử cập nhật. Không thêm đơn giả vào UI/cache để che lỗi đọc. Firebase và
chọn địa chỉ trong bộ test là fixture, không phải nghiệm thu Cloud.
Chạy lại: `npm run test:integration --workspace=@parcelflow/web`.
