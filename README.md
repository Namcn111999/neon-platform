# Neon: nền tảng học Hóa học trực tuyến

Nền tảng chuyên biệt về Hóa học: bán và học khóa video, thư viện tài liệu, ngân hàng câu hỏi và đề thi (HSG, ôn thi), cộng đồng hỏi đáp, thanh toán (VNPay, MoMo, PayOS/VietQR). Vai trò: học sinh, phụ huynh, giáo viên, trợ giảng/điều hành, biên tập, kế toán, quản trị.

> Thương hiệu: **Neon** (đã duyệt). Giai đoạn hiện tại: **Phát triển, R1 đủ chức năng** (định danh có 2FA nhân sự và đăng nhập Google, khóa học có bộ lọc, mua bằng QR chuyển khoản hoặc VNPay/MoMo/payOS, học video HLS qua Bunny Stream, thư viện tài liệu PDF có quét virus và duyệt). Các dịch vụ ngoài chỉ chạy khi chủ dự án điền khóa (C6, C7, C23, C29; xem `docs/STATUS.md`, `docs/05-deploy.md`).

## Công nghệ đã chốt
Next.js (web, SEO) + NestJS (API, worker) + PostgreSQL + Redis + Meilisearch, video qua Bunny Stream hoặc Cloudflare Stream, kho tệp S3 tương thích, Cloudflare phía trước, đóng gói Docker.

## Cấu trúc mã
```
apps/web         Next.js 15: trang công khai (SSR, SEO), khu học, soạn khóa, quản trị; /v1 chuyển sang API
apps/api         NestJS 11 + Kysely + Zod: identity, catalog, commerce, learning, admin; mặc định từ chối
apps/worker      Outbox (email, cảnh báo tài chính), hết hạn đơn, tạo phân vùng; BullMQ cho việc nặng
packages/shared  Nghiệp vụ thuần có test: nội dung chuyển khoản, VietQR, khớp giao dịch, tiến độ, tiền VND
packages/db      Kết nối Kysely, kiểu sinh từ CSDL, outbox, audit
db/              schema.sql (mốc gốc), migrations/, tests/invariants.sql, purge-demo.sql
deploy/          Compose bản máy chủ, Caddy (HTTPS), biến môi trường mẫu; xem docs/05-deploy.md
media/demo/      4 video mẫu cho môi trường thử
```

## Chạy cục bộ
Cần Node 22 và pnpm 10 (`corepack enable`).

**Cả hệ thống bằng Docker** (Postgres, Redis, migrate + dữ liệu mẫu, api, worker, web):
```bash
docker compose up --build
# web: http://localhost:3000   api: http://localhost:4000/v1/health
```

**Tài khoản mẫu** (chỉ môi trường thử, mật khẩu `NeonDemo#2026` khi chạy bằng compose cục bộ):

| Email | Vai trò | Thử gì |
|---|---|---|
| `hocsinh@neon.test` | Học sinh | Mua khóa, quét QR, học video |
| `phuhuynh@neon.test` | Phụ huynh (đã liên kết với học sinh mẫu) | Mua khóa cho con |
| `giaovien@neon.test` | Giáo viên | Soạn khóa, gửi duyệt |
| `bientap@neon.test` | Biên tập | Duyệt, xuất bản |
| `ketoan@neon.test` | Kế toán | Đặt giá, giả lập tiền về, khớp tay, hoàn tiền |
| `admin@neon.test` | Quản trị | Người dùng, vai trò, nhật ký |

Mã giảm giá mẫu: `NEONTHU10`. Email (xác nhận, đặt lại mật khẩu) hiện ghi vào log của worker cho đến khi cấu hình SMTP.

**Đưa lên máy chủ:** làm theo `docs/05-deploy.md`.

**Chạy từng phần khi phát triển** (Postgres và Redis lấy từ compose):
```bash
cp .env.example .env
docker compose up -d postgres redis
pnpm install
pnpm db:migrate && pnpm db:test     # nạp lược đồ, chạy kiểm tra bất biến
pnpm build && pnpm seed:demo        # dữ liệu mẫu (in mật khẩu nếu chưa đặt DEMO_PASSWORD)
pnpm dev                            # web :3000, api :4000, worker
```

**Kiểm tra trước khi push** (CI chạy y hệt): `pnpm lint && pnpm format:check && pnpm typecheck && pnpm test && pnpm build`. Test tích hợp API chạy khi có `TEST_DATABASE_URL` (CSDL đã migrate, sẽ bị xóa dữ liệu) và `TEST_REDIS_URL`.

## Đọc theo thứ tự
1. `docs/DECISIONS.md`: đã chốt và chờ chốt
2. `docs/STATUS.md`: tiến độ, bước tiếp theo
3. `docs/01-analysis/`: tầm nhìn và phạm vi, yêu cầu (mã FR), vai trò và quyền, quy tắc nghiệp vụ (mã BR), phi chức năng
4. `docs/02-architecture/`: kiến trúc (kèm tư vấn hạ tầng, ADR), mô hình miền và dữ liệu
5. `docs/03-roadmap.md`: quy trình, cột mốc, rủi ro
6. `design/README.md`: giao diện, nhận diện, danh sách màn hình
7. `docs/04-api/`: quy ước API, danh sách endpoint, thiết kế tự tạo đề từ tệp
8. `docs/05-deploy.md`: triển khai lên VPS
9. `db/schema.sql` và `db/tests/invariants.sql`: lược đồ dữ liệu và test bất biến
10. `CLAUDE.md`: hướng dẫn cho Claude khi làm việc trên repo

## Làm việc nhiều nơi / nhiều tài khoản Claude
Nguồn sự thật là repo này, không phải lịch sử chat. Đầu phiên bảo Claude: "Đọc README, CLAUDE.md và docs/, làm tiếp từ STATUS.md". Cuối phiên cập nhật `docs/STATUS.md` và `docs/DECISIONS.md`, rồi commit và push.
