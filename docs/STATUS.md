# Trạng thái dự án

Cập nhật lần cuối: 2026-12-10 (cuối ngày)

## Đã làm
- **Giai đoạn 1, Phân tích** (bản nháp): tầm nhìn và phạm vi, 96 yêu cầu chức năng có mã và ưu tiên, ma trận vai trò và quyền, 61 quy tắc nghiệp vụ có mã BR, yêu cầu phi chức năng với số đo.
- **Giai đoạn 2, Thiết kế kiến trúc và dữ liệu** (bản nháp): kiến trúc hệ thống, luồng thanh toán/làm bài/video, chiến lược cache/hàng đợi/tìm kiếm, tư vấn hạ tầng, 11 ADR, mô hình miền và bất biến dữ liệu, lộ trình và rủi ro.

- **Giai đoạn 3, Thiết kế UX/UI** (bản xem trước đã có, chờ duyệt chính thức): 32 màn hình, hệ thống thiết kế, thương hiệu Neon (`design/`).
- **Giai đoạn 4, Thiết kế API và dữ liệu** (bản nháp): `db/schema.sql` (chạy được trên PostgreSQL 16, kèm `db/tests/invariants.sql` kiểm 23 kiểm tra (bất biến và phân vùng)), quy ước và danh sách endpoint v1 (`docs/04-api/`), thiết kế tự tạo đề từ tệp, **kiểm soát tăng trưởng dữ liệu** (phân vùng, vòng đời, ngân sách truy vấn; `04-data-growth.md`).

## Đang chờ
- Chủ dự án duyệt phân tích và kiến trúc (xem các mục "Chờ chốt" trong `DECISIONS.md`, nhất là C1 đến C4, C9).
- Chưa đẩy được lên GitHub từ Claude vì connector GitHub bị quản trị viên tổ chức tắt; chủ dự án tự push.

## Bước tiếp theo (sau khi duyệt)
1. Chủ dự án duyệt giai đoạn 3 và 4; đăng ký tên miền; bắt đầu thủ tục merchant thanh toán.
2. **Giai đoạn 5, Phát triển** bắt đầu từ M0 (nền móng), M1 (định danh), song song đăng ký merchant cổng thanh toán.

## Rủi ro đang mở
- Phạm vi lớn: giữ phát hành theo R1 đến R4.
- Thủ tục merchant cổng thanh toán và tư vấn pháp lý có thể là đường găng.
- Nội dung thật (video, tài liệu, câu hỏi, bản quyền đề) là đường găng của ra mắt.
