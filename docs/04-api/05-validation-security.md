# Kiểm tra dữ liệu đầu vào và tăng cường bảo mật

Tài liệu này là chuẩn bắt buộc cho mọi module khi phát triển. Nguyên tắc gốc: **không tin gì từ máy khách**, kiểm ở mọi lớp (cổng vào, ứng dụng, cơ sở dữ liệu), từ chối mặc định.

## 1. Kiểm tra đầu vào (validation)
1. **Một lược đồ cho mỗi endpoint** (Zod hoặc class-validator, chọn một và dùng thống nhất), áp ở `ValidationPipe` toàn cục với `whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`. Trường lạ bị từ chối (chống mass assignment: không bao giờ nhận `role`, `status`, `price`, `userId`, `isPaid` từ body).
2. **Giới hạn kích thước**: thân JSON tối đa 100 KB (trừ endpoint tải tệp), chuỗi có độ dài tối đa, mảng có số phần tử tối đa, độ sâu JSON tối đa 8, `limit` tối đa 100 (`01-conventions.md`).
3. **Kiểu chặt**: UUID đúng định dạng, số nguyên có biên, tiền tệ là số nguyên đồng, ngày theo ISO 8601, enum đóng. Tham số đường dẫn và truy vấn cũng phải qua lược đồ.
4. **Chuẩn hóa trước khi kiểm**: cắt khoảng trắng, chuẩn hóa Unicode NFC (tiếng Việt), email viết thường, loại ký tự điều khiển và ký tự đảo chiều văn bản (U+202E).
5. **Kiểm quy tắc nghiệp vụ ở tầng dịch vụ** (không chỉ định dạng): coupon còn hạn, người dùng có quyền, trạng thái chuyển hợp lệ (máy trạng thái), học sinh có quyền vào đề.
6. **Lỗi đồng nhất** `422` kèm danh sách `{field, code}`, không lộ chi tiết nội bộ. Máy khách hiển thị lỗi theo trường (xem trạng thái lỗi trong `Base`). Kiểm phía giao diện chỉ để tiện dụng, không thay thế máy chủ.
7. **Cơ sở dữ liệu là lớp cuối**: CHECK, NOT NULL, UNIQUE, khóa ngoại, ràng buộc loại trừ (đã có trong `db/schema.sql`, kiểm bằng `invariants.sql`).

### Quy tắc theo loại dữ liệu
| Loại | Quy tắc |
|---|---|
| Email | Tối đa 254 ký tự, đúng RFC thực dụng, chặn email dùng một lần nếu cấu hình, xác minh bằng liên kết hết hạn 24 giờ |
| Mật khẩu | 10 đến 128 ký tự, không trong danh sách mật khẩu bị lộ (k-anonymity HIBP), không trùng email; không ép ký tự đặc biệt |
| Tên hiển thị | 2 đến 60 ký tự, không URL, không HTML |
| Nội dung người dùng (hỏi đáp, nhận xét) | Lưu dạng văn bản thô hoặc Markdown giới hạn; hiển thị qua bộ làm sạch (allowlist thẻ), liên kết ngoài `rel="nofollow noopener ugc"`; tối đa 10.000 ký tự |
| Công thức hóa học (KaTeX, mhchem) | Chỉ nhận qua trình dựng chạy ở chế độ `trust: false`, giới hạn độ sâu và kích thước; không `\href`, `\includegraphics`, `\url` |
| Đáp án câu hỏi | Kiểm theo `answer_spec` của loại câu; số có biên, chuỗi tối đa 500 ký tự; chấm bằng bộ chấm riêng, không `eval` |
| Số điện thoại | Chuẩn hóa E.164 Việt Nam |
| Mã giảm giá | Chữ hoa, số, 4 đến 24 ký tự, kiểm giới hạn thử |
| URL do người dùng nhập | Chỉ `https`, chặn dải IP nội bộ và metadata đám mây (chống SSRF), không theo chuyển hướng quá 3 lần |

## 2. Tải tệp (BR-SEC-04, ADR-13)
- Kiểm **loại thật** bằng chữ ký tệp (magic bytes), không tin `Content-Type` hay đuôi. Danh sách cho phép: pdf, docx, png, jpg, webp, mp4 (video đi qua nhà cung cấp riêng).
- Giới hạn: tài liệu 50 MB, ảnh 5 MB, đề nhập 20 MB; số tệp mỗi phút theo người dùng.
- Tên lưu ngẫu nhiên (UUID), lưu ngoài thư mục web, phục vụ qua URL ký có hạn 5 phút, `Content-Disposition: attachment`, `X-Content-Type-Options: nosniff`.
- Quét virus (ClamAV) trước khi cho tải xuống; tệp Office loại bỏ macro (`.docm`, `.xlsm` bị cấm; docx bị kiểm có `vbaProject.bin`); PDF bị loại nếu chứa JavaScript.
- Xử lý tệp ở worker biệt lập, không mạng, giới hạn CPU, RAM, thời gian (chống bom giải nén, XXE: tắt thực thể ngoài khi đọc XML của docx).
- Ảnh được dựng lại (re-encode) và xóa EXIF khi nhận.

## 3. Xác thực và phiên (ADR-11)
- Mật khẩu argon2id (tham số theo khuyến nghị OWASP, đo trên máy chủ thật). So sánh thời gian hằng định.
- **Cookie**: `HttpOnly; Secure; SameSite=Lax` (token làm mới `Strict`, `Path` hẹp), tiền tố `__Host-` khi có thể. Token truy cập sống 15 phút, token làm mới xoay vòng, phát hiện tái sử dụng thì thu hồi cả chuỗi.
- **CSRF**: cookie SameSite kết hợp token chống CSRF (double submit) cho mọi `POST/PUT/PATCH/DELETE`, kiểm `Origin`/`Referer`.
- **Chống dò tài khoản**: đăng nhập, quên mật khẩu, đăng ký trả thông báo và thời gian phản hồi như nhau dù email có tồn tại hay không.
- **Khóa lũy tiến** theo cặp (tài khoản, IP) và theo IP: sai 5 lần thì chờ 1 phút, tăng dần đến 30 phút; có CAPTCHA không theo dõi (Turnstile) sau 3 lần sai, khi đăng ký và khi quên mật khẩu.
- **2FA (TOTP)** bắt buộc cho admin, finance, moderator, editor; khuyến khích cho giáo viên. Mã khôi phục băm.
- Đổi mật khẩu, email hoặc bật 2FA thì thu hồi mọi phiên khác và gửi thông báo. Phiên quản trị hết hạn sau 30 phút không hoạt động, yêu cầu xác thực lại khi làm thao tác nhạy cảm (hoàn tiền, đổi quyền, xuất dữ liệu).
- Danh sách thiết bị đang đăng nhập, cho phép đăng xuất từ xa.

## 4. Phân quyền
- Mặc định từ chối: mỗi route khai báo quyền; route thiếu khai báo thì bị từ chối (guard toàn cục).
- **Chống IDOR**: mọi truy vấn theo ID đều ràng buộc chủ sở hữu hoặc quyền (ví dụ `WHERE id=$1 AND student_id=$me`), trả `404` thay vì `403` khi không có quyền thấy đối tượng. Phụ huynh chỉ xem con đã liên kết và còn hiệu lực.
- Kiểm quyền ở tầng dịch vụ, không chỉ ở controller; có kiểm thử tự động cho từng cặp vai trò × endpoint (ma trận ở `03-roles-permissions.md`).
- Hành động nhạy cảm ghi `audit_logs` bất biến (BR-SEC-05).

## 5. Tiêu đề HTTP và trình duyệt
Áp ở Next.js và edge:
```
Strict-Transport-Security: max-age=63072000; includeSubDomains; preload
Content-Security-Policy: default-src 'self'; script-src 'self' 'nonce-{random}' 'strict-dynamic'; style-src 'self' 'nonce-{random}'; img-src 'self' data: https://<cdn>; media-src 'self' https://<video-cdn>; font-src 'self'; connect-src 'self' wss://<api>; frame-src https://<video-embed> https://<thanh-toán>; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'; upgrade-insecure-requests; report-uri /csp-report
X-Content-Type-Options: nosniff
Referrer-Policy: strict-origin-when-cross-origin
Permissions-Policy: camera=(self), microphone=(self), geolocation=(), payment=(self)
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-site
```
- Không `unsafe-inline`, không `unsafe-eval`. Phông tự lưu để không phụ thuộc bên thứ ba (hiện thiết kế dùng Google Fonts, đổi sang tự lưu khi triển khai). Thư viện từ CDN phải dùng SRI.
- Camera và micro chỉ cho trang phòng thi 1-1.
- Mọi bộ đệm của trang có dữ liệu cá nhân dùng `Cache-Control: private, no-store`.
- `Set-Cookie` và API: CORS chỉ cho phép đúng nguồn (không dùng `*` với thông tin xác thực).

## 6. Chống lạm dụng và tấn công từ chối dịch vụ
| Điểm | Giới hạn gợi ý |
|---|---|
| Đăng nhập, quên mật khẩu | 10 lần mỗi 15 phút mỗi IP, 5 lần mỗi tài khoản (mục 3) |
| Đăng ký | 5 tài khoản mỗi giờ mỗi IP, có CAPTCHA |
| API chung (đã đăng nhập) | 120 yêu cầu mỗi phút mỗi người dùng |
| API công khai | 60 yêu cầu mỗi phút mỗi IP, tìm kiếm 20 mỗi phút |
| Tải tệp | 10 mỗi giờ mỗi người dùng |
| Đăng bài hỏi đáp | 10 bài mỗi giờ mỗi người dùng mới; tài khoản mới (dưới 24 giờ) chỉ đăng liên kết sau khi được duyệt |
| WebSocket | 3 kết nối mỗi người, 20 tin mỗi giây mỗi kết nối, kích thước tin tối đa 4 KB; ngắt khi vượt |
| Tạo thách đấu | 5 lời mời chờ, 20 mỗi ngày (BR-RTM-06) |
- Limiter đặt ở edge (WAF) và ở API (Redis, cửa sổ trượt). Truy vấn có ngân sách thời gian 5 giây, kích thước trang tối đa 100, chống truy vấn lồng sâu và quét liệt kê (không có endpoint trả toàn bộ).
- Chống cào nội dung và video: URL ký có hạn, giới hạn tải về mỗi tài khoản, hình mờ tên người dùng trên video trả phí.
- Chống gian lận thi: đồng hồ do máy chủ (ADR-06), phát hiện mở nhiều thiết bị, ghi sự kiện rời tab (chỉ để giáo viên xem, không tự động trừ điểm).

## 7. Thanh toán và webhook
- **Không bao giờ tin giá từ máy khách**: tổng tiền tính lại ở máy chủ từ sản phẩm và coupon.
- Webhook (VNPay, MoMo, PayOS): xác minh chữ ký HMAC, kiểm số tiền khớp đơn, kiểm trạng thái đơn hợp lệ, xử lý **idempotent** theo mã giao dịch (có ràng buộc UNIQUE ở `payments`), danh sách IP cho phép nếu cổng công bố, dung sai thời gian chống phát lại.
- Khóa bí mật cổng thanh toán nằm trong kho bí mật, xoay vòng định kỳ, tách môi trường thử và thật.
- Không lưu số thẻ (đi qua cổng); `payment_events.raw` được xóa sau thời hạn (`raw_purged_at`).
- Đối soát hằng ngày phát hiện lệch giữa cổng và hệ thống.

## 8. Thời gian thực và video 1-1
- WebSocket xác thực bằng cookie khi bắt tay, kiểm `Origin`; mỗi tin kiểm lược đồ và quyền (chỉ người trong trận hoặc buổi mới gửi/nhận).
- Máy chủ là nguồn sự thật cho điểm và đồng hồ; bỏ qua mọi giá trị điểm từ máy khách (BR-RTM-01, 02).
- Token phòng video: sống 10 phút, gắn một người và một phòng, quyền tối thiểu (học sinh không thể tắt tiếng giáo viên hay ghi hình).
- Ghi hình theo BR-RTM-08; tệp ghi hình mã hóa khi lưu, URL ký ngắn hạn, mọi lần xem ghi audit.

## 9. Dữ liệu và hạ tầng
- Truy vấn tham số hóa, không nối chuỗi SQL; ORM dùng ở chế độ tham số. Người dùng ứng dụng trong PostgreSQL chỉ có quyền DML trên lược đồ ứng dụng, không DDL; tài khoản di chuyển lược đồ tách riêng; bảng nhật ký chỉ thêm (đã có trigger).
- Mã hóa ở trạng thái nghỉ (đĩa, bản sao lưu), TLS đến DB và Redis; Redis có mật khẩu, không mở ra Internet. Trường rất nhạy cảm (khóa 2FA) mã hóa ở tầng ứng dụng.
- Bí mật chỉ ở kho bí mật và biến môi trường, không có trong mã; quét bí mật ở CI và `pre-commit`. Có kế hoạch xoay khóa.
- Sao lưu hằng ngày, **thử khôi phục định kỳ**, bản sao ngoài vùng; mục tiêu RPO/RTO ở `05-nfr.md`.
- Ghi log có cấu trúc, che mật khẩu, token, số điện thoại, nội dung thi; log không chứa dữ liệu cá nhân không cần thiết.
- Mặc định đóng cổng: DB, Redis, Meilisearch chỉ trong mạng riêng; quản trị qua bastion hoặc VPN, SSH bằng khóa.

## 10. Chuỗi cung ứng và quy trình
- CI bắt buộc: lint, kiểm kiểu, kiểm thử, quét phụ thuộc (CVE), quét bí mật, SAST (Semgrep hoặc CodeQL), quét ảnh container, sinh SBOM; khóa phiên bản (lockfile), không chạy script cài đặt không cần thiết, Dependabot hoặc Renovate.
- Mọi thay đổi qua pull request có người duyệt; nhánh chính được bảo vệ; ký commit và bản phát hành.
- Kiểm thử xâm nhập trước ra mắt và trước mỗi phát hành lớn; chương trình báo lỗ hổng (`/.well-known/security.txt`).
- Kế hoạch ứng phó sự cố: người phụ trách, kênh liên lạc, thông báo người dùng và cơ quan trong 72 giờ khi lộ dữ liệu cá nhân (Nghị định 13/2023/NĐ-CP, cần tư vấn pháp lý).

## 11. Kiểm thử bảo mật (phải có trong CI hoặc trước phát hành)
| Kiểm thử | Công cụ gợi ý |
|---|---|
| Lược đồ từ chối trường lạ, kiểu sai, vượt kích thước | Kiểm thử tích hợp mỗi endpoint |
| Ma trận quyền vai trò × endpoint, IDOR | Kiểm thử tích hợp tự động |
| XSS lưu trữ qua hỏi đáp, tên, công thức, tệp | Bộ payload cố định + trình duyệt |
| SQL injection, SSRF, tải tệp độc, bom giải nén | Kiểm thử + fuzz đầu vào |
| Webhook giả, phát lại, sai số tiền | Kiểm thử tích hợp thanh toán |
| Rate limit và khóa tài khoản | k6 |
| Tiêu đề bảo mật, CSP | Mozilla Observatory, `securityheaders.com` ở môi trường thử |
| Tấn công thời gian thực (gửi điểm giả, vượt giờ) | Kiểm thử WebSocket |

## 12. Việc cần chủ dự án quyết hoặc cung cấp
- Chọn WAF/CDN (Cloudflare là gợi ý), có dùng Turnstile hay không, nơi lưu bí mật (kho của nhà cung cấp hạ tầng hay công cụ riêng).
- Ngân sách kiểm thử xâm nhập độc lập trước ra mắt.
- Người chịu trách nhiệm bảo mật và ứng phó sự cố; chính sách bảo mật và thông báo vi phạm do chủ dự án và tư vấn pháp lý duyệt.

## 13. Bảo mật riêng cho AI
- **Tiêm lệnh (prompt injection)**: nội dung từ tệp tải lên, bài làm, bài đăng chỉ đi vào vùng *dữ liệu* của lời nhắc, không bao giờ vào vùng *chỉ dẫn*; đầu ra AI được xử lý như dữ liệu không tin cậy: kiểm lược đồ JSON chặt, làm sạch HTML, không tự thực thi liên kết hay mã.
- **AI không có quyền ghi**: AI chỉ trả văn bản; chính API tạo bản nháp dưới quyền của người gọi. AI không được cấp công cụ đọc dữ liệu người dùng khác.
- **Che dữ liệu cá nhân** trước khi gửi (BR-AI-05) và không dùng dữ liệu người dùng để huấn luyện (cấu hình nhà cung cấp).
- **Lạm dụng chi phí**: hạn mức theo người dùng và ngân sách tháng; ngắt tự động khi vượt 100% ngân sách, cảnh báo ở 80%.
- **Chất lượng hóa học**: đáp án số, phương trình được kiểm lại bằng bộ chấm và bộ cân bằng phương trình xác định; câu không qua kiểm lại bị đánh dấu "cần xem kỹ".
- **An toàn thí nghiệm**: bộ lọc đầu ra chặn hướng dẫn điều chế chất nguy hiểm; mọi thí nghiệm có mục an toàn.

## 14. Bảo mật thanh toán chuyển khoản QR
- Số tiền và nội dung QR do máy chủ tính từ đơn; máy khách chỉ nhận ảnh hoặc chuỗi QR, không bao giờ gửi số tiền.
- Webhook ngân hàng: khóa bí mật trong tiêu đề, kiểm chữ ký, danh sách IP của đơn vị trung gian, khóa chống phát lại (mã giao dịch), kiểm số tiền khớp đơn trước khi cấp quyền (BR-PAY-19, 22).
- Đổi tài khoản nhận tiền hoặc giá trên 30% cần xác thực lại và 2FA; ghi audit; gửi cảnh báo email tới mọi quản trị viên (chống tráo số tài khoản để chiếm tiền).
- Nội dung chuyển khoản không chứa thông tin cá nhân của học sinh.
- Khớp tay: người khớp không được là người tạo đơn hoặc người nhận quyền; có lý do và ảnh chụp sao kê nếu cần.
