# 03. Lộ trình triển khai

Không gán ngày cụ thể vì phụ thuộc quy mô đội. Mỗi cột mốc có **tiêu chí hoàn thành** để biết khi nào xong.

## Quy trình cho từng giai đoạn
Phân tích → Thiết kế → Phát triển → Kiểm thử → Phát hành → Đo và học. Mỗi giai đoạn có đầu ra trong repo và cần **chủ dự án duyệt** trước khi sang giai đoạn kế.

| Giai đoạn quy trình | Đầu ra | Trạng thái |
|---|---|---|
| 1. Phân tích | `docs/01-analysis/*` | **Xong bản nháp, chờ duyệt** |
| 2. Thiết kế kiến trúc và dữ liệu | `docs/02-architecture/*` | **Xong bản nháp, chờ duyệt** |
| 3. Thiết kế giao diện (UX/UI) | Luồng người dùng, wireframe, hệ thống thiết kế, prototype | Chưa bắt đầu |
| 4. Thiết kế API và schema chi tiết | OpenAPI, DDL, ma trận quyền dạng mã | Chưa bắt đầu |
| 5. Phát triển theo cột mốc | Mã nguồn, test, CI | **R1 (M0 đến M4) bản chạy được, còn thiếu cổng thanh toán, video thật, thư viện** (2026-12-11) |
| 6. Kiểm thử tải, bảo mật | Báo cáo load test, kết quả rà soát bảo mật | Chưa bắt đầu |
| 7. Phát hành, vận hành | Runbook, giám sát, sao lưu đã thử khôi phục | Chưa bắt đầu |

## Cột mốc phát triển
| Mốc | Nội dung | Tiêu chí hoàn thành |
|---|---|---|
| M0 Nền móng | Monorepo, CI/CD, Docker Compose, khung NestJS/Next.js, lint/test, migration, log và theo dõi lỗi | Một lệnh chạy cả hệ thống cục bộ; CI xanh; triển khai được lên môi trường thử |
| M1 Định danh | Đăng ký/đăng nhập, vai trò, phiên, liên kết phụ huynh, kiểm quyền | Test quyền đạt ma trận `03-roles-permissions.md`; kiểm thử bảo mật xác thực |
| M2 Danh mục và nội dung | Phân loại, khóa, phiên bản, quản trị nội dung, trang công khai SEO | Trang khóa có SSR/ISR, JSON-LD, sitemap; Lighthouse/CWV đạt |
| M3 Thương mại | Sản phẩm, giỏ, đơn, 3 cổng thanh toán, webhook idempotent, mã giảm giá, hoàn tiền, entitlement, đối soát | Toàn bộ BR-PAY có test; chạy thử sandbox từng cổng; kịch bản webhook trùng/mất/muộn đều đúng |
| M4 Học tập | Video bảo vệ, tiến độ, tài liệu, giới hạn thiết bị | **Phát hành R1**: bán và học được khóa đầu tiên |
| M5 Ngân hàng câu hỏi | Loại câu hỏi, công thức mhchem, bộ chấm điền số/công thức/phương trình, nhập hàng loạt, **tách đề từ tệp (bộ tách, hàng chờ xem lại)** | Bộ test chấm điểm phủ các trường hợp biên; kiểm duyệt bản quyền |
| M6 Đề thi | Dựng đề, làm bài có giờ, tự lưu, chấm, kết quả, phúc khảo, kho đề HSG/ôn thi | **Phát hành R2**; load test nộp bài đồng thời đạt NFR |
| M7 Cộng đồng | Hỏi đáp, kiểm duyệt, thông báo, bảng điều khiển phụ huynh | **Phát hành R3** |
| M8 Nâng cao | Học thích ứng, ôn tập giãn cách, chứng nhận, công cụ Hóa, chia sẻ doanh thu | **Phát hành R4** |

## Phụ thuộc đáng chú ý
- M3 cần tài khoản merchant của VNPay, MoMo, PayOS: **thủ tục đăng ký mất thời gian và có điều kiện pháp nhân**, nên bắt đầu sớm song song với M0.
- M4 cần tài khoản dịch vụ video và kho tệp.
- M5 cần xác nhận nguồn và bản quyền câu hỏi/đề trước khi nhập kho.
- Tư vấn pháp lý (dữ liệu trẻ em, lưu trữ trong nước, hóa đơn) cần xong **trước M1 và M3**.
- Nội dung thật (video, tài liệu, câu hỏi) là đường găng của việc ra mắt, không phải mã nguồn: lên kế hoạch sản xuất nội dung từ sớm.

## Rủi ro chính
| Rủi ro | Tác động | Giảm thiểu |
|---|---|---|
| Phạm vi quá lớn | Chậm ra mắt | Phát hành theo R1 đến R4, giữ MVP nhỏ |
| Lỗi tiền hoặc điểm | Mất niềm tin, thiệt hại tài chính | BR có test, idempotent, đối soát, nhật ký |
| Tải đột biến mùa thi | Sập đúng lúc quan trọng | Load test, hàng chờ, cache, nộp bài tự động bằng worker |
| Rò rỉ nội dung trả phí | Mất doanh thu | URL ký, giới hạn thiết bị, watermark (R4) |
| Dữ liệu trẻ em | Rủi ro pháp lý | Tối thiểu hóa, đồng ý phụ huynh, tư vấn pháp lý |
| Bản quyền đề, tài liệu | Rủi ro pháp lý | Trường nguồn/giấy phép, duyệt trước khi công khai |
| Phụ thuộc nhà cung cấp (video, cổng thanh toán) | Khó đổi | Lớp trừu tượng, dữ liệu gốc lưu riêng |
| Thiếu người vận hành | Sự cố kéo dài | Giám sát, runbook, dịch vụ quản lý cho phần quan trọng |
