# Bản đồ Việt Nam — bản local 04/12/2026

Nhánh `feature/local-vietnam-maps-20261204` từ `develop1@d6a097d`.
Thay nhà cung cấp theo yêu cầu của Đạt (TV6); giữ giao diện Driver của Quang.
Không push, mở PR, chạy migration, deploy hoặc thay cấu hình Cloud.

## Những phần đã thay

| Luồng | Thực hiện |
| --- | --- |
| Customer chọn điểm, theo dõi đơn | Component Leaflet + MapLibre, nền OpenFreeMap; vẫn chọn điểm và giữ viewport khi GPS cập nhật |
| Admin bản đồ đội xe | Dùng cùng nền; giữ ảnh ghim, trạng thái và thao tác chọn tài xế |
| Driver đến điểm lấy/giao | Mở tuyến ngay trong app, không còn iframe Google; đường màu cam, km và phút ước tính bằng xe máy |
| Tìm/chọn địa chỉ | Autocomplete → Place v4; reverse khi chọn điểm; tên Hà Nội ba cấp khớp danh mục hiện có |
| Tính cước | Khoảng cách đường bộ VIETMAP motorcycle, vẫn giữ công thức phí và transaction xác nhận đơn |
| Quyền truy cập tuyến | Chỉ tài xế được gán đơn; điểm đến lấy từ DB theo trạng thái, không nhận từ client |

Giữ tên file `google-map.tsx`/`google-map-context.ts` làm lớp tương thích import
để không sửa hàng loạt giao diện. Nội dung chạy thật đã chuyển sang Leaflet và
OpenFreeMap; module SDK Google cũ còn trong repo nhưng không được luồng map import.
Nền sáng, ưu tiên tên tiếng Việt/tên địa phương, giữ attribution OSM/OpenMapTiles.

`POST /v1/shipments/:id/directions` nhận đúng `{lat,lng}`. Server trả
`{distanceMeters,durationSeconds,points:[{lat,lng}]}`; ASSIGNED đến điểm lấy,
PICKED_UP đến điểm giao. Kiểm quyền và trạng thái trước cả đọc cache. Đơn đã
kết thúc bị từ chối. Không gửi người nhận, số điện thoại, ghi chú, Firebase token
hoặc driver-session token đến nhà cung cấp.

Chỉ tính tuyến khi mở; mẫu GPS mới không gọi lại route. Đóng/hủy/chuyển đơn hủy
request UI cũ. Lỗi tuyến không chặn gửi GPS và không tạo giá giả. Bộ giới hạn SQL
và cache dùng như phần [báo giá](shipment-pricing.md#bản-đồ-và-kiểm-soát-số-lần-gọi--cập-nhật-local-04122026).

## Cấu hình local

Web không cần API key cho nền OpenFreeMap. Key đã được người dùng đặt tại
`apps/api/.env` (gitignored), chỉ kiểm tra tồn tại và dùng ở backend; không in key.

```dotenv
VIETMAP_API_KEY=<Services key có quyền Autocomplete/Place/Reverse/Route v4>
VIETMAP_ROUTES_MONTHLY_LIMIT=1000
```

Để chạy đầy đủ local, API còn cần cấu hình Firebase/ADC và DATABASE_URL của môi
trường đã có migration nghiệp vụ/SQL 009. Chạy API từ workspace app để nạp đúng
`apps/api/.env`; thêm origin localhost của Vite vào CORS_ORIGINS.

```sh
npm run build --workspace=@parcelflow/api
npm start --workspace=@parcelflow/api
npm run dev --workspace=@parcelflow/web -- --host localhost --port 5173 --strictPort
```

`VITE_API_URL` phải trỏ API local nếu muốn dùng VIETMAP qua app local. Bản web
local đang trỏ API Cloud hiện có thì chỉ phần nền bản đồ đã đổi; tra địa chỉ/báo
giá vẫn do backend Cloud cũ xử lý và endpoint directions mới chưa có trên Cloud.
Không tự đổi Cloud hoặc kết nối DB thật thay cho người phụ trách triển khai.

## Đã kiểm

- Gate toàn repo `VITE_API_URL=http://127.0.0.1:3000/v1 NODE_OPTIONS=--no-experimental-webstorage npm run check`:
  1.937 test đạt, 137 ca theo môi trường bỏ qua; lint/typecheck/build đạt.
- Tích hợp UI/client → Nest → SQL PGlite: 27/27 ca đạt. Firebase và provider là
  fixture; có ca riêng quyền sở hữu, chọn đúng điểm lấy/giao, đơn kết thúc và
  xác nhận chỉ đường không ghi current_locations.
- Test geocoding/pricing API: 61/61 đạt, gồm timeout/cache/quota, lọc dữ liệu,
  tọa độ, payload lớn, lỗi provider và không lộ key.
- Test web liên quan bản đồ/GPS: 111/111 ở vòng đầu; gate cuối kiểm toàn bộ web.
- VIETMAP thật qua code API đã build: tìm 144 Xuân Thủy, resolve tọa độ và tên
  đường, reverse địa chỉ, tuyến xe máy đến 21.0285/105.8342. Kết quả thử:
  6.684,9 m, 807 giây, 167 điểm đường. Đây là kết quả của tuyến mẫu, không là cam
  kết ETA hay nghiệm thu pipeline GPS Cloud.
- Chrome trên máy: nền tải thật, tên đường tiếng Việt, ghim pickup/dropoff/driver;
  component tuyến thật hiển thị đường màu cam trong khung rộng 390 px.
  Dữ liệu minh họa được ghi rõ; không đăng nhập hộ hoặc tạo đơn Cloud trong lần kiểm này.

Lượt baseline ban đầu dùng symlink dependency cũ gây lỗi typecheck; đã thay bằng
`npm ci` riêng. Test HTTP cần quyền mở loopback. Unit test không dùng VITE_API_URL
Cloud vì fake timers có thể gây lỗi HTTP/2 idle timeout của Node 26; lệnh gate ở
trên cố định API loopback. Không bỏ hoặc nới assertion để cho qua.

Một test tích hợp cũ vẫn bấm nút “Tìm đơn” đã bị giao diện Quang bỏ. Chỉ cập nhật
test để đợi request debounce thực tế; giữ kiểm tra tìm kiếm/phân trang/phân quyền.
Còn cảnh báo chunk web lớn: MapLibre được lazy-load khi mở bản đồ, bundle chính
và bộ vẽ vẫn có chunk trên 500 kB; không chặn build.

## Chưa nghiệm thu

- Chưa triển khai API/web mới lên Cloud; chưa chạy các luồng mới với Cloud SQL,
  Firebase thật và ba tài khoản trên bản triển khai mới.
- Chưa thử trên điện thoại vật lý, mạng di động hoặc chứng minh khả năng phục hồi
  khi dịch vụ bản đồ công cộng ngừng hoạt động. Nền map cần WebGL và kết nối mạng.
- TV5 cần deploy API và web đồng bộ, cấp key backend và kiểm quota/số dư VIETMAP.
  Không cần thêm migration hay server bản đồ cho thay đổi này ngoài SQL 009 đã có.

## Nguồn kỹ thuật

- [OpenFreeMap và attribution](https://openfreemap.org/)
- [MapLibre/Leaflet tích hợp chính thức](https://openfreemap.org/quick_start/)
- [VIETMAP Autocomplete v4](https://maps.vietmap.vn/docs/map-api/autocomplete-version/autocomplete-v4/)
- [VIETMAP Place v4](https://maps.vietmap.vn/docs/map-api/place-v4/)
- [VIETMAP Reverse v4](https://maps.vietmap.vn/docs/map-api/reverse-version/reverse-v4/)
- [VIETMAP Route v4](https://maps.vietmap.vn/docs/map-api/route-version/route-v4/)

## Xem nhanh trên máy

Vite local dùng đúng origin `http://localhost:5173`. Trang kiểm component độc lập ở
`http://localhost:5173/.local-map-preview/index.html` dùng chính component của app,
map thật và tuyến VIETMAP mẫu đã lưu; ghi rõ dữ liệu minh họa, không ghi Cloud.
Thư mục `.local-map-preview` tự gitignore toàn bộ, không đưa vào commit hoặc bundle.
Ảnh và log tại `snapshots/maps-20261204` trong thư mục dự án trên máy (ngoài worktree).
API local hiện chỉ có key VIETMAP, chưa có DATABASE_URL/Firebase/CORS; không kết luận
luồng ba role chạy đầu-cuối trên Cloud đã đạt từ trang kiểm component này.

## Sửa cổng đăng nhập local — 04/12/2026

Key Firebase hiện có chặn referrer `http://127.0.0.1:5187/` và
`http://127.0.0.1:5188/` (HTTP 403). `http://localhost:5173/` đăng nhập được
(HTTP 200); API `/auth/me` xác nhận ADMIN và CORS cho origin này.
Đã mở lại Vite cùng mã nguồn ở localhost:5173, không sửa key restrictions hoặc
CORS Cloud, không đổi mật khẩu/quyền. Không dùng liên kết cổng 5188 cũ để login.

## Customer: nối tra địa chỉ local và dán nhanh — 04/12/2026

Đã bật API local cổng 3001 bằng key hiện có và ADC. Vite serve trên localhost:5173
proxy geocoding sang API này, business API sang Cloud hiện có. Production build
giữ URL Cloud. Đã kiểm tìm UET và reverse 200; Customer settings Cloud 200.
Chưa có DB cho API local nên không suy diễn báo giá/chỉ đường mới đã chạy Cloud.
Có thêm sửa giữ quận/phường khi đổi điểm và nhập nhanh liên hệ hai bên.
[Bàn giao Customer](customer-quick-fill.md).
