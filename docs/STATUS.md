# Trạng thái dự án

Cập nhật lần cuối: 2026-12-11

## Đã làm
- **Giai đoạn 1, Phân tích** (bản nháp): tầm nhìn và phạm vi, 96 yêu cầu chức năng có mã và ưu tiên, ma trận vai trò và quyền, 61 quy tắc nghiệp vụ có mã BR, yêu cầu phi chức năng với số đo.
- **Giai đoạn 2, Thiết kế kiến trúc và dữ liệu** (bản nháp): kiến trúc hệ thống, luồng thanh toán/làm bài/video, chiến lược cache/hàng đợi/tìm kiếm, tư vấn hạ tầng, 11 ADR, mô hình miền và bất biến dữ liệu, lộ trình và rủi ro.

- **Giai đoạn 3, Thiết kế UX/UI** (bản xem trước đã có, chờ duyệt chính thức): 32 màn hình, hệ thống thiết kế, thương hiệu Neon (`design/`).
- **Giai đoạn 4, Thiết kế API và dữ liệu** (bản nháp): `db/schema.sql` (chạy được trên PostgreSQL 16, kèm `db/tests/invariants.sql` kiểm 23 kiểm tra (bất biến và phân vùng)), quy ước và danh sách endpoint v1 (`docs/04-api/`), thiết kế tự tạo đề từ tệp, **kiểm soát tăng trưởng dữ liệu** (phân vùng, vòng đời, ngân sách truy vấn; `04-data-growth.md`).

- **Bổ sung theo yêu cầu mới (D15, D16)**: bộ thành phần nền; điện thoại và máy tính bảng cho học sinh, phụ huynh, giáo viên; khu ôn thi chuyên; thách đấu; thi 1-1 giáo viên và học sinh (tổng 51 bảng thiết kế). Thêm yêu cầu nhóm L, quy tắc BR-RTM-01..12, ADR-14/15, 11 bảng mới trong `db/schema.sql` (kiểm 36 bất biến, đạt), endpoint và sự kiện WebSocket.
- **Bảo mật và kiểm tra dữ liệu (D17)**: `docs/04-api/05-validation-security.md`, BR-SEC-07..14, 7 ràng buộc CHECK mới ở CSDL (tổng 43 kiểm tra, đạt).
- **Giáo án và AI (D18)**: màn LessonPlans, LessonPlanEditor (AI), AIExamGen, AdminAI, ParentReport; thống nhất menu giáo viên, quản trị, phụ huynh; yêu cầu LPL, AIA, FAM-05; BR-AI-01..11; ADR-16; 4 bảng mới, kiểm tra CSDL đạt.
- **Bảng giá và thanh toán QR (D19)**: màn AdminPricing, AdminBankTx, CheckoutQR, MobilePay; PAY-12..16, BR-PAY-16..23, ADR-17; bảng `bank_accounts`, `bank_transactions` (phân vùng), kỳ giá không chồng và chỉ thêm, nội dung chuyển khoản có ràng buộc mẫu; kiểm tra CSDL đạt.
- **Giai đoạn 5, Phát triển, M0 Nền móng** (2026-12-11, D20): monorepo pnpm (`apps/web`, `apps/api`, `apps/worker`, `packages/shared`), TypeScript strict, ESLint + Prettier, test (Jest cho API, Vitest cho phần còn lại; 13 test đạt), bộ chạy migration (`db/migrate.mjs`, mốc gốc `schema.sql`, chạy lại không lặp), `db:test` chạy bất biến (đạt), Docker Compose một lệnh, CI GitHub Actions (lint, format, kiểu, test, build, audit, CSDL). API: `/v1/health` (DB, Redis), `/v1/health/live`, guard mặc định từ chối, helmet, CORS theo danh sách, log JSON có request id và che token. Web: trang chủ theo màn Main (thước pH tương tác, giao diện điện thoại có menu), khu khóa học và đề thi hiện trạng thái rỗng thay vì dữ liệu giả, các mục chưa làm hiện trang "Đang xây dựng", robots và sitemap, header bảo mật, chuỗi giao diện Việt - Anh. Next.js 15.5.29 (bản vá), không còn lỗ hổng mức cao.
- Repo đã lên GitHub: `Namcn111999/neon-platform`, nhánh `main`.

## M0 còn thiếu
- Chưa build thử image Docker (môi trường làm việc không có Docker daemon); chạy `docker compose up --build` trên máy có Docker để xác nhận.
- Triển khai lên môi trường thử (cần chốt C1 và C27).
- Sentry/OpenTelemetry (chờ C19), CSP có nonce (làm cùng M1), kiểm phụ thuộc giữa module bằng dependency-cruiser (khi có module nghiệp vụ đầu tiên ở M1).

## Đang chờ
- Chốt C23, C24 (đơn vị trung gian nhận tiền, thời hạn đơn và hoàn tiền thừa).
- Chốt C20 đến C22 (nhà cung cấp AI và ngân sách, AI cho học sinh, người duyệt giáo án).
- Chốt C15 đến C18 (công thức điểm thách đấu, nhà cung cấp video, giá buổi 1-1, ghi hình và tuổi).
- Chủ dự án duyệt phân tích và kiến trúc (xem các mục "Chờ chốt" trong `DECISIONS.md`, nhất là C1 đến C4, C9).
- Chốt C25, C26 trước khi viết module nghiệp vụ đầu tiên (M1).

## Bước tiếp theo
1. Chủ dự án chạy thử `docker compose up --build`, xem trang chủ, duyệt M0.
2. Chốt C25 (lớp truy vấn), C26 (thư viện kiểm tra đầu vào), C27 (nơi đặt môi trường thử).
3. **M1 Định danh**: đăng ký, đăng nhập, vai trò, phiên, liên kết phụ huynh, kiểm quyền theo `03-roles-permissions.md`; song song đăng ký merchant cổng thanh toán và tên miền.

## Rủi ro đang mở
- Phạm vi lớn: giữ phát hành theo R1 đến R4.
- Thủ tục merchant cổng thanh toán và tư vấn pháp lý có thể là đường găng.
- Nội dung thật (video, tài liệu, câu hỏi, bản quyền đề) là đường găng của ra mắt.
