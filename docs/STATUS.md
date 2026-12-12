# Trạng thái dự án

Cập nhật lần cuối: 2026-12-12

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

- **Hoàn tất R1** (2026-12-12, D26 đến D32): migration `0002_r1_completion.sql` (kiểm bất biến đạt trên CSDL mới); 113 test đạt (thêm 23 test tích hợp mới có mã BR, test chữ ký cổng đối chiếu SDK payOS, test TOTP theo vector RFC, test quét virus với clamd giả lập trên PostgreSQL thật); kiểm thử đầu-cuối bằng trình duyệt luồng giáo viên tải PDF → quét → gửi duyệt → biên tập viên bị buộc bật 2FA → duyệt → khách thấy cần đăng nhập → học sinh xem và tải về; trình phát có chỉnh tốc độ.
  - **2FA nhân sự** (BR-SEC-09): TOTP + 10 mã khôi phục, chặn API nhân sự đến khi bật, bước nhập mã khi đăng nhập, phiên bật 2FA được nâng quyền ngay, chống dùng lại mã.
  - **Cổng VNPay, MoMo, payOS** (PAY-03, PAY-04, PAY-06): chọn cổng ở trang đơn hàng, IPN/webhook kiểm chữ ký và số tiền, tiền về đơn đã trả được đánh dấu cần hoàn, tiền về muộn chỉ nhận khi còn bán cùng giá, đối soát tự động 10 phút và trang **Thanh toán qua cổng**.
  - **Video Bunny Stream** (LRN-01, LRN-07): tải video thẳng lên Bunny (TUS, tiếp tục được), webhook trạng thái, phát HLS (hls.js) qua URL ký có hạn, chọn tốc độ, chất lượng, phụ đề.
  - **Thư viện tài liệu** (DOC-01..03, 05, 07; LRN-04; ADM-08): kho S3 hoặc ổ đĩa, chỉ PDF, quét ClamAV (thất bại thì đóng), khai bản quyền bắt buộc, biên tập viên duyệt có kết quả quét và tệp trùng, quyền xem công khai/đăng nhập/học viên khóa/bán riêng, xem PDF trong trang bằng link ký ngắn hạn, giới hạn lượt tải mỗi ngày, gắn tài liệu vào bài học, trang `/thu-vien` công khai có sitemap.
  - **Khác**: lọc khóa theo lớp, chuyên đề, dạng thi, giá, giáo viên (SRC-02); xuất CSV đơn hàng (ADM-03); đăng nhập Google (ACC-02); CSP cho Bunny, S3 và hls.js; bộ triển khai thêm ClamAV, volume tệp, toàn bộ biến môi trường mới.
  - Sửa lỗi phát hiện khi kiểm thử: làm mới phiên từ trình duyệt thiếu header CSRF nên phiên vừa bật 2FA không được nâng quyền.

## R1 còn thiếu (chưa làm)
- Chạy thử với **tài khoản thật** của cổng thanh toán, Bunny, Google (chỉ mới thử bằng chữ ký mô phỏng theo tài liệu chính thức); riêng định dạng token CDN của Bunny cần xác nhận (`05-deploy.md` mục 7).
- Combo/gói/thuê bao (CAT-08), nhiều giáo viên một khóa trên giao diện (CAT-07), Meilisearch (đang dùng PostgreSQL), xuất và xóa dữ liệu cá nhân (ACC-10), màn tải phụ đề trong Neon (hiện quản lý ở Bunny), xem trước tài liệu cho khách (DOC-04).
- Kỹ thuật: CSP có nonce (hiện `unsafe-inline` cho script), dependency-cruiser kiểm ranh giới module, Sentry/OpenTelemetry (C19), đo Core Web Vitals (SEO-04), load test.
- Chưa build thử image Docker trên máy có Docker daemon; `docker compose config` hợp lệ.

## Đang chờ
- Chốt C23, C24 (đơn vị trung gian nhận tiền: đã có sẵn bộ chuyển đổi SePay; thời hạn đơn và hoàn tiền thừa).
- Chốt C6 (cổng nào, pháp nhân đăng ký merchant), C7 (Bunny hay Cloudflare Stream), C29 (kho tệp): mã đã sẵn, chỉ cần điền khóa.
- Chốt C20 đến C22 (nhà cung cấp AI và ngân sách, AI cho học sinh, người duyệt giáo án).
- Chốt C15 đến C18 (công thức điểm thách đấu, nhà cung cấp video 1-1, giá buổi 1-1, ghi hình và tuổi).
- Chủ dự án duyệt phân tích và kiến trúc (C1 đến C4, C9) và chọn nơi đặt môi trường thử (C27).

## Bước tiếp theo
1. Chủ dự án dựng môi trường thử theo `docs/05-deploy.md`, đi thử các luồng bằng tài khoản mẫu, duyệt R1.
2. Đăng ký sandbox VNPay/MoMo/payOS, thư viện Bunny, OAuth Google; điền khóa vào `deploy/.env` và chạy thử với tài khoản thật (mục 6, 7, 9 của hướng dẫn).
3. Trước khi chạy thật: chốt C6, C7, C23, C28, C29; xóa dữ liệu mẫu; nhân sự bật 2FA; bật sao lưu và thử khôi phục; tư vấn pháp lý (C9); nhập nội dung thật.
4. Sau khi R1 được duyệt: bắt đầu R2 (ngân hàng câu hỏi, đề thi).

## Rủi ro đang mở
- Phạm vi lớn: giữ phát hành theo R1 đến R4.
- Thủ tục merchant cổng thanh toán và tư vấn pháp lý có thể là đường găng.
- Nội dung thật (video, tài liệu, câu hỏi, bản quyền đề) là đường găng của ra mắt.
