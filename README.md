# Neon: nền tảng học Hóa học trực tuyến

Nền tảng chuyên biệt về Hóa học: bán và học khóa video, thư viện tài liệu, ngân hàng câu hỏi và đề thi (HSG, ôn thi), cộng đồng hỏi đáp, thanh toán (VNPay, MoMo, PayOS/VietQR). Vai trò: học sinh, phụ huynh, giáo viên, trợ giảng/điều hành, biên tập, kế toán, quản trị.

> Thương hiệu: **Neon** (đã duyệt). Giai đoạn hiện tại: **thiết kế giao diện, API và dữ liệu (bản nháp chờ duyệt)**. Chưa có mã ứng dụng.

## Công nghệ đã chốt
Next.js (web, SEO) + NestJS (API, worker) + PostgreSQL + Redis + Meilisearch, video qua Bunny Stream hoặc Cloudflare Stream, kho tệp S3 tương thích, Cloudflare phía trước, đóng gói Docker.

## Đọc theo thứ tự
1. `docs/DECISIONS.md`: đã chốt và chờ chốt
2. `docs/STATUS.md`: tiến độ, bước tiếp theo
3. `docs/01-analysis/`: tầm nhìn và phạm vi, yêu cầu (mã FR), vai trò và quyền, quy tắc nghiệp vụ (mã BR), phi chức năng
4. `docs/02-architecture/`: kiến trúc (kèm tư vấn hạ tầng, ADR), mô hình miền và dữ liệu
5. `docs/03-roadmap.md`: quy trình, cột mốc, rủi ro
6. `CLAUDE.md`: hướng dẫn cho Claude khi làm việc trên repo

## Làm việc nhiều nơi / nhiều tài khoản Claude
Nguồn sự thật là repo này, không phải lịch sử chat. Đầu phiên bảo Claude: "Đọc README, CLAUDE.md và docs/, làm tiếp từ STATUS.md". Cuối phiên cập nhật `docs/STATUS.md` và `docs/DECISIONS.md`, rồi commit và push.
3. `design/README.md`: giao diện, nhận diện, danh sách màn hình
4. `docs/04-api/`: quy ước API, danh sách endpoint, thiết kế tự tạo đề từ tệp
5. `db/schema.sql` và `db/tests/invariants.sql`: lược đồ dữ liệu và test bất biến
