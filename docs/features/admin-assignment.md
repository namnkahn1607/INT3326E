# Admin phân công tài xế

Nguồn: [PF SPEC 01 v1.4](../contracts/spec-baseline.md), FR02/AC02,
API02/03/04/11 và UI03. Dispatcher đã gộp vào ADMIN, giữ route `/admin`.
Phạm vi tài liệu là frontend phân công; backend transaction do phần API cung cấp.
Trang chi tiết riêng `/admin/shipments/:id` và báo thất bại sau pickup được mô tả
tại [vòng đời đơn](shipment-lifecycle.md); không ghép chúng vào thao tác Assign.

## Hành vi

- `/admin/shipments` giữ tra cứu trạng thái/mã vận đơn chính xác và phân trang riêng.
- `/admin/assignment` ưu tiên chọn tài xế, sau đó chọn đơn CREATED hoặc ASSIGNED.
  Desktop đặt tài xế bên trái, đơn bên phải; mobile xếp tài xế trước. Thẻ đơn
  chỉ tóm tắt mã, người nhận, trạng thái và địa chỉ, không mở chi tiết khi chọn.
- Tiêu đề và bộ lọc trạng thái được thu gọn. Nút “Xác nhận lựa chọn” nằm ở đầu
  cột đơn, bên ngoài vùng cuộn. Tải lại đơn bằng nút biểu tượng có nhãn truy cập.
- Hai danh sách cuộn độc lập và tải thêm bằng cursor; giữ các mục đã tải và
  lựa chọn hiện tại. Không có nút chuyển trang hoặc dòng đếm trang. Lỗi tải
  thêm giữ dữ liệu đang có, chỉ thử lại khi người dùng yêu cầu.
- Khi tài xế có GPS mới theo contract, xếp các đơn **đã tải** theo khoảng cách
  đường chim bay đến điểm lấy hàng, dùng hàm Haversine dùng chung. Tải thêm
  sẽ xếp lại; cùng khoảng cách giữ thứ tự server. GPS cũ/thiếu giữ thứ tự
  server. Không xếp toàn bộ đơn chưa tải, không tính đường đi hoặc ETA mới.
- “Xác nhận lựa chọn” đọc Detail hiện hành và mở dialog giữa màn hình, tối đa
  760px trên desktop. Chi tiết đơn và tài xế có hai vùng ngăn cách; mobile xếp
  dọc. Nội dung cuộn riêng, nút “Hủy”/“Xác nhận phân công” luôn ở chân dialog.
  Escape/đóng trả focus về nút mở. Chọn đơn hoặc mở dialog chưa gửi Assign.
- CREATED cho phân công; ASSIGNED cho gán lại trước pickup. Cùng tài xế hiện
  hành không gửi lại. PICKED_UP và terminal không cho phân công/gán lại.
  Tài xế có nhiều đơn vẫn được chọn theo contract.
- Chỉ nút xác nhận cuối gửi POST; chặn bấm lặp và đóng dialog khi đang ghi.
  Chỉ báo thành công sau response hợp lệ, sau đó tải lại cả hai danh sách.
- 409 do state thay đổi, timeout, lỗi mạng, 5xx hoặc response sai cần GET Detail
  để đối chiếu; không tự phát lại Assign. Đọc lại lỗi giữ khóa ghi, chỉ cho đọc
  lại. Muốn phân công tiếp phải chọn và xác nhận một ý định mới.
- `USER_NOT_PROVISIONED` là lỗi liên kết tài khoản, không phải conflict pickup.
- Đổi trạng thái trả danh sách đơn về đầu; tải thêm không xóa lựa chọn tài xế.
  Hủy request khi đổi query/route/tài khoản và bỏ qua response đã cũ.

## Contract sử dụng

| Method/path | Mục đích |
| --- | --- |
| GET `/v1/shipments` | Danh sách theo limit/cursor, tùy chọn status/trackingNumber |
| GET `/v1/shipments/{id}` | Detail và statusHistory |
| GET `/v1/drivers` | Chọn tài xế theo limit/cursor |
| POST `/v1/shipments/{id}/assign` | Body chỉ `{driverId}`, HTTP200 ShipmentResponse |

ID dùng sh_/usr_ + ULID theo [API contract](../contracts/api-contract.md). Bearer do client
chung cung cấp; không gửi actor, role hoặc Idempotency-Key của Create cho Assign.
Response phải khớp đơn/tài xế và trạng thái ASSIGNED.
DriverResponse và điều kiện GPS dùng đúng [Admin directory](admin-directory.md),
không chép lại schema hoặc suy ra online/offline từ số đơn active.

## Tích hợp và nghiệm thu

Backend danh sách/chi tiết/Assign được bổ sung ở develop `7b5754f`, đã merge
cùng `4b6c56a` vào nhánh frontend ngày 02/11/2026. UI/client hiện có tương thích
với handler mới, giữ thiết kế và contract; xem [bàn giao Admin](admin-assignment-handoff.md).
Đã kiểm tra UI với Nest thật và SQL PGlite cô lập: tạo/xem lại, gán/gán lại,
phân trang và phục hồi lỗi. Firebase và chọn địa chỉ là fixture; GPS ngoài scope.
Chạy từ gốc repo: `npm run test:integration --workspace=@parcelflow/web`.
Không dùng kết quả này thay nghiệm thu Firebase/Cloud SQL thật hoặc khóa
PostgreSQL đa connection. Sau deploy phát hiện hai enum SQL không so sánh trực
tiếp được; người dùng đã duyệt sửa tối thiểu projection/filter backend và test.
Xem kết quả hồi quy text/enum tại bàn giao. Không đổi API/nghiệp vụ, Driver,
GPS hoặc database nhóm; cần deploy bản sửa query để xác nhận lại trên Cloud.
