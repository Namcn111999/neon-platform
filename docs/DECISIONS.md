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

## Chờ chốt
| # | Câu hỏi | Gợi ý |
|---|---|---|
| C1 | Hạ tầng cụ thể: nhà cung cấp, vùng đặt máy chủ, dùng DB quản lý hay tự vận hành | Giai đoạn A trong `01-architecture.md` mục 12; cần tư vấn pháp lý về lưu trữ dữ liệu trong nước |
| C2 | Duyệt phạm vi và phân kỳ R1 đến R4, đặc biệt thứ tự R2 (đề thi) trước R3 (cộng đồng) | Xem `01-vision-scope.md` |
| C3 | Quy mô kỳ vọng (người dùng, đồng thời, thi chung) để chốt cỡ hạ tầng | Đang giả định ở `05-nfr.md` mục 1 |
| C4 | Giáo viên: nhân viên của trung tâm hay cộng tác viên có chia sẻ doanh thu (đưa vào R1 hay để R4) | Hiện giả định R4 |
| C5 | Tên thương hiệu, tên miền, logo, bộ nhận diện | Chưa có |
| C6 | Tài khoản merchant VNPay, MoMo, PayOS: ai đăng ký, pháp nhân nào | Cần bắt đầu sớm, mất thời gian |
| C7 | Nhà cung cấp video cụ thể (Bunny hay Cloudflare Stream) | Cả hai đều phù hợp, chọn theo giá và vùng |
| C8 | Nguồn đề HSG và ôn thi: tự soạn hay có giấy phép sử dụng | Ảnh hưởng BR-EXM-16 |
| C9 | Ngưỡng tuổi và quy trình đồng ý của phụ huynh; yêu cầu lưu trữ dữ liệu trong nước; hóa đơn điện tử | Cần tư vấn pháp lý |
| C10 | Ngôn ngữ nội dung khóa học (chỉ tiếng Việt hay có bản Anh) | Giả định tiếng Việt ở R1, giao diện song ngữ |
| C11 | Chính sách hoàn tiền (cửa sổ ngày, ngưỡng đã học) | Gợi ý 7 ngày và 20% ở BR-PAY-11, chủ dự án quyết |
| C12 | Có cần ứng dụng di động riêng không, và khi nào | Hiện ngoài phạm vi, web responsive trước |
