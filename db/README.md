# Cơ sở dữ liệu

- `schema.sql`: lược đồ PostgreSQL 16+ (cần extension `pgcrypto`, `citext`, `pg_trgm`). Nạp vào DB trống: `psql -v ON_ERROR_STOP=1 -f db/schema.sql`.
- `tests/invariants.sql`: 17 kiểm tra bất biến (thanh toán, entitlement, đề, điểm, nhật ký). Chạy trên DB đã nạp lược đồ; kết thúc bằng `ROLLBACK` nên không để lại dữ liệu. Kết quả mong đợi: dòng `TẤT CẢ ĐẠT`.
- Khi bắt đầu viết mã, chuyển lược đồ này thành migration theo công cụ đã chọn (xem ADR); không sửa trực tiếp bản đã triển khai.
