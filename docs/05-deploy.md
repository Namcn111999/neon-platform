# 05. Triển khai lên máy chủ (VPS)

Hướng dẫn này đưa Neon lên một VPS Linux bằng Docker Compose, có HTTPS tự động. Dùng được cho **môi trường thử (staging)** ngay bây giờ. Môi trường **chính thức (production)** chỉ bật sau khi chốt C1 (hạ tầng), C6 và C23 (nhận tiền), C9 (pháp lý) và xóa dữ liệu mẫu (mục 6).

## 1. Cần chuẩn bị
| Mục | Gợi ý |
|---|---|
| VPS | Ubuntu 22.04 hoặc 24.04, tối thiểu 2 vCPU, 4 GB RAM, 40 GB SSD; đặt tại Việt Nam hoặc Singapore |
| Tên miền | Một tên miền phụ cho bản thử, ví dụ `thu.hocneon.vn` (C5: tên miền chưa đăng ký) |
| DNS | Bản ghi `A` của tên miền trỏ về IP của VPS |
| Cổng | Mở 80 và 443 (Caddy tự xin chứng chỉ HTTPS); SSH chỉ cho IP của bạn |

## 2. Cài Docker trên VPS
```bash
ssh root@IP_VPS
curl -fsSL https://get.docker.com | sh
adduser neon && usermod -aG docker neon && su - neon
```

## 3. Lấy mã nguồn và cấu hình
```bash
git clone https://github.com/Namcn111999/neon-platform.git
cd neon-platform
cp deploy/.env.production.example deploy/.env
nano deploy/.env
```
Điền mọi giá trị. Sinh bí mật bằng `openssl rand -base64 36` (mỗi biến một lần sinh riêng):

| Biến | Ý nghĩa |
|---|---|
| `APP_ENV` | `staging` cho bản thử, `production` cho bản thật |
| `DOMAIN`, `ACME_EMAIL` | Tên miền và email nhận thông báo chứng chỉ |
| `POSTGRES_PASSWORD` | Mật khẩu chủ CSDL (chỉ dùng cho migration và tạo phân vùng) |
| `POSTGRES_APP_PASSWORD` | Mật khẩu tài khoản `neon_app` mà ứng dụng dùng (chỉ đọc/ghi dữ liệu, không sửa cấu trúc) |
| `REDIS_PASSWORD`, `AUTH_SECRET` | Bí mật Redis và khóa ký phiên đăng nhập |
| `SEED` | `demo` (bản thử: tài khoản, khóa, giá mẫu) hoặc `taxonomy` (chỉ cây chương trình) |
| `DEMO_PASSWORD` | Mật khẩu chung cho các tài khoản `*@neon.test` của bản thử |
| `BANK_SIMULATOR` | `true` ở bản thử để kế toán giả lập tiền về; hệ thống **từ chối khởi động** nếu bật ở `production` |
| `SEPAY_WEBHOOK_SECRET` / `SEPAY_API_KEY` | Khi chọn SePay ở C23 (mục 5) |
| `SMTP_URL`, `MAIL_FROM` | Khi chọn nhà cung cấp email; để trống thì email chỉ ghi vào log của worker |

## 4. Chạy
```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env up -d --build
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env ps
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env logs -f api worker
```
Lần đầu dịch vụ `migrate` tạo lược đồ, nạp cây chương trình (và dữ liệu mẫu nếu `SEED=demo`), rồi `api`, `worker`, `web` mới chạy. Kiểm tra: mở `https://DOMAIN` và `https://DOMAIN/v1/health` (phải thấy `"status":"ok"`).

**Cập nhật phiên bản mới:** `git pull` rồi chạy lại lệnh `up -d --build`. Migration mới tự chạy trước khi API khởi động.

**Xem email khi chưa có SMTP:** `docker compose ... logs worker | grep email` (có liên kết xác nhận email và đặt lại mật khẩu).

## 5. Nhận tiền chuyển khoản (C23)
Hệ thống sinh mã VietQR và nội dung chuyển khoản theo từng đơn (BR-PAY-17, 18) và khớp tiền về qua webhook của đơn vị trung gian. Bộ chuyển đổi cho **SePay** đã viết sẵn (đối chiếu tài liệu chính thức ngày 2026-12-11); PayOS và Casso chưa có, làm khi chốt C23.

Khi dùng SePay:
1. Ở trang quản trị Neon > **Tài khoản nhận tiền**: thêm tài khoản ngân hàng thật (mã BIN theo danh sách NAPAS, số tài khoản, tên chủ tài khoản không dấu), bấm **Dùng tài khoản này** (cần mật khẩu).
2. Ở SePay: liên kết tài khoản ngân hàng đó, tạo webhook trỏ tới `https://DOMAIN/v1/webhooks/bank/sepay`, chọn xác thực **HMAC-SHA256** (khuyên dùng) hoặc **API Key**.
3. Điền `SEPAY_WEBHOOK_SECRET` (HMAC) hoặc `SEPAY_API_KEY` vào `deploy/.env`, chạy lại lệnh `up -d`.
4. Chuyển thử một khoản nhỏ đúng nội dung một đơn. Đơn phải tự chuyển sang "Đã thanh toán" trong vài giây; xem **Giao dịch ngân hàng** để kiểm tra.

## 6. Trước khi chạy thật
1. Chốt các mục chờ chốt liên quan: C1, C6, C9, C11, C19, C23, C24 (xem `DECISIONS.md`).
2. Xóa dữ liệu mẫu (tài khoản `*@neon.test`, khóa "khóa mẫu", tài khoản nhận tiền mẫu, mã `NEONTHU10`, video mẫu):
   ```bash
   docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec -T postgres \
     psql -U neon -d neon -v ON_ERROR_STOP=1 < db/purge-demo.sql
   ```
3. Đổi `APP_ENV=production`, `BANK_SIMULATOR=false`, `SEED=taxonomy`, rồi chạy lại `up -d --build`.
4. Tạo tài khoản quản trị đầu tiên: đăng ký bình thường trên web, xác nhận email, rồi cấp vai trò bằng lệnh (chỉ làm một lần, các lần sau dùng trang **Người dùng**):
   ```bash
   docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec -T postgres \
     psql -U neon -d neon -c "INSERT INTO user_roles (user_id, role) SELECT id, 'admin' FROM users WHERE email = 'email-cua-ban@...'"
   ```
5. Bật sao lưu (mục 7) và **thử khôi phục một lần** trước ngày mở bán (NFR, roadmap giai đoạn 7).

## 7. Sao lưu
Sao lưu CSDL hằng ngày lúc 2 giờ sáng, giữ 14 bản:
```bash
crontab -e
# thêm dòng:
0 2 * * * cd /home/neon/neon-platform && docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec -T postgres pg_dump -U neon -Fc neon > deploy/backups/neon-$(date +\%F).dump && ls -1t deploy/backups/*.dump | tail -n +15 | xargs -r rm
```
Khôi phục thử vào một CSDL tạm: `pg_restore -U neon -d neon_restore_test deploy/backups/<file>.dump`. Nên chép bản sao lưu ra ngoài VPS (kho đối tượng, máy khác).

## 8. Giới hạn đã biết của bản này
- Video thật cần dịch vụ video (C7). Hiện chỉ có nhà cung cấp `demo` phục vụ tệp MP4 mẫu qua URL ký có hạn.
- Chưa có 2FA cho nhân sự (BR-SEC-09). Bản thật cần làm trước khi giao quyền quản trị, tài chính cho nhiều người.
- Một máy chủ, chưa có dự phòng; phù hợp giai đoạn A trong `01-architecture.md` mục 12.
