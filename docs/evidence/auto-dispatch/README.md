# Nghiệm thu tự gán — 04/12/2026

Môi trường: local. Nest HTTP và SQL PGlite thật, Firebase fixture. Ảnh Chrome
dùng Auth/API fixture, không phải dữ liệu Cloud hay bằng chứng phát GPS thật.
Không sửa UI/GPS Driver, Worker, secret, IAM hoặc cấu hình Cloud.

## Kết quả

| Kiểm tra | Kết quả |
| --- | --- |
| `npm run check` | Đạt: lint, typecheck, test, build |
| Worker/shared/load | 201 đạt, 8 bỏ qua |
| Health e2e | 2 đạt |
| API | 676 đạt, 129 bỏ qua |
| Web | 714 đạt |
| Tổng cổng kiểm tra chuẩn | 1.593 đạt, 137 ca cần PostgreSQL/Firebase emulator bỏ qua |
| `npm run test:integration --workspace=@parcelflow/web` | 22/22 đạt, có 3 ca Admin tự gán mới |
| OpenAPI | JSON hợp lệ, mọi tham chiếu nội bộ tồn tại |
| Chrome 390/768/1440px | Không tràn ngang, một nút tự gán trên toolbar |
| Sáng/tối, bàn phím, reduced-motion | Đạt với fixture; Space gửi một PATCH, trả focus về nút |

Backend điều phối có 81 test: thuật toán 14, HTTP/SQL hai schema 62, runtime 5.
Web có thêm 9 test nút điều khiển và 10 test hợp đồng, đều nằm trong cổng chuẩn.
Build web còn cảnh báo chunk trên 500 kB như baseline, không làm build lỗi.

Ba ca tích hợp mới kiểm UI Admin → Nest → SQL: bật chạy ngay và ghi offer
ACCEPTED/AUTO; CONFIRM giữ CREATED đến khi API nhận lựa chọn; tắt hủy đề nghị
chờ nhưng giữ nguyên đơn và hai danh sách chính. Các ca backend khác kiểm từ
chối/hết hạn, opt-out, tải, quyền, rollback, idempotency và mất phản hồi commit.

Không có request `/locations` hoặc `/driver/dispatch-availability` từ trang
Admin fixture khi bật/tắt. Test chuẩn không chứng minh khóa native PostgreSQL
nhiều connection; adapter PGlite tuần tự hóa transaction.

## Ảnh

![Admin desktop 1440px, giao diện tối](admin-1440-dark.png)

![Admin mobile 390px, giao diện tối](admin-390-dark.png)

![Admin tablet 768px, giao diện sáng](admin-768-light.png)

Chưa nghiệm thu Cloud hoặc GPS thiết bị thật. Cần apply migration 003, cấu hình
runtime/scanner, nối Driver modes/lease/GPS/response rồi kiểm toàn luồng theo
[bàn giao](../../features/auto-dispatch.md).
