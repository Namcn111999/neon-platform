# 01. Quy ước API

Áp dụng cho `02-endpoints.md`. Nguồn sự thật cuối cùng là OpenAPI sinh từ mã (NestJS + Zod) ở giai đoạn phát triển; tài liệu này chốt quy ước trước khi viết mã.

## Chung
- Gốc `https://api.<tên-miền>/v1`, JSON UTF-8, thời gian ISO 8601 UTC, tiền là số nguyên VND, id là UUID.
- Tên đường dẫn dạng danh từ số nhiều, gạch ngang: `/exam-attempts`, `/import-jobs`. Hành động không thuộc CRUD dùng động từ con: `POST /orders/:id/cancel`.
- Mặc định **từ chối**: mọi endpoint khai báo rõ quyền (`03-roles-permissions.md`); endpoint công khai đánh dấu `public`.

## Xác thực
- Cookie `HttpOnly; Secure; SameSite=Lax` chứa access token ngắn (15 phút) và refresh token xoay vòng (30 ngày); web và API chung tên miền gốc (ADR-11). Tái sử dụng refresh token cũ thu hồi cả chuỗi phiên (BR-SEC-03).
- Ứng dụng không phải trình duyệt (sau này) dùng `Authorization: Bearer`.
- Thao tác ghi bằng cookie yêu cầu header chống CSRF (`X-CSRF-Token`, double-submit).

## Định dạng lỗi
```json
{ "error": { "code": "EXAM_ATTEMPT_ALREADY_ACTIVE", "message": "Bạn đang có một lượt làm bài cho đề này.", "details": {}, "requestId": "01J..." } }
```
Mã HTTP: 400 dữ liệu sai, 401 chưa đăng nhập, 403 không đủ quyền, 404 không có (cũng dùng khi không được phép biết là có), 409 xung đột trạng thái, 422 vi phạm quy tắc nghiệp vụ, 429 quá giới hạn, 5xx lỗi hệ thống. `code` ổn định để giao diện dịch sang tiếng Việt/Anh; `message` chỉ để gỡ lỗi.

## Phân trang và lọc
**Giới hạn cứng** (chống dữ liệu lớn làm chết trang, xem `04-data-growth.md`): `limit` mặc định 20, tối đa 100; danh sách theo thời gian bắt buộc khoảng ngày (mặc định 30 ngày, tối đa 90). Truy vấn API bị hủy sau 5 giây.

Danh sách lớn dùng con trỏ: `?limit=20&cursor=<opaque>` → `{ "items": [...], "nextCursor": "..."|null }`. Lọc theo tham số rõ tên (`?grade=9&topic=<slug>`); sắp xếp `?sort=-created_at`. Danh sách quản trị nhỏ có thể dùng `page`/`pageSize`.

## Idempotency
Header `Idempotency-Key` (UUID do client sinh) **bắt buộc** cho: `POST /checkout`, `POST /exam-attempts/:id/submit`, `POST /import-jobs/:id/commit`, `POST /refunds`, `POST /entitlements/grant`. Cùng khóa và cùng nội dung → trả lại kết quả lần đầu; cùng khóa khác nội dung → 422 `IDEMPOTENCY_KEY_REUSED`. Lưu ở bảng `idempotency_keys`, giữ 24 giờ.

## Webhook cổng thanh toán
`POST /v1/webhooks/{vnpay|momo|payos}`: không dùng xác thực người dùng; **kiểm chữ ký** trước mọi xử lý, lưu thô vào `payment_events` (khóa `(provider,event_key)`), khớp số tiền và đơn (BR-PAY-05..07), trả 200 cả khi sự kiện đã xử lý (idempotent) để cổng không gửi lại vô hạn. Xử lý đưa vào hàng đợi `critical`.

## Giới hạn tốc độ
Theo IP và người dùng; mức riêng cho đăng nhập (5/phút/IP+email), tạo đơn, đăng bài, tải tài liệu, tạo job nhập đề. Vượt → 429 kèm `Retry-After`.

## Tệp tải lên
1. `POST /files/uploads` (khai tên, loại, dung lượng, mục đích) → URL ký tải thẳng lên kho đối tượng + `fileId`.
2. Trình duyệt `PUT` tệp lên URL ký.
3. `POST /files/:id/complete` → đẩy hàng đợi quét virus; chỉ khi `scan_status = clean` mới dùng được.
Không cho tệp đi qua máy chủ API; giới hạn loại theo `purpose` (xem `schema.sql`, bảng `files`).

## Phiên bản và tương thích
`/v1` ổn định; thêm trường là tương thích, bỏ/đổi nghĩa trường cần `/v2`. Danh sách trả về không bao giờ lộ trường nhạy cảm (đáp án đúng, băm mật khẩu, email người khác).

## Dữ liệu nhạy cảm không bao giờ có trong phản hồi
Đáp án đúng và lời giải khi đang làm bài thi thử (BR-EXM-06); `refresh_hash`; webhook thô; dữ liệu cá nhân của học sinh dưới ngưỡng tuổi cho người dùng khác (BR-FAM-*, `03-roles-permissions.md` mục 6).
