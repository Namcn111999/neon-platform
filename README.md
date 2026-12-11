# Neon: nền tảng học Hóa học trực tuyến

Nền tảng chuyên biệt về Hóa học: bán và học khóa video, thư viện tài liệu, ngân hàng câu hỏi và đề thi (HSG, ôn thi), cộng đồng hỏi đáp, thanh toán (VNPay, MoMo, PayOS/VietQR). Vai trò: học sinh, phụ huynh, giáo viên, trợ giảng/điều hành, biên tập, kế toán, quản trị.

> Thương hiệu: **Neon** (đã duyệt). Giai đoạn hiện tại: **Phát triển, cột mốc M0 (nền móng)**. Thiết kế giao diện, API và dữ liệu vẫn là bản nháp chờ duyệt chính thức.

## Công nghệ đã chốt
Next.js (web, SEO) + NestJS (API, worker) + PostgreSQL + Redis + Meilisearch, video qua Bunny Stream hoặc Cloudflare Stream, kho tệp S3 tương thích, Cloudflare phía trước, đóng gói Docker.

## Cấu trúc mã
```
apps/web      Next.js 15 (App Router): trang công khai, dùng design/ds.css làm token
apps/api      NestJS 11: REST /v1, mặc định từ chối mọi route chưa đánh dấu @Public()
apps/worker   BullMQ: hàng đợi critical và default, thử lại có backoff, giữ job lỗi 14 ngày
packages/shared  Kiểu và tiện ích dùng chung (tiền VND dạng bigint)
db/           schema.sql (mốc gốc), migrations/, migrate.mjs, tests/invariants.sql
```

## Chạy cục bộ
Cần Node 22 và pnpm 10 (`corepack enable`).

**Cả hệ thống bằng Docker** (Postgres, Redis, Meilisearch, migrate, api, worker, web):
```bash
docker compose up --build
# web: http://localhost:3000   api: http://localhost:4000/v1/health
```

**Chạy từng phần khi phát triển** (Postgres và Redis lấy từ compose):
```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
pnpm db:migrate && pnpm db:test     # nạp lược đồ, chạy kiểm tra bất biến
pnpm dev                            # web :3000, api :4000, worker
```

**Kiểm tra trước khi push** (CI chạy y hệt): `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm build`.

## Đọc theo thứ tự
1. `docs/DECISIONS.md`: đã chốt và chờ chốt
2. `docs/STATUS.md`: tiến độ, bước tiếp theo
3. `docs/01-analysis/`: tầm nhìn và phạm vi, yêu cầu (mã FR), vai trò và quyền, quy tắc nghiệp vụ (mã BR), phi chức năng
4. `docs/02-architecture/`: kiến trúc (kèm tư vấn hạ tầng, ADR), mô hình miền và dữ liệu
5. `docs/03-roadmap.md`: quy trình, cột mốc, rủi ro
6. `design/README.md`: giao diện, nhận diện, danh sách màn hình
7. `docs/04-api/`: quy ước API, danh sách endpoint, thiết kế tự tạo đề từ tệp
8. `db/schema.sql` và `db/tests/invariants.sql`: lược đồ dữ liệu và test bất biến
9. `CLAUDE.md`: hướng dẫn cho Claude khi làm việc trên repo

## Làm việc nhiều nơi / nhiều tài khoản Claude
Nguồn sự thật là repo này, không phải lịch sử chat. Đầu phiên bảo Claude: "Đọc README, CLAUDE.md và docs/, làm tiếp từ STATUS.md". Cuối phiên cập nhật `docs/STATUS.md` và `docs/DECISIONS.md`, rồi commit và push.
