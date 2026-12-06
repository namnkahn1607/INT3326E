# Customer — địa chỉ và nhập nhanh, bản local 04/12/2026

Thực hiện theo ba yêu cầu của Đạt: sửa tìm địa chỉ không kết nối, sửa mất thông
tin quận/phường sau khi chọn điểm, thêm dán thông tin giao nhận từ tin nhắn.
Giữ local trên nhánh feature/local-vietnam-maps-20261204; chưa push/deploy.

## Cách dùng

Trong **Tạo đơn**, mở **Nhập nhanh bên gửi** hoặc **Nhập nhanh bên nhận**.
Dán rồi bấm **Tách và điền**. Ví dụ:

```text
Nguyễn Văn An 0912345678 Đại học UET Kiều Mai
```

Hoặc:

```text
Tên: Nguyễn Văn An
SĐT: +84 912 345 678
Địa chỉ: Đại học UET Kiều Mai, Hà Nội
Ghi chú: Cổng sau, tầng 2
```

Form điền tên, số điện thoại, tên đường/tòa nhà và chỉ dẫn riêng nếu có. Sau đó
mở hộp địa chỉ để người dùng kiểm tra, chọn quận/phường và xác nhận điểm. Không
tự tạo đơn hay chọn bừa một kết quả bản đồ. Địa chỉ mới phải chọn lại vị trí,
không gán tọa độ cũ cho địa chỉ mới. Các phần khác của đơn giữ nguyên.

Hỗ trợ số Việt Nam có đầu 0 hoặc +84, số có dấu cách/dấu chấm, số ngay trước
số nhà, nội dung có nhãn hoặc một dòng không nhãn. Giới hạn 1.200 ký tự/một
người; tên 2–100 ký tự, địa chỉ 5–255, ghi chú tối đa 150. Có nhiều số, thiếu
tên/địa chỉ hoặc nhãn lặp thì báo lỗi và không ghi đè dữ liệu. Số nước ngoài,
số máy lẻ hoặc nội dung chưa tách rõ vẫn có thể nhập bằng các ô hiện có.

## Nguồn tham khảo và phần đã áp dụng

| Repo | Đánh giá và sử dụng |
| --- | --- |
| [catamphetamine/libphonenumber-js](https://github.com/catamphetamine/libphonenumber-js) | Dùng trực tiếp npm 1.13.18, bản max để kiểm tra số Việt Nam bằng metadata đầy đủ; findPhoneNumbersInText và parsePhoneNumberFromString. Không tự viết lại quy tắc hợp lệ của nhà mạng. |
| [vantrong291/vn_address_standardizer](https://github.com/vantrong291/vn_address_standardizer) | Tham khảo các trường hợp viết tắt/thứ tự cấp hành chính. Repo là Python, chưa đưa thêm runtime hoặc sao chép mã nguồn vào app TS/Nest. |
| [quangtam/vietnam-address-converter](https://github.com/quangtam/vietnam-address-converter) | Tham khảo hướng chuyển địa chỉ cũ sang mới. Chưa áp dụng vì form và danh mục hiện dùng ba cấp trước 07/2025; tự đổi sẽ không khớp contract hiện có. |

Phần tách tên/nhãn dùng hàm nhỏ trong app; không gọi LLM hoặc dịch vụ phân tích
bên ngoài. Chỉ địa chỉ công khai được dùng trong luồng tìm bản đồ. Không gửi
nguyên chuỗi có tên/SĐT hay phần ghi chú riêng đến VIETMAP. Dữ liệu dán chỉ trong
bộ nhớ trang, xóa ô nguồn sau khi áp dụng, không lưu localStorage hoặc ghi log.

## Sửa mất dữ liệu khi chọn bản đồ

Trước đây đổi điểm có thể xóa ngay quận/phường; reverse chưa tải xong hoặc trả
thiếu thì thông tin bị mất. Nay luôn giữ dữ liệu đang nhập trong lúc tra ngược.
Kết quả đầy đủ mới cập nhật hệ thống hành chính. Nếu không đối chiếu đủ các cấp,
form giữ nguyên tên đường, chỉ dẫn, quận/phường; đánh dấu cần kiểm tra và chặn lưu
cho tới khi người dùng xác nhận hoặc điều chỉnh. Chỉ dẫn riêng không bị reverse
ghi đè. Giữ hủy request/loại kết quả cũ khi đổi điểm hoặc sửa địa chỉ.

## Sửa kết nối địa chỉ local

Đã xác nhận backend Cloud hiện trả 503 GEOCODING_UNAVAILABLE, còn API local
VIETMAP trả 200. Cấu hình local-only, giữ nguyên auth Firebase và business APIs:

- Web: http://localhost:5173 (origin được key Firebase cho phép).
- API geocoding: http://127.0.0.1:3001, dùng key trong apps/api/.env, Firebase/ADC.
- apps/web/.env.local đặt LOCAL_GEOCODING_PROXY=true; VITE_API_URL vẫn là URL
  Cloud HTTPS kết thúc /v1. Vite chỉ khi serve mới chuyển API base phía trình
  duyệt sang /v1: /v1/geocoding qua local, các API nghiệp vụ khác qua Cloud.
- Build production không dùng proxy hay địa chỉ localhost; key VIETMAP không
  vào env frontend. API local không có DATABASE_URL; không bật phân công nền.

Để bật lại local API, đặt API_PORT=3001, FIREBASE_PROJECT_ID=int3326e,
CORS_ORIGINS=http://localhost:5173, AUTO_DISPATCH_ENABLED=false trong apps/api/.env
cùng VIETMAP_API_KEY, rồi `npm start --workspace=@parcelflow/api` sau khi build API.
Không đổi Cloud, key restrictions, mật khẩu hoặc role để sửa hai lỗi này.

## Đã kiểm và giới hạn

Địa chỉ thật qua proxy đã trả 200 cho tìm UET/tra ngược ở Phúc Diễn; API Customer
settings qua proxy Cloud cũng trả 200. Đã kiểm mẫu người dùng ngay trên máy,
không gửi tên/SĐT mẫu tới dịch vụ ngoài. Unit test bao phủ số có dấu phân cách,
+84, số nhà sát SĐT, nhãn đảo thứ tự, trùng/nhiều số và giữ form khi lỗi. Test
form kiểm cả hai bên, bảo toàn bên còn lại, tọa độ cũ và không tự tạo đơn.
Gate local `VITE_API_URL=http://127.0.0.1:3000/v1 NODE_OPTIONS=--no-experimental-webstorage npm run check`
đạt: 1.959 test, 137 skipped theo môi trường; lint/typecheck/build qua. Tích hợp
UI/client → Nest → SQL PGlite: 27/27 đạt. Firebase/provider trong integration là
fixture; geocoding thật qua proxy được kiểm riêng như trên.

Proxy này chỉ xử lý geocoding. Báo giá và chỉ đường Driver vẫn theo API nghiệp
vụ Cloud đang chạy; muốn dùng VIETMAP cho các phần này cần cấu hình DB cho API
local hoặc triển khai bản backend mới khi nhóm cho phép. Chưa nghiệm thu Cloud
cho bản sửa này, chưa chạy trên điện thoại vật lý.

## Chẩn đoán lỗi báo giá Cloud trước khi gộp develop1

Đọc log revision backend-service-00049-wc8 ngày 04/12/2026 cho thấy request
POST /v1/shipments/quotes trả 503; log dependency_failure có stage pricing.database,
SQLSTATE 42P01. Truy vấn báo giá thiếu relation trong schema API đang dùng. Cần
kiểm tra và áp dụng SQL 009-shipment-pricing.sql vào đúng DB/schema bằng chủ sở
hữu, kèm quyền cho app; không kết luận đã sửa chỉ từ kết quả test local.
Revision đang chạy dùng image 90db12ea5164 và chưa cấu hình cả
GOOGLE_MAPS_SERVER_API_KEY lẫn VIETMAP_API_KEY. Khi rollout bản mới, dùng Services
key VIETMAP ở backend và deploy API/web cùng phiên bản. Không đưa key local vào
Git hoặc PR. Việc đẩy develop1 không chạy workflow CD hiện tại (chỉ main).

Không thử tạo báo giá Cloud mới để chẩn đoán; kết luận lấy từ log và metadata
hiện có. Chưa chạy migration, thay secrets, deploy hoặc mở khóa nút gửi đơn khi
chưa có giá hợp lệ. Các việc triển khai này vẫn cần người phụ trách Cloud làm.
