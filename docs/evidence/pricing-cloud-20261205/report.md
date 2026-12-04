# Báo giá Cloud — 05/12/2026

## Nguyên nhân và SQL

Cloud SQL `int3326esql` đang RUNNABLE. Log revision cũ
`backend-service-00049-wc8` ghi `pricing.database` / `42P01`. Cloud SQL Studio
(database/user `parcelflow`, schema `public`) xác nhận thiếu cả ba bảng của
SQL 009. Đã chạy migration trong transaction có lock/statement timeout;
kiểm tra lại có đủ bảng và quyền của user. Không sửa đơn hoặc tài khoản cũ.

## Cấu hình và bản thử

Key VIETMAP đã được người dùng cho phép lưu trong Secret Manager của project
`int3326e`, version 1. Không in key, không đưa vào source/bundle và không đổi IAM.
Backend dùng quyền đọc secret đã có của runtime service account.

Nguồn ứng dụng: develop1@4e335d6f9eee0980997888a0a0847354fee62cd8.
Cloud Build `95f4c0ef-30db-46de-9c30-4cd779e228b8` đạt. Image digest:
`sha256:0309d52bebf2d4ec6d98ada27b6674cbba929eca614dfe228b7f2110635d27c2`.

Revision thử `backend-service-00050-7zs` Ready. Firebase login, auth/me và
POST quotes đều 200 với tài khoản Customer tester; tuyến xe máy 3.971,4 m,
cước 25.000đ, chia phí cộng đúng tổng, báo giá có hạn. Chỉ lưu báo giá thử;
không tạo đơn, đề nghị hoặc thông báo giao hàng.

Web đã build với URL API production, kiểm không chứa key VIETMAP.
Version Hosting `f631a149270bbd3b` đã phát hành lên `int3326e.web.app`.
Có lưu thông tin revision/version cũ để rollback.

## Kiểm tra local

`npm run check`: lint, typecheck, test và build đạt; 1.984 test đạt,
137 bỏ qua theo môi trường. 27/27 bài tích hợp UI/client–Nest–PGlite đạt.
Lượt đầu bị sandbox chặn cổng loopback; chạy lại với quyền mạng local thì đạt.

## Giới hạn

Bản thử báo giá không chứng minh toàn bộ luồng tạo/giao đơn hoặc GPS Cloud.
Chưa chạy video full demo hoặc kiểm tra tạo/giao đơn Cloud trong lượt sửa này.

## Nghiệm thu production

Sau khi người dùng đồng ý triển khai, 100% traffic vào
`backend-service-00050-7zs`; health 200. Firebase login, auth/me và POST quotes
trên URL chính đều 200; cùng tuyến 3.971,4 m và cước 25.000đ. Backend dùng lại
báo giá còn hạn đã tạo khi thử revision, nên hai lượt kiểm tra chỉ có một
báo giá thử và không có đơn giao hàng mới.

Web public trả đúng bundle đã build (đối chiếu SHA-256), có hỗ trợ
`VIETMAP_MOTORCYCLE`; trang gốc, bundle và deep link Customer đều 200.
Lúc phát hành: 00:41 ngày 05/12/2026 (UTC+7). Giữ revision
`backend-service-00049-wc8` và Hosting version `b89e060a1298b224` để rollback.
Worker, IAM và các dữ liệu đơn/tài khoản hiện hữu giữ nguyên.
