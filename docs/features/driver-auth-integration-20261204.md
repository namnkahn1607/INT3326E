# Tích hợp auth và PR Driver — 04/12/2026

Nguồn: người dùng yêu cầu merge auth/Customer từ `tuan-frontend` và kiểm rồi
merge các PR AkaLissandra trong ảnh vào `develop1`. Làm trên worktree/nhánh
tích hợp riêng; không thay các chỉnh sửa local chưa commit ở workspace gốc.

## Nguồn đã rà

| PR | Head đã tích hợp | Phạm vi |
| --- | --- | --- |
| [#97](https://github.com/namnkahn1607/INT3326E/pull/97) | `595a3c6` | Tìm Driver theo mã/địa chỉ/tên, không phân biệt dấu |
| [#98](https://github.com/namnkahn1607/INT3326E/pull/98) | `c605473` | Logo chữ theo giao diện sáng/tối |
| [#101](https://github.com/namnkahn1607/INT3326E/pull/101) | `817b239` | Tự khôi phục GPS, không thêm bước xin quyền trong UI |
| [#102](https://github.com/namnkahn1607/INT3326E/pull/102) | `4adbe6e` | Thỏ Giao Hàng và dữ liệu Việc hôm nay |
| [#103](https://github.com/namnkahn1607/INT3326E/pull/103) | `717082b` | GPS toolbar và khóa trong lúc giao |
| [#104](https://github.com/namnkahn1607/INT3326E/pull/104) | `2cfdadb` | Đề nghị phân công 30 giây, ba tab đơn |
| [#105](https://github.com/namnkahn1607/INT3326E/pull/105) | `ae994ba` | Menu tài khoản, đổi avatar riêng tư |

Xác minh trước merge: cả 7 do `AkaLissandra` tạo, base `develop1`, không draft,
không có review thread đang mở. Head của #105 đã đổi từ `ce61ddd` sang
`ae994ba` trong lúc rà; đã fetch và tích hợp bản mới. #98/#101/#102/#103 có
CI success ở head ban đầu; #97/#104/#105 không có workflow run cho head khi
kiểm. Kết quả local dưới đây dùng bản tích hợp, không suy rộng sang Cloud.

Auth/Customer giữ `tuan-frontend@6d324f8`: hai form cam, bỏ intro, email-only,
adapter Firebase Google/Facebook/reset/remember, hồ sơ/ảnh/địa chỉ inline,
bỏ trang địa chỉ riêng và không để lỗi địa chỉ chặn hồ sơ. API Cloud hiện
đang dùng vẫn trả404 các endpoint Customer mới cho đến khi được deploy.

## Xử lý xung đột

- Parser/cursor và SQL giữ cả `driverSearch` của #97 và `driverView` của #104;
  cursor khóa tài khoản, từ khóa và tab. Không thay quyền đọc theo Driver.
- Hai tab đơn thật tìm theo địa chỉ/tên/mã; tab đề nghị tìm bằng mã đầy đủ.
  Phân trang không bị vô hiệu hóa khi tìm kiếm trả nhiều trang.
- Giữ Thỏ ngoài card đơn và dùng chung luồng đọc Việc hôm nay. Đổi tab không
  tháo luồng đọc đó; quay lại tab đang xử lý làm mới dữ liệu sau chấp nhận đơn.
- GPS toolbar giữ hành vi auto-resume khi Permissions API không có hoặc đang
  prompt; khóa khi đang giao và chỉ hiện nút thử lại cho bước đang chặn.
- Giữ logo mới cùng nút GPS và menu avatar/Profile; bỏ shortcut/nút theme cũ.
  Icon lock trùng do merge được gộp; cập nhật selector kiểm thử theo toolbar.
- Cả hai file005 được giữ theo tên đầy đủ, không đổi SQL đã có. Avatar
  Customer/Driver dùng chung bộ chuẩn hóa ảnh, giữ guard và giới hạn dữ liệu.
- Tài liệu hiện hành được sửa để không chỉ dẫn tới shortcut GPS/menu cũ.

## Kiểm chứng local

- 270 test web liên quan qua 15 file: Driver, auth, phân công Admin và hồi quy
  Customer. Sau cập nhật avatar #105, chạy lại 86 ca layout/GPS/auth/Customer đạt.
- 246 test API qua 6 file: tự động phân công, thuật toán/runtime, Customer
  API/profile. Sau shared-avatar refactor của #105 chạy riêng 21 test:
  Driver avatar3 và Customer settings18 đều đạt.
- 17 test vận đơn tích hợp UI → Nest → PGlite và 1 test đăng ký đạt, Firebase
  fixture. Có kiểm search/cursor theo tài khoản/từ khóa/tab và nhận/chuyển đơn.
- Typecheck API/web, lint web và build web đạt. Lint API ở module liên quan
  không có lỗi, còn warning có sẵn (empty placeholder, Unicode spread, sort).
  Web còn cảnh báo bundle >500KiB; không tăng ngưỡng để che cảnh báo.
- Áp dụng đủ 7 file SQL vào PGlite; kiểm OpenAPI chứa mọi path/schema từ các
  nhánh, `$ref` hợp lệ và operationId không trùng.

Lượt integration đầu chạy cùng các bộ khác bị OOM/timeout fixture. Chạy lại
tuần tự phát hiện và sửa refresh Việc hôm nay cùng expectation URL có
`driverView`; sau đó 17/17 đạt. Không nới timeout, xóa hoặc bỏ qua test lỗi.
Không chạy `npm run check` tổng thể hoặc chụp ảnh theo yêu cầu người dùng.

## Triển khai còn lại

Chưa deploy Cloud, chưa chạy SQL lên DB dùng chung. Đối chiếu schema trước
khi áp dụng lần lượt các file bổ sung chưa chạy; đặc biệt hai file003 và hai
file005 là độc lập, phải dùng tên đầy đủ. Xem [database README](../../packages/database/README.md).
Runtime API cần quyền đọc/ghi `driver_avatars`; cần schema005 trước route mới.
Giữ nợ kỹ thuật Driver chưa tự gia hạn availability lease trong tự động
phân công. Chưa nghiệm thu GPS/điện thoại thật, OAuth thật hoặc PostgreSQL native.
