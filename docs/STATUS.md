# Trạng thái dự án

Cập nhật lần cuối: 2026-12-11 (tối)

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
- **Giai đoạn 5, R1 (M1 đến M4) bản chạy được** (2026-12-11, D21, D22): Kysely + Zod; migration `0001_r1_support.sql`; 60 test đạt (27 nghiệp vụ thuần, 26 tích hợp API trên PostgreSQL và Redis thật, có mã BR); kiểm thử đầu-cuối bằng trình duyệt đi hết luồng đăng ký → xác nhận email → mua bằng QR → tiền về → học, và luồng soạn → duyệt → đặt giá → mở bán.
  - **M1 Định danh**: đăng ký email + mật khẩu (argon2id), xác nhận email, quên/đặt lại mật khẩu (token một lần, có hạn), đăng nhập có giới hạn tần suất, phiên bằng cookie HttpOnly, token làm mới xoay vòng và phát hiện dùng lại (thu hồi cả chuỗi), CSRF double-submit, hồ sơ, đổi mật khẩu, danh sách thiết bị và thu hồi, liên kết phụ huynh bằng mã và ghi đồng ý (ACC-06, ACC-07), RBAC + kiểm quan hệ, trả 404 khi không có quyền, quản trị người dùng và vai trò (xác nhận mật khẩu, audit).
  - **M2 Danh mục**: cây chương trình (THCS/THPT/Ôn thi, lớp 8 đến 12, chuyên đề, dạng thi), khóa có phiên bản (sửa ở bản nháp, xuất bản tạo phiên bản cố định, lesson_key giữ tiến độ qua phiên bản), giáo viên soạn và gửi duyệt (kiểm đủ điều kiện), biên tập xuất bản/trả lại/gỡ (không tự duyệt khóa của mình), trang công khai SSR có canonical, Open Graph, JSON-LD Course + BreadcrumbList, sitemap tự cập nhật, tìm kiếm không dấu (PostgreSQL `unaccent`).
  - **M3 Thương mại**: sản phẩm theo khóa, kỳ giá chỉ thêm (đổi trên 30% cần mật khẩu), tài khoản nhận tiền (đổi cần mật khẩu), mã giảm giá (giữ lượt, trả lượt khi hết hạn), đặt hàng có Idempotency-Key, mua cho con đã liên kết, nội dung chuyển khoản và mã VietQR sinh ở máy chủ (khớp từng ký tự với chuỗi mẫu NAPAS), trang QR có đồng hồ và tự cập nhật, webhook SePay (HMAC hoặc API key, chống xử lý trùng), khớp tự động thiếu/thừa/muộn/không khớp, khớp tay có lý do (không tự khớp đơn của mình), cấp quyền trong cùng giao dịch với outbox, đơn tự hết hạn, hoàn tiền thủ công có mã tham chiếu (thu hồi quyền khi hoàn toàn phần), báo cáo doanh thu 30 ngày, cấp quyền tay có lý do, nhật ký thao tác.
  - **M4 Học tập**: khóa của tôi, mục lục có khóa bài, trang học có video (URL ký có hạn, gắn người xem), tiếp tục từ vị trí cũ, tiến độ theo đoạn xem thật (tua không tính, xong khi đạt 90%), giới hạn 2 thiết bị xem cùng lúc (dừng thiết bị cũ nhất), bài đọc Markdown an toàn, đánh dấu xong bài đọc, xem thử miễn phí cho khách.
  - **Worker**: outbox gửi email (SMTP khi có, chưa có thì ghi log), cảnh báo tài chính thành thông báo trong ứng dụng, tự hết hạn đơn mỗi phút, tạo phân vùng và dọn khóa idempotency.
  - **Triển khai**: `deploy/` (Compose bản máy chủ, Caddy HTTPS, tài khoản CSDL `neon_app` chỉ đọc/ghi dữ liệu, file biến môi trường mẫu), hướng dẫn `docs/05-deploy.md`, xóa dữ liệu mẫu bằng `db/purge-demo.sql`.
  - **Dữ liệu mẫu** (chỉ môi trường thử, `is_demo = true`): 6 tài khoản `*@neon.test`, 2 khóa ghi rõ "khóa mẫu" với bài đọc nội dung chuẩn và 4 video ghi chữ "VIDEO MẪU", tài khoản nhận tiền mẫu `000000000000`, mã `NEONTHU10`.

## R1 còn thiếu (chưa làm)
- **Cổng VNPay, MoMo, PayOS** (PAY-03, R1 cần ít nhất 2 cổng): chờ tài khoản merchant (C6). Hiện chỉ có chuyển khoản QR (D19).
- **Dịch vụ video thật** (LRN-01 HLS, LRN-07 phụ đề, chất lượng; tải video lên): chờ C7. Hiện có nhà cung cấp `demo` phát MP4.
- **Thư viện tài liệu** (DOC-01..07, LRN-04 xem PDF, ADM-08): cần kho tệp S3 và quét virus; chưa làm. Bài đọc hiện là văn bản Markdown.
- **2FA cho nhân sự** (BR-SEC-09): chưa làm; bắt buộc trước khi chạy thật với nhiều người quản trị.
- Đăng nhập Google (ACC-02, mức S), combo/gói/thuê bao (CAT-08), nhiều giáo viên một khóa trên giao diện (CAT-07), Meilisearch (SRC, đang dùng PostgreSQL), lọc theo lớp/chuyên đề trên giao diện (API đã hỗ trợ), xuất CSV doanh thu, đối soát tự động với báo cáo cổng (PAY-06), xuất và xóa dữ liệu cá nhân (ACC-10).
- Kỹ thuật: CSP có nonce (hiện `unsafe-inline` cho script), dependency-cruiser kiểm ranh giới module, Sentry/OpenTelemetry (C19), đo Core Web Vitals (SEO-04), load test.
- Chưa build thử image Docker (môi trường làm việc không có Docker daemon); `docker compose config` hợp lệ cho cả hai file.

## Đang chờ
- Chốt C23, C24 (đơn vị trung gian nhận tiền: đã có sẵn bộ chuyển đổi SePay; thời hạn đơn và hoàn tiền thừa).
- Chốt C6, C7 để làm phần cổng thanh toán và video còn thiếu của R1.
- Chốt C20 đến C22 (nhà cung cấp AI và ngân sách, AI cho học sinh, người duyệt giáo án).
- Chốt C15 đến C18 (công thức điểm thách đấu, nhà cung cấp video 1-1, giá buổi 1-1, ghi hình và tuổi).
- Chủ dự án duyệt phân tích và kiến trúc (C1 đến C4, C9) và chọn nơi đặt môi trường thử (C27).

## Bước tiếp theo
1. Chủ dự án dựng môi trường thử theo `docs/05-deploy.md`, đi thử các luồng bằng tài khoản mẫu, duyệt R1 bản chạy được.
2. Chốt C6, C7, C23 rồi làm: cổng thanh toán, dịch vụ video, thư viện tài liệu, 2FA nhân sự.
3. Trước khi chạy thật: xóa dữ liệu mẫu, bật sao lưu và thử khôi phục, tư vấn pháp lý (C9), nhập nội dung thật.

## Rủi ro đang mở
- Phạm vi lớn: giữ phát hành theo R1 đến R4.
- Thủ tục merchant cổng thanh toán và tư vấn pháp lý có thể là đường găng.
- Nội dung thật (video, tài liệu, câu hỏi, bản quyền đề) là đường găng của ra mắt.
