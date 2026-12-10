# Trạng thái dự án

Cập nhật lần cuối: 2026-12-10

## Đã làm
- **Giai đoạn 1, Phân tích** (bản nháp): tầm nhìn và phạm vi, 70+ yêu cầu chức năng có mã và ưu tiên, ma trận vai trò và quyền, 80+ quy tắc nghiệp vụ có mã BR, yêu cầu phi chức năng với số đo.
- **Giai đoạn 2, Thiết kế kiến trúc và dữ liệu** (bản nháp): kiến trúc hệ thống, luồng thanh toán/làm bài/video, chiến lược cache/hàng đợi/tìm kiếm, tư vấn hạ tầng, 11 ADR, mô hình miền và bất biến dữ liệu, lộ trình và rủi ro.

## Đang chờ
- Chủ dự án duyệt phân tích và kiến trúc (xem các mục "Chờ chốt" trong `DECISIONS.md`, nhất là C1 đến C4, C9).
- Chưa đẩy được lên GitHub từ Claude vì connector GitHub bị quản trị viên tổ chức tắt; chủ dự án tự push.

## Bước tiếp theo (sau khi duyệt)
1. **Giai đoạn 3, Thiết kế UX/UI**: luồng người dùng theo vai trò, wireframe, hệ thống thiết kế (tên và nhận diện khi có), prototype các luồng chính (mua khóa, học, làm bài, hỏi đáp, quản trị).
2. **Giai đoạn 4, Thiết kế chi tiết API và schema**: OpenAPI, DDL PostgreSQL, ma trận quyền dạng mã.
3. **Giai đoạn 5, Phát triển** bắt đầu từ M0 (nền móng), M1 (định danh), song song đăng ký merchant cổng thanh toán.

## Rủi ro đang mở
- Phạm vi lớn: giữ phát hành theo R1 đến R4.
- Thủ tục merchant cổng thanh toán và tư vấn pháp lý có thể là đường găng.
- Nội dung thật (video, tài liệu, câu hỏi, bản quyền đề) là đường găng của ra mắt.
