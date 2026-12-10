# CLAUDE.md (Nền tảng học Hóa học)

## Đầu phiên
1. Đọc `README.md`, `docs/DECISIONS.md`, `docs/STATUS.md`.
2. Với việc thiết kế hoặc code, đọc thêm tài liệu liên quan trong `docs/01-analysis`, `docs/02-architecture`, `docs/04-api`, và `design/` (giao diện), `db/schema.sql` (dữ liệu).
3. Tóm tắt ngắn cho người dùng: đang ở đâu, việc tiếp theo, mục nào chờ chốt. Không tự quyết mục "Chờ chốt".

## Cuối phiên
Cập nhật `docs/STATUS.md`; ghi quyết định mới (ngày, lý do) vào `docs/DECISIONS.md`; nhắc commit và push.

## Quy trình làm việc
Phân tích → Thiết kế → Phát triển → Kiểm thử → Phát hành. Không sang giai đoạn sau khi người dùng chưa duyệt đầu ra giai đoạn trước. Thay đổi yêu cầu phải cập nhật tài liệu phân tích trước khi sửa mã.

## Quy ước kỹ thuật (khi bắt đầu viết mã)
- TypeScript `strict`. Monorepo: `apps/web` (Next.js), `apps/api` (NestJS), `apps/worker`, `packages/*` dùng chung.
- Kiến trúc modular monolith; module không truy vấn trực tiếp bảng của module khác, chỉ qua service hoặc sự kiện (xem `01-architecture.md` mục 4 và 5). Kiểm tra bằng công cụ trong CI.
- **Mọi quy tắc BR-* trong `04-business-rules.md` phải có test tham chiếu mã BR** (đặt tên test hoặc comment chứa mã). Bộ chấm điểm, thanh toán, entitlement, phân quyền là vùng **bắt buộc có test trước khi merge**.
- Tiền là số nguyên VND (`bigint`), không dùng số thực. Mọi thời gian lưu UTC.
- Mọi thao tác ghi có hệ quả tiền hoặc điểm phải idempotent và nằm trong giao dịch DB; sự kiện phát qua outbox.
- Không bao giờ tin trình duyệt cho giá, quyền, giờ làm bài, đáp án đúng.
- Kiểm tra quyền ở backend cho mọi API (mặc định từ chối). Mỗi API mới phải có test quyền.
- Bí mật chỉ ở biến môi trường, cung cấp `.env.example`; không commit bí mật.
- Mọi thay đổi `db/schema.sql` phải chạy lại và qua `db/tests/invariants.sql`; bất biến mới thêm test mới.
- Migration tương thích ngược (expand/contract). Thêm chỉ mục kèm lý do và truy vấn mục tiêu.
- Không điền dữ liệu giả vào nội dung công khai (tên giáo viên, số liệu, đánh giá).
- Chi tiết kỹ thuật của cổng thanh toán phải đối chiếu **tài liệu chính thức tại thời điểm tích hợp**, không dựa trí nhớ.

## Ngôn ngữ
Tài liệu và giao tiếp bằng tiếng Việt. Tên biến, commit, comment mã bằng tiếng Anh. Giao diện có i18n Việt - Anh.
