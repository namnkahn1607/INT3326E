# Đăng nhập và đăng ký màu cam — 04/12/2026

React + CSS theo stack hiện có, không thêm framework/dependency. Nền trắng,
CTA cam `#F97316`, hover `#EA580C`, input xám nhạt `#F8FAFC`, viền `#E2E8F0`.
Đăng nhập dùng email; không thêm username trong UI/backend. Giữ CTA trắng/cam
theo mẫu được yêu cầu. Đăng ký giữ tên/email/SĐT/mật khẩu/xác nhận theo hợp đồng
đang có (tên 2–100, SĐT 9–15 chữ số có thể có `+`, mật khẩu ít nhất 8 ký tự).
Đăng nhập kiểm mật khẩu tối thiểu 6 ký tự theo yêu cầu riêng.

## Bố cục và hành vi

- Desktop từ 1024px: hai cột 50/50 toàn chiều cao, ảnh trái nền kem và vòng
  tròn pastel; form phải tối đa 420px. Đăng ký 5 trường: tên toàn hàng, email/SĐT
  và hai mật khẩu chia cặp. Input đăng ký 50px, đăng nhập 52px, CTA pill 54px.
- Mobile padding ngang 24px, form một cột; login có minh họa 210px, register
  vào thẳng form. Input 16px tránh tự zoom trên iOS, hỗ trợ safe area và cuộn.
- `LoginScreen` nhận callback độc lập `onLogin`, `onGoogleLogin`,
  `onFacebookLogin`, `onForgotPassword`, `onNavigateRegister`. Adapter và chờ
  `/auth/me` nằm ở `LoginPage`; không điều hướng chỉ vì Firebase thành công.
- Ghi nhớ bật thì Firebase local persistence; mặc định chỉ phiên trình duyệt.
  Firebase được khởi tạo để khôi phục được cả hai loại phiên. Không tự lưu mật khẩu.
- Enter desktop gửi form, mobile Next chuyển Email → Mật khẩu, Done gửi form.
  Chặn gửi trùng và thao tác auth chồng nhau; giữ dữ liệu khi lỗi, focus lỗi.
- Quên mật khẩu dùng dialog có email riêng và Firebase reset email. Xác nhận
  trung tính cả khi tài khoản không tồn tại, không lộ danh sách email.
- Bỏ intro lúc mở web; chỉ chờ kiểm phiên ban đầu, không tháo form khi auth
  cập nhật sau đó. Giữ các route và guard Customer/Admin/Driver hiện có.

## Điều kiện Google/Facebook

Đã có adapter Firebase SDK; chưa thay cấu hình Firebase/Google/Meta trên Cloud.
Không cần API Nest riêng để đổi Google/Facebook token: Firebase xử lý OAuth,
sau đó app gửi Firebase ID token tới `/v1/auth/me` để xác minh role như trước.

1. Bật Google và Facebook trong Firebase Authentication → Sign-in method.
   Google cần support email; Facebook cần App ID và App Secret từ Meta.
   **App Secret chỉ đặt trong Firebase Console, không đưa vào Vite/env frontend.**
2. Thêm domain web vào Firebase Authorized domains, bao gồm domain local cần
   kiểm. Cấu hình `VITE_FIREBASE_AUTH_DOMAIN` phải cùng dự án đang dùng.
3. Meta thêm URL callback chính xác Firebase Console cung cấp, thường là
   `https://<auth-domain>/__/auth/handler`, bật Web OAuth Login và cấu hình
   domain/Site URL. Client yêu cầu scope email; người dùng có thể từ chối hoặc
   tài khoản Facebook không có email, nên không giả email/role trong backend.
4. Facebook Development chỉ dành tài khoản có vai trò kiểm thử trong app.
   Khi mở công khai cần Live và hoàn thành các yêu cầu quyền/xác minh/chính
   sách mà Meta Dashboard hiển thị cho app cụ thể; chưa xác minh các mục này.
5. UID đã có role/business profile mới vào cổng tương ứng. UID mới chưa có
   role cần hoàn tất đăng ký Customer; không nâng quyền theo email trùng, không
   tự liên kết hai provider khi gặp `account-exists-with-different-credential`.
6. Cho phép popup. UI báo rõ khi đóng/chặn popup, provider chưa bật, sai domain
   hoặc trùng email thuộc cách đăng nhập khác; không báo thành công giả.

Nguồn: [Google Firebase](https://firebase.google.com/docs/auth/web/google-signin),
[Facebook Firebase](https://firebase.google.com/docs/auth/web/facebook-login),
[Firebase persistence](https://firebase.google.com/docs/auth/web/auth-state-persistence),
[gửi email đặt lại mật khẩu](https://firebase.google.com/docs/auth/web/manage-users#send_a_password_reset_email).

## Asset và kiểm tra

Ảnh minh họa `apps/web/public/assets/images/login_delivery_hero.png` là PNG
1448×1086 có alpha, tạo bằng công cụ imagegen tích hợp từ ảnh tham khảo người
dùng. Prompt: chỉ giữ người giao hàng áo cam cầm kiện hàng cùng xe máy cam/trắng,
mũ/quần navy và bóng đất nhẹ; bỏ chữ, form, logo và nền, không thêm cảnh vật.
Asset dùng chung cho cả hai màn hình, đã lưu trong repo.

Local: 65 test auth liên quan đạt (bao gồm UI, adapters, role/session,
provision/link credential, intro removal), lint và build web đạt; DOM desktop
1366×768/mobile390 kiểm kích thước, overflow và ảnh tải được. Không tạo ảnh minh
chứng, không chạy kiểm tổng thể. Test đăng ký UI → Nest → PGlite riêng đạt 1/1,
Firebase fixture. Chưa nghiệm thu OAuth thật hoặc deploy Cloud.
