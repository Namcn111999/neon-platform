# Quyết định dự án

## Đã chốt
| # | Quyết định | Nguồn / ngày |
|---|---|---|
| D1 | Sản phẩm: nền tảng học Hóa học chuyên biệt (bán khóa, học video, tài liệu, đề thi HSG/ôn thi, hỏi đáp thảo luận, thanh toán) | Chủ dự án, 2026-12-10 |
| D2 | Vai trò: học sinh, phụ huynh, giáo viên, trợ giảng/điều hành, biên tập, kế toán, quản trị (có thể mở rộng) | Chủ dự án, 2026-12-10 |
| D3 | Backend: **Next.js (web) + NestJS (API/worker)**, TypeScript | Chủ dự án chọn, 2026-12-10 |
| D4 | Thanh toán: **VNPay, MoMo, PayOS/VietQR** qua lớp trừu tượng chung | Chủ dự án chọn, 2026-12-10 |
| D5 | Video: **dịch vụ video chuyên dụng** (Bunny Stream hoặc Cloudflare Stream) | Chủ dự án chọn, 2026-12-10 |
| D6 | Hạ tầng: chủ dự án cần lời khuyên; đề xuất lộ trình 3 giai đoạn ở `01-architecture.md` mục 12 | Chờ xác nhận (xem C1) |
| D7 | Kiến trúc: modular monolith, PostgreSQL, Redis, Meilisearch, outbox, entitlement tách khỏi đơn hàng (ADR-01 đến ADR-11) | Đề xuất, chờ duyệt |
| D8 | Quy trình: phân tích → thiết kế → phát triển, mỗi giai đoạn chủ dự án duyệt | Chủ dự án, 2026-12-10 |
| D9 | Phát hành theo R1 đến R4 (xem `01-vision-scope.md` mục 4) | Đề xuất, chờ duyệt |
| D10 | **Tên thương hiệu: Neon** (khí hiếm số 10, "phát sáng"); khẩu hiệu đề xuất "Học Hóa, sáng từng bài" | Chủ dự án duyệt, 2026-12-10 |
| D11 | Logo: chữ "neon" nét tròn, chữ o là nguyên tử có electron vàng; biểu tượng ứng dụng chữ n + chấm vàng; phong cách mềm (Nunito + Be Vietnam Pro, bo tròn lớn) | Chủ dự án duyệt, 2026-12-10 |
| D12 | Tính năng **tự tạo đề thi từ tệp** Word/PDF; đề luôn là nháp, người dùng xem lại và chốt (BR-EXM-17..20, ADR-12) | Chủ dự án yêu cầu, 2026-12-10 |
| D13 | Lược đồ CSDL: `db/schema.sql` (đã chạy thử trên PostgreSQL 16, có test bất biến); `attempt_answers` phân vùng băm theo `attempt_id` | Đề xuất, chờ duyệt cùng giai đoạn 4 |
| D14 | Kiểm soát tăng trưởng dữ liệu: mọi danh sách phân trang có trần, khoảng thời gian bắt buộc, truy vấn có thời gian chờ, bảng lớn có phân vùng và vòng đời dọn dữ liệu (`docs/04-api/04-data-growth.md`); load test trên dữ liệu đúng quy mô là cổng phát hành | Chủ dự án yêu cầu, 2026-12-10 |
| D15 | Thêm hai nhóm tính năng thời gian thực: **thách đấu** học sinh với học sinh và **thi 1-1** giáo viên với học sinh; thêm khu **ôn thi vào lớp 10 chuyên** | Chủ dự án yêu cầu; xem BR-RTM, ADR-14/15, bảng `duels*`, `live_*`, `study_*` |
| D16 | Thiết kế đầy đủ điện thoại (<600), máy tính bảng (600 đến 1024) và máy tính (>=1025) cho học sinh, phụ huynh, giáo viên; có bộ thành phần nền `Base` | Chủ dự án chọn phạm vi này |
| D17 | Chuẩn kiểm tra đầu vào và bảo mật bắt buộc cho mọi module: `docs/04-api/05-validation-security.md` (lược đồ chặt, CSP, 2FA nhân sự, giới hạn tần suất, webhook idempotent, quét CI); thêm BR-SEC-07..14 và ràng buộc CHECK ở CSDL | Chủ dự án yêu cầu validate và tăng bảo mật |
| D18 | Thêm **giáo án** theo lớp và chuyên đề, **AI hỗ trợ soạn giáo án và tạo đề nháp**; AI chỉ tạo bản nháp, giáo viên duyệt (BR-AI-01..11, ADR-16, bảng `lesson_plans*`, `ai_jobs`, `ai_daily_usage`) | Chủ dự án yêu cầu |
| D20 | **Bắt đầu Giai đoạn 5, Phát triển, từ M0**; repo GitHub `Namcn111999/neon-platform`. Công cụ M0: pnpm workspace, Jest (API NestJS) và Vitest (còn lại), bộ chạy migration SQL tối giản lấy `db/schema.sql` làm mốc gốc `0000_baseline` | Chủ dự án yêu cầu xây dựng website, 2026-12-11 |
| D21 | **Làm hết R1** (M1 đến M4) trước, theo thứ tự định danh → danh mục → thương mại QR → học tập; dùng **dữ liệu mẫu** ở môi trường thử (đánh dấu `is_demo`, xóa bằng `db/purge-demo.sql`), không đưa dữ liệu mẫu lên bản chính thức; Claude viết sẵn bộ triển khai, **chủ dự án tự chạy trên VPS** (`docs/05-deploy.md`) | Chủ dự án chọn, 2026-12-11 |
| D22 | Chốt C25, C26: **Kysely** (SQL có kiểu, sinh kiểu từ CSDL bằng `pnpm db:codegen`) và **Zod** (lược đồ chặt, từ chối trường lạ) | Chủ dự án chọn, 2026-12-11 |
| D23 | Webhook ngân hàng: viết sẵn bộ chuyển đổi **SePay** (HMAC `X-SePay-Signature` hoặc `Authorization: Apikey`, đối chiếu tài liệu chính thức 2026-12-11); C23 vẫn để chủ dự án chốt. Môi trường thử có **giả lập tiền về** cho kế toán, hệ thống từ chối bật ở production | Đề xuất khi làm M3, 2026-12-11 |
| D24 | Video môi trường thử dùng nhà cung cấp `demo` (MP4 qua URL ký có hạn gắn người xem, cùng cơ chế giới hạn thiết bị); Bunny/Cloudflare làm khi chốt C7 | Đề xuất khi làm M4, 2026-12-11 |
| D25 | Phân quyền CSDL ở máy chủ: ứng dụng dùng `neon_app` (chỉ DML), migration và tạo phân vùng dùng tài khoản chủ | Theo `05-validation-security.md`, 2026-12-11 |
| D19 | Mọi thứ thu tiền (khóa, tài liệu, gói đề, buổi thi 1-1) do **admin hoặc tài chính đặt giá**; thanh toán chuyển khoản sinh **QR VietQR với nội dung tự sinh theo đơn** (`NEON DH1042 KHOA HOA 9 NANG CAO`) và tự khớp tiền về (BR-PAY-16..23, ADR-17) | Chủ dự án yêu cầu |
| D26 | **2FA bắt buộc cho nhân sự** (BR-SEC-09): TOTP chuẩn RFC 6238 (ứng dụng Google Authenticator, Microsoft Authenticator...), 10 mã khôi phục dùng một lần, khóa bí mật mã hóa AES-256-GCM, chống dùng lại mã trong cùng 30 giây. Quản trị, tài chính, điều hành, biên tập bị chặn API nhân sự đến khi bật 2FA (mặc định bật ở production, tắt được bằng `REQUIRE_STAFF_MFA`); giáo viên, học sinh, phụ huynh không bắt buộc | Làm khi hoàn tất R1, 2026-12-12. Lý do: `05-validation-security.md` yêu cầu trước khi giao quyền tiền và nội dung cho nhiều người |
| D27 | **Bộ chuyển đổi cổng VNPay 2.1.0, MoMo v3 (captureWallet), payOS** viết sẵn sau lớp trừu tượng chung (D4), đối chiếu tài liệu chính thức và SDK `@payos/node` ngày 2026-12-12. Cổng chỉ hiện khi đủ khóa trong biến môi trường. IPN/webhook kiểm chữ ký và số tiền, xử lý trùng an toàn; tiền về đơn đã trả bị đánh dấu cần hoàn và báo kế toán; đối soát tự động mỗi 10 phút bằng API tra cứu (PAY-06). **C6 vẫn để chủ dự án chốt** | Làm khi hoàn tất R1, 2026-12-12 |
| D28 | **Bộ chuyển đổi Bunny Stream** viết sẵn: giáo viên tải video thẳng lên Bunny bằng TUS (chữ ký theo từng video, hết hạn sau 6 giờ), webhook có chữ ký cập nhật trạng thái mã hóa, phát HLS qua URL ký có hạn của CDN (token xác thực nâng cao, khóa theo thư mục video). Định dạng token cần **thử lại với tài khoản thật**. Nhà cung cấp `demo` giữ cho môi trường thử. **C7 vẫn để chủ dự án chốt** (Cloudflare Stream có thể thêm sau cùng giao diện) | Làm khi hoàn tất R1, 2026-12-12 |
| D29 | **Kho tài liệu**: hai trình điều khiển, S3 tương thích (AWS, Cloudflare R2, MinIO; tải lên và xem bằng URL ký sẵn có hạn) hoặc ổ đĩa cục bộ (volume Docker, URL ký HMAC). Chỉ nhận PDF, kiểm loại thật bằng chữ ký tệp, giới hạn dung lượng (`doc_max_file_mb`), tệp chưa quét sạch không bao giờ được phát | Làm khi hoàn tất R1, 2026-12-12. Lý do: chạy được ngay trên một VPS, chuyển sang S3 chỉ cần đổi biến môi trường |
| D30 | **Quét virus bằng ClamAV** (clamd INSTREAM) ở worker; **thất bại thì đóng**: ngoài môi trường dev, không có máy quét thì tệp ở trạng thái lỗi và không gửi duyệt được. Tệp nhiễm hoặc sai loại bị xóa khỏi kho. Lưu SHA-256 để biên tập viên thấy tệp trùng | Làm khi hoàn tất R1, 2026-12-12 (BR-SEC-04) |
| D31 | **Đăng nhập Google** (ACC-02): OAuth 2.0 + PKCE, kiểm `iss`, `aud`, hạn và `email_verified`. Liên kết theo mã Google trước, sau đó theo **email đã xác minh** (Google đã xác minh email); chưa có thì tạo tài khoản học sinh. Tài khoản nhân sự có 2FA vẫn phải nhập mã sau khi đăng nhập Google | Làm khi hoàn tất R1, 2026-12-12 |
| D32 | Lọc khóa học theo lớp, chuyên đề, dạng thi, khoảng giá, giáo viên (SRC-02) bằng PostgreSQL; xuất CSV đơn hàng 30/90/365 ngày cho tài chính (ADM-03), UTF-8 có BOM để mở bằng Excel, chống chèn công thức | Làm khi hoàn tất R1, 2026-12-12 |

## Chờ chốt
| # | Câu hỏi | Gợi ý |
|---|---|---|
| C1 | Hạ tầng cụ thể: nhà cung cấp, vùng đặt máy chủ, dùng DB quản lý hay tự vận hành | Giai đoạn A trong `01-architecture.md` mục 12; cần tư vấn pháp lý về lưu trữ dữ liệu trong nước |
| C2 | Duyệt phạm vi và phân kỳ R1 đến R4, đặc biệt thứ tự R2 (đề thi) trước R3 (cộng đồng) | Xem `01-vision-scope.md` |
| C3 | Quy mô kỳ vọng (người dùng, đồng thời, thi chung) để chốt cỡ hạ tầng | Đang giả định ở `05-nfr.md` mục 1 |
| C4 | Giáo viên: nhân viên của trung tâm hay cộng tác viên có chia sẻ doanh thu (đưa vào R1 hay để R4) | Hiện giả định R4 |
| C5 | Tên miền: đề xuất `hocneon.vn` (rồi `neonhoa.vn`); chủ dự án tự kiểm tra và đăng ký; tra cứu nhãn hiệu "Neon" | Tên và logo đã chốt (D10, D11) |
| C6 | Tài khoản merchant VNPay, MoMo, PayOS: ai đăng ký, pháp nhân nào; R1 dùng cổng nào | Cần bắt đầu sớm, mất thời gian. Cả ba bộ chuyển đổi đã viết sẵn (D27), chỉ cần điền khóa |
| C7 | Nhà cung cấp video cụ thể (Bunny hay Cloudflare Stream) | Cả hai đều phù hợp, chọn theo giá và vùng. Bộ chuyển đổi Bunny đã viết sẵn (D28) |
| C8 | Nguồn đề HSG và ôn thi: tự soạn hay có giấy phép sử dụng | Ảnh hưởng BR-EXM-16 |
| C9 | Ngưỡng tuổi và quy trình đồng ý của phụ huynh; yêu cầu lưu trữ dữ liệu trong nước; hóa đơn điện tử | Cần tư vấn pháp lý |
| C10 | Ngôn ngữ nội dung khóa học (chỉ tiếng Việt hay có bản Anh) | Giả định tiếng Việt ở R1, giao diện song ngữ |
| C11 | Chính sách hoàn tiền (cửa sổ ngày, ngưỡng đã học) | Gợi ý 7 ngày và 20% ở BR-PAY-11, chủ dự án quyết |
| C12 | Có cần ứng dụng di động riêng không, và khi nào | Hiện ngoài phạm vi, web responsive trước |
| C13 | Công nghệ tách tệp (trích .docx/.pdf, OCR tiếng Việt): thư viện nào, tự chạy hay dịch vụ ngoài; chấp nhận mức chính xác nào | Thử trên đề thật của chủ dự án ở M5/M6, tiêu chí ở `04-api/03-exam-import.md` mục 10 |
| C14 | Giáo viên mới tải tài liệu và đề có cần duyệt mọi lần hay chỉ lần đầu | Hiện giả định mọi lần (DOC-07, BR-EXM-17) |
| C15 | Công thức điểm và xếp hạng thách đấu (cơ bản, thưởng tốc độ, hệ số hạng) | Cần chốt trước khi làm DUE-02/03 |
| C16 | Nhà cung cấp video 1-1 (LiveKit, Daily, Agora), giá theo phút, vùng máy chủ gần Việt Nam | Thử nghiệm độ trễ ở M5 |
| C17 | Giá buổi 1-1 và tỉ lệ chia với giáo viên; có bán gói nhiều buổi không | Chủ dự án quyết |
| C18 | Ngưỡng tuổi cần phụ huynh đồng ý ghi hình; thời hạn lưu bản ghi (đề xuất 90 ngày) | Cần tư vấn pháp lý (Nghị định 13/2023) |
| C19 | WAF/CDN (gợi ý Cloudflare), Turnstile, kho bí mật, ngân sách kiểm thử xâm nhập, người phụ trách bảo mật | Xem mục 12 của tài liệu bảo mật |
| C20 | Nhà cung cấp mô hình AI, ngân sách tháng và hạn mức theo vai trò (đang giả định 60 lượt mỗi ngày giáo viên, 3.000.000đ mỗi tháng) | Cần chốt trước R3; chọn theo giá, chất lượng tiếng Việt và điều khoản dữ liệu
| C21 | Học sinh có dùng AI giải thích đáp án không, độ tuổi tối thiểu | Giả định tắt mặc định, phụ huynh bật (BR-AI-10); cần tư vấn pháp lý
| C22 | Ai duyệt giáo án dùng chung (tổ trưởng chuyên môn hay biên tập viên) | Giả định biên tập viên
| C23 | Đơn vị trung gian nhận biến động số dư (PayOS, SePay, Casso) và ngân hàng nhận tiền; phí và độ trễ | Cần chốt trước R1; ảnh hưởng ADR-17
| C24 | Thời hạn giữ đơn chuyển khoản (đề xuất 30 phút) và chính sách tiền về muộn, hoàn phần thừa (đề xuất hoàn trong 3 ngày làm việc) | Chủ dự án quyết cùng C11
| C27 | Nhà cung cấp VPS cho môi trường thử | Bộ triển khai VPS + Docker Compose + Caddy đã sẵn (D21); chỉ cần chọn nhà cung cấp và tên miền
| C28 | Nhà cung cấp email giao dịch (SMTP) | Hiện email chỉ ghi vào log của worker; cần trước khi mở cho người dùng thật
| C29 | Kho tệp tài liệu: dùng ổ đĩa VPS (volume, nhớ sao lưu) hay S3 tương thích (AWS, Cloudflare R2...) | Cả hai đã chạy được (D29); R2 rẻ khi nhiều lượt tải
