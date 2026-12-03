# Đăng ký Customer

Yêu cầu bổ sung của người dùng ngày 03/12/2026, triển khai từ `develop1@f59e514`.
Đây là tính năng mới ngoài bộ tài khoản demo cấp sẵn; không thay đổi quyền Driver/Admin.

## Luồng sử dụng

Từ trang đăng nhập chọn **Đăng ký Customer**, hoặc mở `/register`.
Nhập họ tên, số điện thoại, email, mật khẩu và xác nhận mật khẩu. Họ tên 2–100 ký tự;
số điện thoại 9–15 chữ số, có thể bắt đầu bằng `+`; mật khẩu tối thiểu 8 ký tự.
Form hỗ trợ trình quản lý mật khẩu, hiện/ẩn mật khẩu, báo lỗi tại trường và sáng/tối
dùng chung lựa chọn với đăng nhập. Không có mục chọn role.

Đăng ký xong chuyển về đăng nhập và hiện thông báo thành công. Customer có thể
đăng nhập, tạo và xem đơn ngay sau khi backend đã hoàn tất liên kết.
Nếu đăng ký bị gián đoạn, thử lại cùng email/mật khẩu. Khi phiên Firebase cũ đã mất,
client đăng nhập Firebase trước để chứng minh quyền sở hữu email đã có.

## API và dữ liệu

`POST /v1/auth/register-customer`, Bearer Firebase ID token, body `{name, phone}`.
UID/email luôn lấy từ danh tính đã xác minh; không nhận password, UID, email, role
trong body. Cả `FirebaseAuthGuard` và `RolesGuard` vẫn chạy. Chỉ handler này có
metadata cho phép danh tính chưa có role đi tiếp với phạm vi cố định CUSTOMER;
token đó vẫn bị 401 tại `/auth/me`, `/shipments` và các API thông thường.

Backend kiểm role hiện tại trên Firebase, ghi `users` với ID `usr_` ULID, UID,
email, họ tên, điện thoại và role CUSTOMER, rồi cập nhật custom claim phía server.
Không ghi đè profile đã tồn tại, không chuyển tài khoản Admin/Driver, không gắn UID
mới theo email trùng. Không cần migration: dùng DATA01 hiện có.

Hai hệ thống không có transaction chung. Nếu SQL thành công nhưng Firebase lỗi,
API trả 503; lần thử lại dùng UID cũ và hoàn tất claim, không tạo thêm user. Nếu
phản hồi claim bị mất, lần thử lại đọc trạng thái hiện tại. Chỉ trả 200 sau readback.
Client refresh token sau khi hoàn tất; mật khẩu chỉ gửi đến Firebase.

## Triển khai và kiểm chứng

Firebase cần bật nhà cung cấp Email/Password. Runtime API cần quyền quản lý custom
claims và SQL user cần INSERT/SELECT bảng `users`. TV5 triển khai API và web có
endpoint mới trước khi nghiệm thu Cloud; không tự đổi IAM, secret hoặc cấu hình DB.

Kiểm tra tự động: `npm run check`; `npm run test:integration --workspace=@parcelflow/web`.
Test API dùng Nest HTTP và PGlite thật, Firebase giả lập; kiểm tra role, replay,
trùng UID/email, SQL/Firebase lỗi và trường không được phép. Integration kiểm form
→ API thật → SQL, rồi Customer mới tạo đơn với đúng `senderId`.

Ngày 04/12: `npm run check` đạt (201 Worker/shared/load, 2 health, 531 API,
695 web; 137 ca phụ thuộc môi trường riêng bỏ qua theo điều kiện hiện có).
Integration 19/19 đạt, gồm Customer mới đăng ký và tạo đơn với đúng `senderId`.
Cảnh báo bundle trên 500 kB vẫn còn, không tăng ngưỡng để che cảnh báo.

[Kết quả browser](../evidence/customer-registration/browser.json): 390/1440px,
sáng/tối không tràn ngang; nút đăng ký cao 44px ở mobile; nhãn form, focus lỗi,
Tab, hiện mật khẩu, giữ input khi đổi theme và thử lại 503 → 200 đạt.

| Màn hình | Tối | Sáng |
| --- | --- | --- |
| 390px | [Ảnh](../evidence/customer-registration/register-390-dark.webp) | [Ảnh](../evidence/customer-registration/register-390-light.webp) |
| 1440px | [Ảnh](../evidence/customer-registration/register-1440-dark.webp) | [Ảnh](../evidence/customer-registration/register-1440-light.webp) |

Chưa nghiệm thu Firebase thật/Cloud; không dùng fixture để kết luận đã deploy.
