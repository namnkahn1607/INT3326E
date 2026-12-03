# Customer/Admin — theo dõi GPS

Nguồn hiện hành: [PF SPEC 01 v1.4](https://docs.google.com/document/d/1S9gY8a08d8-9Rd4bhTOeT_IAJUrYtFnZtDKjKKEpuq8/edit),
FR05/AC05, UI01/03, API09/11 và SC05/06. Phạm vi TV3 tuần 8 theo lịch hiện hành;
nền tảng tracking được làm trước theo lịch kỹ thuật cũ. Không thay API/Driver/Worker/SQL.
Thứ tự ưu tiên nguồn xem [baseline](../contracts/spec-baseline.md).

## Theo dõi đơn

Chi tiết Customer/Admin có bản đồ Leaflet dùng cấu hình tile hiện có, hai điểm
lấy/giao và marker tài xế từ GET `/v1/shipments/{id}/tracking`.
Đọc ngay khi mở, rồi 5 giây sau request trước hoàn tất; chỉ một request đang chạy.
Rời trang, đổi đơn/tài khoản hoặc xác nhận đơn terminal hủy request/timer.
Terminal từ tracking dừng tự đọc; người dùng vẫn có thể đọc lại thủ công.
Terminal đã được Detail/action xác nhận ẩn panel GPS ngay, không chờ chu kỳ sau.

Response kiểm tra đúng ID, đủ key, enum/tọa độ/timestamp và nullable theo SC05.
CREATED/terminal không được trả vị trí/timestamp driver; thiếu GPS không giả 0,0.
Tọa độ 0,0 hợp lệ vẫn được vẽ. Reassign thay marker theo driver của snapshot mới.

Nhãn mới/cũ dùng isLocationStale và tuổi locationClientTimestamp trong [0,30] giây.
GPS cũ là vị trí ghi nhận gần nhất, không gọi là vị trí trực tiếp. Đồng hồ UI
cập nhật khi chờ request; thời điểm đọc thành công tránh nhầm mẫu mới nhận là future
chỉ vì tick giao diện chưa chạy. receivedAt không thay thế thời điểm mẫu.

Lỗi đọc xóa marker/tọa độ GPS cũ khỏi view. Khi đã đọc được Detail đúng quyền,
loading, tải lại thủ công hoặc lỗi transient giữ cùng map instance và hai điểm
giao nhận của đơn, giúp tránh tải lại tile. Không lưu snapshot GPS để dự phòng.
Vùng thông báo có chiều cao tối thiểu để bản đồ không bị đẩy khi đổi trạng thái.
Mỗi mẫu GPS mới không tự căn lại viewport; driver mới hoặc đơn khác căn lại khung.
Lỗi transient tiếp tục thử đọc sau 5 giây;
401/403/404, tài khoản chưa liên kết hoặc response sai ẩn bản đồ và dừng tự đọc,
có nút thử lại.
Không tự ghi lại trạng thái hoặc suy kết quả mutation từ marker.
Không tính ETA, deadline, late hoặc tuyến đường trong frontend.

## ETA trên Customer/Admin — tuần 10

Panel chung hiển thị dữ liệu `eta` của API09 khi đơn `PICKED_UP`, GPS còn mới:
`estimatedSeconds` đổi sang phút và làm tròn lên để trình bày; `distanceMeters`
hiện mét hoặc km; giờ tới lấy nguyên `estimatedArrivalAt`, dùng formatter
ngày/giờ hiện có. Giá trị 0 vẫn hiển thị 0, không suy thành đã giao hàng.
Không tính Haversine/vận tốc/countdown hoặc thay `expectedDeliveryAt`.

Chú thích đúng phạm vi: “Ước lượng đường chim bay, không phải hạn giao.”
Khi chưa có ETA, hiện lý do bằng tiếng Việt:

| `etaUnavailableReason` | Hiển thị |
| --- | --- |
| `NOT_PICKED_UP` | Chưa lấy hàng, chưa có ước tính thời gian tới |
| `LOCATION_MISSING` | Chưa có GPS để ước tính thời gian tới |
| `LOCATION_STALE` | GPS đã cũ, chưa thể ước tính thời gian tới |
| `CONFIG_INVALID` | Tạm thời chưa có ước tính thời gian tới |

Trong lúc chờ request, mẫu quá 30s theo freshness hiện có cũng ẩn ETA cũ.
Loading/lỗi không dựng số ước tính; đổi scope xóa dữ liệu cũ. Khi refresh,
snapshot cùng scope chỉ được giữ nếu GPS vẫn còn mới. Terminal ẩn ETA và
dừng polling như trước. Component không thêm request hoặc timer riêng.

Xem [bàn giao ETA frontend](tracking-eta-handoff.md) để biết mức mock/local,
ảnh 390/1440px và phần nghiệm thu Cloud còn mở.

## Bản đồ tài xế Admin

`/admin/live-map` dùng GET `/v1/drivers?limit=20&cursor=...`, giữ trang hiện tại
khi polling. API11 parser dùng SC06; không quét các trang khác hoặc tự thêm query.
Chuyển trang/tài khoản hủy read cũ. Bộ lọc chỉ áp dụng trong trang đang hiển thị;
giữ phân trang, không tự quét toàn bộ danh sách.

Giao diện cập nhật 26/11: bỏ tiêu đề/mô tả, thời gian cập nhật và thống kê trên
bản đồ; map tận dụng chiều cao viewport. Danh sách gọn gồm tên, số đơn và chấm
trạng thái có nhãn truy cập/tooltip. Nút biểu tượng lọc mở bốn lựa chọn:
Tất cả, Đang hoạt động, Đang dừng, Offline; hỗ trợ radio bàn phím, Escape và
đóng khi bấm ngoài. Nút tải lại và phân trang nằm trong cột danh sách.

Theo quy ước tạm đã được chấp thuận cho UI: GPS mới = xanh/Đang hoạt động;
GPS quá 30s hoặc API báo cũ = vàng/Đang dừng; thiếu GPS = đỏ/Offline.
Đây không phải tốc độ xe hay kết nối thực tế. Chấm và marker đổi màu khi GPS
già đi kể cả trong lúc chờ poll. Marker fleet là ảnh xe máy chở bưu kiện;
marker chi tiết đơn Customer/Admin giữ nguyên. Tài xế thiếu tọa độ chỉ có
chấm đỏ trong danh sách, không tạo vị trí giả. Lọc Offline vẫn giữ nền map,
không remount khi đổi bộ lọc. Lỗi API xóa danh sách/marker cũ như trước.

activeShipmentCount không phải onlineFlag; không hiển thị điện thoại/biển số/đơn
đang giao do tự suy đoán. Marker chỉ cho vị trí API trả về; missing không sinh điểm.
Hết dữ liệu hoặc lỗi hiển thị rõ, không khôi phục danh sách minh họa cũ.
Tên và trạng thái có nhãn truy cập, marker nhận focus bàn phím; giữ reduced
motion, giao diện sáng/tối. Mobile đặt map phía trên danh sách cuộn gọn.

Ba ảnh do người dùng cung cấp được tách nền trắng và bóng oval bằng imagegen
built-in, lưu WebP giữ nguyên alpha tại `apps/web/src/assets/driver-markers/`
(`active.webp`, `stopped.webp`, `offline.webp`). Ảnh có kích thước hiển thị
40×46px trong vùng bấm 44×48px, không thêm nền trắng/viền bao; không đổi quy ước trạng thái hoặc tọa độ.

API đọc đúng quyền/snapshot, lưu GPS SQL và chống trùng thuộc backend/Worker.
Kết quả kiểm tra và điều kiện nối xem [bàn giao tracking](live-tracking-handoff.md).
