# Báo cáo kiểm tra rollback API ParcelFlow

**Ngày kiểm tra** 01/12/2026 (UTC+7)  
**Môi trường** Cloud Run, project `int3326e`, vùng `asia-southeast1`, dịch vụ `backend-service`  
**Kết quả** Đã thử rollback trên Google Cloud Console. Sau buổi thử, revision CD mới nhất `backend-service-00045-qwt` nhận 100% traffic.

## Mục tiêu

Xác minh có thể chuyển traffic API về revision liền trước. Sau lượt thử, người thực hiện đưa traffic sang revision CD mới nhất.

## Bằng chứng

| Hạng mục | Kết quả quan sát |
| --- | --- |
| Baseline Cloud Run | `spec.traffic` và `status.traffic` cùng ghi `backend-service-00043-tjb` nhận 100% traffic. |
| Baseline HTTP | Lúc 14:29:16, `GET /health` trả HTTP 200 và JSON `{"status":"ok","service":"api"}`. |
| Revision đích | `backend-service-00042-4nj` đứng ngay trước revision đang phục vụ trong lịch sử deploy. Cloud Run báo `Ready=True`, `ContainerHealthy=True` và `Active=False` với lý do `Retired`. |
| Rollback trên Console | Người thực hiện xác nhận đã chuyển 100% traffic từ `backend-service-00043-tjb` sang `backend-service-00042-4nj` qua **Manage traffic**. |
| Chuyển sang bản CD mới nhất | Sau lượt thử, người thực hiện chuyển traffic sang `backend-service-00045-qwt`. Ảnh Cloud Run xác nhận revision này nhận 100% traffic. |
| Kiểm tra HTTP sau các lần chuyển | Chưa có kết quả `/health` hoặc tracking API09 được ghi nhận. |

URL dịch vụ dùng để kiểm tra là `https://backend-service-wcvss3dnxa-as.a.run.app`.

## Kết luận

Đã hoàn thành diễn tập chuyển traffic theo thứ tự `00043-tjb → 00042-4nj → 00045-qwt`. Phạm vi xác nhận của lượt thử là định tuyến traffic. Xem các bước kiểm tra dịch vụ trong [quy trình triển khai](../features/deploy.md#rollback-api-về-revision-trước).
