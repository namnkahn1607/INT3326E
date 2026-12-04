# Báo giá giao hàng và bản đồ Việt Nam

Yêu cầu nâng cấp của Tuấn ngày 04/12/2026, ngoài phạm vi MVP gốc. Nhánh
`tuan-shipment-pricing` được tách từ `develop1@2473b08`; không sửa workspace
avatar/minh chứng Driver của agent khác. Chưa deploy hay chạy migration trên Cloud.

## Hành vi

Cập nhật biên lai tự tính: khung bên phải luôn hiện cước và các khoản chi tiết;
bỏ nút xem giá. Khi đủ thông tin hợp lệ, đợi ngừng nhập 1,2 giây rồi tự báo giá.
Không khóa ô nhập hoặc chuyển focus khi giá cập nhật. Đổi nội dung sẽ ẩn giá cũ
ngay, hủy request cũ; lỗi có nút thử lại, báo giá hết hạn tự làm mới. Khách vẫn
phải bấm **Xác nhận và gửi đơn** để tạo đơn; loading/lỗi/chưa đủ dữ liệu không
thể gửi. Không hiển thị giá 0đ hoặc giá tối thiểu giả khi chưa tính được tuyến.

Kết quả tuyến được giữ RAM tối đa 5 phút, 200 mục mỗi API instance, theo Customer,
mode và hai tọa độ. Các báo giá đang chờ cùng tuyến dùng chung một lời gọi Google;
đổi cân nặng/liên hệ dùng lại tuyến và tính cước mới. Hết hạn không gia hạn cache
khi chỉ đọc lại; lỗi không được cache. SQL budget vẫn giới hạn các lần gọi tuyến mới.
Không có migration bổ sung ngoài SQL 009 đã có.

Kiểm bản biên lai local: 31 test form, 13 test API báo giá và 1 ca tích hợp
form → báo giá tự động → xác nhận → lưu cước. Lint/build web, typecheck/build API
đã kiểm với provider fixture; chưa kiểm Google thật/Cloud, không chụp ảnh.

Customer nhập cân nặng thật, dài/rộng/cao và chọn điểm lấy/giao. Các số đo ban đầu
để trống, không tự gán khoảng cách hoặc cân nặng tối thiểu. Backend gọi Google
Routes lấy quãng đường bộ, tính giá và trả báo giá có hiệu lực 10 phút. Xem giá
chưa tạo đơn, chưa thông báo hay phân công. Customer bấm **Xác nhận giá và gửi đơn**
mới tạo đơn, lịch sử, thông báo và bản chốt giá trong cùng transaction.

Thay thông tin sẽ tự cập nhật biên lai. Cùng nội dung và Customer tái sử dụng báo giá
còn hạn để tránh gọi tuyến thêm. Giá đã xác nhận giữ nguyên khi bảng cước hoặc
GPS thay đổi. Retry cùng `Idempotency-Key` trả đơn cũ, kể cả khi báo giá đã hết hạn;
hai key khác nhau không thể dùng cùng báo giá tạo hai đơn. Giá hết hạn hoặc đã
dùng không thể xác nhận mới. API không nhận giá, tỷ lệ chia hay khoảng cách từ client.

Customer thấy cước và cách tính; Admin/Driver thấy thêm phần hệ thống/tài xế.
Driver có đề nghị phân công còn hiệu lực được xem cước trước khi nhận. Đơn cũ
chưa có giá hiển thị chưa có cước xác nhận, không giả định 0đ.

## Bảng cước tạm được duyệt

| Thành phần | Cách tính |
| --- | --- |
| Cơ bản | 15.000đ, gồm 2 km và 2 kg đầu |
| Quãng đường vượt mức | 5.000đ/km, tính theo phần km thực tế |
| Cân nặng vượt mức | 3.000đ/kg, tính theo phần kg thực tế |
| Cân quy đổi | dài × rộng × cao / 5.000 (cm, kg) |
| Cân tính cước | lớn hơn giữa cân thực và cân quy đổi |
| Làm tròn | từng phụ phí lên đồng, tổng cước lên 1.000đ |
| Phí hệ thống | 20% tổng cước, làm tròn đến đồng |
| Phần tài xế | tổng cước trừ phí hệ thống (80%) |

Ví dụ 2,5 km, cân thực 3 kg, kiện 10 × 10 × 10 cm: 15.000 + 2.500 + 3.000,
làm tròn thành 21.000đ; hệ thống 4.200đ, tài xế 16.800đ. Đây là phân bổ được
lưu trên đơn, **chưa thu tiền, trừ ví, thanh toán hay chuyển tiền**.

`SHIPMENT_PRICE_TARIFF_JSON` cho phép cấu hình toàn bộ bảng cước có phiên bản;
không thay tỷ lệ 20/80. Giới hạn kỹ thuật đầu vào: số đo >0, cân ≤1.000 kg,
mỗi chiều ≤1.000 cm, tuyến ≤50.000 km, tổng giá ≤2 tỷ đồng. Đây không phải
chính sách nhận hàng nặng của dịch vụ; cần chốt giới hạn vận hành trước khi thương mại.

## API bổ sung

Mọi endpoint qua Firebase/role và business user như hiện có, không nhận identity
khách/tài xế từ body. Không có query; response `Cache-Control: no-store`.

| Endpoint | Quyền và dữ liệu |
| --- | --- |
| `POST /v1/shipments/quotes` | CUSTOMER; body tạo đơn cũ + `packageDimensionsCm:{length,width,height}`, bắt buộc `packageWeightKg`; 200 `{id,price,createdAt,expiresAt}` |
| `POST /v1/shipments` | CUSTOMER; `{quoteId}` và `Idempotency-Key` UUID v4; response 201 đơn cũ giữ nguyên schema |
| `GET /v1/shipments/:id/pricing` | Customer sở hữu, Admin, Driver hiện hành hoặc Driver có đề nghị còn hạn; 200 `{price,confirmedAt}`, cả hai null cho đơn cũ |

`price` lưu VND, phiên bản/bảng cước, nguồn tuyến, số mét đường bộ, kích thước,
cân thực/quy đổi/tính cước, từng phụ phí/làm tròn, tổng và chia 20/80.
`SHIPMENT_PRICING_ENABLED=true` mặc định bắt buộc báo giá; false chỉ giữ đường
tạo đơn cũ cho chuyển tiếp/test, không dùng để kết luận đã tính giá. Xác nhận
`{quoteId}` vẫn hoạt động khi cờ false.

Lỗi cần xử lý: `QUOTE_EXPIRED`, `QUOTE_ALREADY_CONFIRMED` (409),
`PRICE_QUOTE_REQUIRED` (409), `QUOTE_NOT_FOUND` (404),
`ROUTING_NOT_CONFIGURED`/`ROUTE_UNAVAILABLE` (503), `QUOTE_RATE_LIMITED` (429).
Lỗi tuyến không dùng khoảng cách đường chim bay thay thế và không tạo đơn.

## Bản đồ và kiểm soát số lần gọi — cập nhật local 04/12/2026

- Customer chọn điểm/theo dõi, Admin xem đội xe và Driver xem tuyến dùng chung
  Leaflet + MapLibre với nền OpenFreeMap (dữ liệu OpenStreetMap). Không cần key
  trình duyệt. Marker cập nhật trên map hiện có; thao tác bản đồ không đổi tab Driver.
- Tìm địa chỉ/đảo tọa độ/chọn gợi ý qua VIETMAP v4 phía Nest. Gợi ý chưa có tọa độ;
  chỉ gọi Place sau khi người dùng chọn. Giữ địa chỉ Hà Nội ba cấp để khớp danh mục
  quận/phường của form hiện tại. Chỉ gửi địa chỉ/tọa độ, không gửi thông tin người nhận.
- Tính cước bằng khoảng cách đường bộ VIETMAP Route v4, profile `motorcycle`.
  Bản giá mới ghi `VIETMAP_MOTORCYCLE`; vẫn đọc được bản giá Google đã lưu.
  Provider lỗi thì không tự tính khoảng cách đường chim bay hoặc tạo giá giả.
- Driver bấm mở chỉ đường mới gọi API. Server kiểm tài xế sở hữu đơn và lấy
  điểm đến từ SQL: ASSIGNED đến điểm lấy, PICKED_UP đến điểm giao. Đơn kết thúc
  không mở tuyến mới. Lấy vị trí một lần để đến điểm lấy không bật chia sẻ GPS.
- GPS vẫn qua API → Pub/Sub → Worker → SQL. Mẫu GPS mới không tự tính lại tuyến.

Giữ cache RAM 5 phút và tối đa 200 tuyến trên mỗi API instance. Báo giá/chỉ đường
cùng dùng ngân sách SQL: tối đa 1 lần/giây, mặc định 1.000 lần thử/tháng UTC.
`VIETMAP_ROUTES_MONTHLY_LIMIT=0` khóa request tuyến mới. Cache đã có có thể vẫn
được đọc. Giới hạn này không thay quota/ngân sách của tài khoản VIETMAP và không
đếm geocoding. Giữ giới hạn geocoding 30 lượt/tài khoản/phút, 300/instance/phút,
4 request đồng thời, cache 5 phút; frontend debounce/cache và hủy request cũ.

## Triển khai (TV5) — chưa thực hiện trong bản local này

1. Giữ yêu cầu migration SQL 009 và các migration nghiệp vụ hiện có. API cần
   SELECT/INSERT/UPDATE trên shipment_quotes, SELECT/INSERT trên shipment_pricing,
   SELECT/UPDATE trên shipment_routing_budget. Không chạy lại SQL 001.
2. Đặt `VIETMAP_API_KEY` (Services key có quyền Autocomplete/Place/Reverse/Route v4)
   trong secrets backend. Không đặt vào `VITE_*`, HTML, URL frontend hay log.
3. Có thể đặt `VIETMAP_ROUTES_MONTHLY_LIMIT` theo ngân sách nhóm. Kiểm quota và
   số dư trên console VIETMAP; mức thử không phải miễn phí vĩnh viễn.
4. Build/deploy API và web cùng phiên bản: web mới dùng
   `POST /v1/shipments/:id/directions`. Bản web local đang trỏ API Cloud cũ thì
   nền bản đồ mới vẫn hoạt động, nhưng tra địa chỉ/báo giá vẫn chạy backend cũ.
5. Bỏ cấu hình browser Google Maps/Embed ở bản web mới. Không thu hồi key cũ khi
   Cloud còn revision dùng Google. OpenFreeMap cần mạng và WebGL; không có SLA.
   Nếu có CSP riêng, cho phép tài nguyên bản đồ OpenFreeMap và worker build cùng web.

Chi tiết nguồn, cấu hình và nghiệm thu: [bản đồ local](vietnam-maps.md).

## Kiểm tra local

Khi gộp với `develop1@0347717` (đã có Driver Trust và thu hồi lease khi khóa
Driver): 76 test API liên quan và 47 test web liên quan đạt; typecheck API,
build API/web và lint web đạt. Ba xung đột bổ sung ở mock và tài liệu được giữ
cả hai phía. Chưa nghiệm thu Google thật/Cloud. Backend có AUTO/CONFIRM/PAUSED;
frontend Driver còn thiếu bộ chọn chế độ và cập nhật/gia hạn availability.

Provider Google/Firebase được giả lập; SQL dùng PGlite cô lập. Không gọi Google
có tính phí, không cần bật Cloud SQL. Kết quả kiểm thử cuối được ghi ở danh sách
tính năng và điều phối tuần 11. Không chạy lại toàn bộ `npm run check` hay chụp
ảnh theo yêu cầu người dùng; chưa kết luận gate toàn repo hoặc nghiệm thu Cloud.
