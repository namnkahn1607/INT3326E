# Báo giá giao hàng và chuyển sang Google Maps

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

## Google và kiểm soát số lần gọi

- Bản đồ chọn địa chỉ, tracking Customer/Admin và bản đồ đội xe dùng Maps JavaScript.
  Cập nhật marker trên map đã khởi tạo; GPS mới không tạo map instance mới.
- Tìm địa chỉ/đảo tọa độ/tra place ID qua API Nest dùng Google Geocoding; key server
  không vào frontend. Chỉ gửi địa chỉ công khai hoặc tọa độ, không gửi ghi chú,
  liên hệ người nhận, token Firebase hay dữ liệu đơn tới Google.
- Google Routes chỉ nhận điểm lấy/giao để lấy `routes.distanceMeters`.
  Mặc định `DRIVE` (tuyến đường bộ ô tô); có thể cấu hình `TWO_WHEELER` nếu nhóm
  chọn tuyến xe máy và chấp nhận SKU cao hơn. Bản giá ghi rõ mode đã dùng.
- Driver vẫn dùng Google Maps Embed để chỉ đường. GPS vẫn qua API → Pub/Sub →
  Worker → SQL; không gửi HTTP trực tiếp cho Worker.
- Không gọi VietMap/CARTO/OSRM ở các luồng bản đồ đang dùng. Một số module và test
  tile cũ còn trong repo nhưng không còn được import bởi trang đang hoạt động.

Tuyến được giới hạn bằng singleton SQL giữa các API instance: tối đa 1 lần/giây,
8.000 lần/tháng UTC với DRIVE, 800 với TWO_WHEELER. Có thể đổi bằng
`GOOGLE_ROUTES_MONTHLY_LIMIT` (0 để khóa tuyến). Đếm lần thử, kể cả provider lỗi;
không phải tổng usage của billing account Google. Geocoding giữ cache RAM 5 phút,
giới hạn 30 lookup/tài khoản/phút, 300/instance/phút và 4 upstream đồng thời.
Frontend cũng cache RAM, chống gọi chồng và chỉ tìm khi người dùng yêu cầu.

Maps JavaScript tính phí theo tải bản đồ; các giới hạn Routes trên không giới hạn
map load hoặc Geocoding. TV5 cần đặt quota riêng trong Google Cloud, theo dõi usage
và budget; budget alert không tự ngắt chi phí. Giá/free allowance cần kiểm lại ở
[bảng giá chính thức](https://developers.google.com/maps/billing-and-pricing/pricing).

## Triển khai (TV5)

1. Chạy `packages/database/sql/009-shipment-pricing.sql` bằng schema owner sau 001;
   môi trường hiện có cũng phải đủ migration phân công. Cấp API role
   SELECT/INSERT/UPDATE trên `shipment_quotes`, SELECT/INSERT trên
   `shipment_pricing`, SELECT/UPDATE trên `shipment_routing_budget`.
   Không chạy lại 001, không dùng migration của agent khác thay cho 009.
2. Cấu hình `GOOGLE_MAPS_SERVER_API_KEY` riêng ở backend, chỉ cho Geocoding API
   và Routes API. Key không đặt dưới tên `VITE_*`. Chọn application restriction
   phù hợp hạ tầng Cloud Run/egress; không dùng HTTP referrer restriction cho server.
3. Key trình duyệt `VITE_GOOGLE_MAPS_API_KEY` chỉ cho Maps JavaScript API và giới
   hạn referrer đúng Hosting/localhost cần dùng. `VITE_GOOGLE_MAPS_MAP_ID` là Map ID
   của nhóm; bỏ trống dùng `DEMO_MAP_ID` cho phát triển. Giữ key Embed hiện có với
   giới hạn phù hợp. Bật APIs/billing/quota do TV5 phụ trách, code không tự bật.
4. Deploy API/web đồng bộ sau migration và key. Web mới không dùng
   `VITE_CARTO_API_KEY`/`VITE_VIETMAP_API_KEY`; key cũ chỉ thu hồi sau khi các bản
   đang phục vụ đã chuyển hết. Không công khai key server trong log hay bundle.
5. Kiểm Cloud: tìm địa chỉ, chọn/đổi điểm, xem giá, xác nhận, xem giá của ba role,
   nhận đề nghị phân công, marker GPS di chuyển, đơn cũ không giả giá; kiểm
   quota/key lỗi cho thông báo rõ và không tạo đơn. Chưa có bằng chứng Cloud.

Tài liệu tham khảo: [Routes REST](https://developers.google.com/maps/documentation/routes/reference/rest/v2/TopLevel/computeRoutes),
[Maps loader](https://developers.google.com/maps/documentation/javascript/load-maps-js-api),
[marker truy cập bàn phím](https://developers.google.com/maps/documentation/javascript/advanced-markers/accessible-markers).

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
