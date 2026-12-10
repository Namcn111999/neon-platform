# Cơ sở dữ liệu

- `schema.sql`: lược đồ PostgreSQL 16+ (cần extension `pgcrypto`, `citext`, `pg_trgm`). Nạp vào DB trống: `psql -v ON_ERROR_STOP=1 -f db/schema.sql`.
- `tests/invariants.sql`: 23 kiểm tra (thanh toán, entitlement, đề, điểm, nhật ký, phân vùng và dọn dữ liệu). Chạy trên DB đã nạp lược đồ; kết thúc bằng `ROLLBACK` nên không để lại dữ liệu. Kết quả mong đợi: dòng `TẤT CẢ ĐẠT`.
- Khi bắt đầu viết mã, chuyển lược đồ này thành migration theo công cụ đã chọn (xem ADR); không sửa trực tiếp bản đã triển khai.

Phân vùng: `audit_logs`, `notifications`, `document_downloads` (theo tháng), `outbox_events` (theo ngày), `attempt_answers` và `lesson_progress` (băm). Hàm `create_month_partitions`, `create_day_partitions`, `drop_old_partitions` do tác vụ định kỳ gọi (xem `docs/04-api/04-data-growth.md`).
