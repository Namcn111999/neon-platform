# 05. Triển khai lên máy chủ (VPS)

Hướng dẫn này đưa Neon lên một VPS Linux bằng Docker Compose, có HTTPS tự động. Dùng được cho **môi trường thử (staging)** ngay bây giờ. Môi trường **chính thức (production)** chỉ bật sau khi chốt C1 (hạ tầng), C6 và C23 (nhận tiền), C9 (pháp lý) và xóa dữ liệu mẫu (mục 6).

## 1. Cần chuẩn bị
| Mục | Gợi ý |
|---|---|
| VPS | Ubuntu 22.04 hoặc 24.04, tối thiểu 2 vCPU, 4 GB RAM (6 GB nếu chạy ClamAV quét tài liệu, mục 8), 40 GB SSD; đặt tại Việt Nam hoặc Singapore |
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

## 6. Cổng thanh toán VNPay, MoMo, payOS (C6)
Ba bộ chuyển đổi đã viết sẵn, đối chiếu tài liệu chính thức ngày 2026-12-12. Cổng nào đủ khóa trong `deploy/.env` thì hiện ở trang đơn hàng, thiếu một khóa thì API không khởi động (để không chạy nửa vời). Để trống tất cả thì chỉ có chuyển khoản QR.

| Cổng | Biến môi trường | Địa chỉ khai báo ở cổng |
|---|---|---|
| VNPay 2.1.0 | `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET`; `VNPAY_PAY_URL`, `VNPAY_API_URL` để trống = sandbox | IPN URL: `https://DOMAIN/v1/webhooks/vnpay` |
| MoMo v3 | `MOMO_PARTNER_CODE`, `MOMO_ACCESS_KEY`, `MOMO_SECRET_KEY`; `MOMO_ENDPOINT` để trống = máy thử | IPN: `https://DOMAIN/v1/webhooks/momo` |
| payOS | `PAYOS_CLIENT_ID`, `PAYOS_API_KEY`, `PAYOS_CHECKSUM_KEY` | Webhook: `https://DOMAIN/v1/webhooks/payos` |

- Khi lên thật, dùng **đúng URL production mà cổng gửi kèm khóa thật** (tài liệu công khai của VNPay và MoMo chỉ ghi địa chỉ sandbox). Với VNPay điền cả `VNPAY_PAY_URL` và `VNPAY_API_URL` (API tra cứu/hoàn tiền).
- Giá luôn lấy từ đơn ở máy chủ; IPN sai chữ ký bị từ chối, sai số tiền không ghi nhận và báo kế toán, gửi lặp không cấp quyền hai lần.
- Trang **Quản trị > Thanh toán qua cổng** liệt kê giao dịch; hệ thống tự đối soát giao dịch đang chờ mỗi 10 phút bằng API tra cứu, có nút **Đối soát ngay**.
- Thử: đặt một đơn nhỏ, chọn cổng, trả bằng thẻ/tài khoản thử của cổng; đơn phải tự sang "Đã thanh toán".

## 7. Video Bunny Stream (C7)
1. Tạo **Video Library** ở Bunny. Lấy `Library ID` và `API Key` (mục API của thư viện) → `BUNNY_LIBRARY_ID`, `BUNNY_API_KEY`.
2. `BUNNY_WEBHOOK_SECRET` = **Read-Only API Key** của thư viện (Bunny dùng khóa này ký webhook). Khai báo webhook: `https://DOMAIN/v1/webhooks/bunny`.
3. Ở Pull Zone của thư viện: bật **Token Authentication**, chép khóa vào `BUNNY_CDN_TOKEN_KEY`; `BUNNY_CDN_HOST` là tên máy chủ CDN (dạng `vz-xxxx.b-cdn.net`). Nên bật chặn tải trực tiếp và giới hạn tên miền về `DOMAIN`.
4. Chạy lại `up -d`. Trang soạn khóa hiện nút **Tải video mới** (tải thẳng lên Bunny, tiếp tục được khi rớt mạng). Video dùng được khi Bunny mã hóa xong.
5. **Cần thử với tài khoản thật**: mở một bài video bằng tài khoản học sinh. Nếu trình phát báo lỗi 403 từ CDN, định dạng token chưa khớp cấu hình Pull Zone; gửi lại cho đội phát triển kèm cấu hình token đang bật.
- Tên miền CDN riêng (không phải `*.b-cdn.net`) thì thêm vào `CSP_EXTRA_ORIGINS` rồi build lại web.

## 8. Tài liệu PDF và quét virus
- Mặc định tệp lưu ở volume `storage` của Docker (nhớ đưa vào sao lưu, mục 12). Muốn dùng S3 (AWS, Cloudflare R2, MinIO): điền nhóm `S3_*`, thêm địa chỉ endpoint vào `CSP_EXTRA_ORIGINS`, và ở bucket cho phép CORS `PUT`, `GET` từ `https://DOMAIN` (header `Content-Type`). Chủ dự án chọn ở C29.
- Dịch vụ `clamav` chạy cùng Compose; lần đầu khởi động mất vài phút để tải cơ sở dữ liệu virus (worker chờ đến khi clamav sẵn sàng). Cần khoảng 1,5 GB RAM trống.
- Luồng: giáo viên tải PDF ở **Tài liệu** → worker kiểm loại tệp và quét → giáo viên khai bản quyền, **Gửi duyệt** → biên tập viên xem kết quả quét, tệp trùng ở **Duyệt tài liệu** → xuất bản lên **Thư viện**. Muốn bán riêng: **Bảng giá > Bán riêng tài liệu**.
- Kiểm tra máy quét: tải lên tệp thử EICAR đổi đuôi `.pdf`; phải bị từ chối.

## 9. Đăng nhập Google
Ở Google Cloud Console > APIs & Services > Credentials: tạo **OAuth client ID** loại Web application, thêm **Authorized redirect URI** `https://DOMAIN/v1/auth/google/callback`, điền `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`. Nút "Tiếp tục với Google" tự hiện ở trang đăng nhập.

## 10. Xác thực hai lớp cho nhân sự
Ở production, tài khoản quản trị, tài chính, điều hành, biên tập **phải bật 2FA** trước khi dùng trang quản trị (`REQUIRE_STAFF_MFA=true`). Mỗi người vào **Tài khoản > Bảo mật**, quét mã QR bằng ứng dụng xác thực, **lưu 10 mã khôi phục** ở nơi an toàn. Mất điện thoại thì dùng mã khôi phục; mất cả hai thì quản trị khác tắt giúp bằng lệnh:
```bash
docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec -T postgres \
  psql -U neon -d neon -c "UPDATE users SET mfa_enabled_at = NULL, mfa_secret = NULL, mfa_recovery_hashes = '{}' WHERE email = '...'"
```
Không đổi `MFA_ENC_KEY` (hoặc `AUTH_SECRET` khi để trống `MFA_ENC_KEY`) sau khi đã có người bật 2FA, vì mã cũ sẽ không đọc được.

## 11. Trước khi chạy thật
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
5. Bật sao lưu (mục 12) và **thử khôi phục một lần** trước ngày mở bán (NFR, roadmap giai đoạn 7).

## 12. Sao lưu
Sao lưu CSDL hằng ngày lúc 2 giờ sáng, giữ 14 bản:
```bash
crontab -e
# thêm dòng:
0 2 * * * cd /home/neon/neon-platform && docker compose -f deploy/docker-compose.prod.yml --env-file deploy/.env exec -T postgres pg_dump -U neon -Fc neon > deploy/backups/neon-$(date +\%F).dump && ls -1t deploy/backups/*.dump | tail -n +15 | xargs -r rm
```
Nếu tài liệu lưu trên volume (không dùng S3), sao lưu thêm thư mục tệp, ví dụ lúc 2 giờ 30:
```bash
30 2 * * * docker run --rm -v neon_storage:/data:ro -v /home/neon/neon-platform/deploy/backups:/b alpine tar czf /b/storage-$(date +\%F).tgz -C /data . && ls -1t /home/neon/neon-platform/deploy/backups/storage-*.tgz | tail -n +8 | xargs -r rm
```
Khôi phục thử vào một CSDL tạm: `pg_restore -U neon -d neon_restore_test deploy/backups/<file>.dump`. Nên chép bản sao lưu ra ngoài VPS (kho đối tượng, máy khác).

## 13. Giới hạn đã biết của bản này
- Cổng thanh toán, Bunny Stream, Google mới thử bằng chữ ký mô phỏng theo tài liệu chính thức và SDK; cần chạy thử với tài khoản sandbox/thật của chủ dự án trước khi mở bán (đặc biệt token CDN của Bunny, mục 7).
- Phụ đề video lấy từ Bunny (tải phụ đề ở trang quản lý video của Bunny); chưa có màn tải phụ đề trong Neon.
- Một máy chủ, chưa có dự phòng; phù hợp giai đoạn A trong `01-architecture.md` mục 12.
