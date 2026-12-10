# 02. Mô hình miền và dữ liệu

Mức khái niệm/logic (chưa phải DDL). DDL và migration ở giai đoạn phát triển. Quy ước: `id` là UUID v7; `created_at`, `updated_at` là `timestamptz` UTC; tiền là `bigint` VND. Chỉ liệt kê các thuộc tính quyết định thiết kế.

## 1. Định danh (identity)
```mermaid
erDiagram
  USERS ||--o{ USER_ROLES : has
  USERS ||--o{ AUTH_IDENTITIES : signs_in_with
  USERS ||--o{ SESSIONS : has
  USERS ||--o{ FAMILY_LINKS : parent_of
  USERS ||--o{ FAMILY_LINKS : child_of
  USERS {
    uuid id PK
    text email UK
    text display_name
    text status
    date birth_date
    text locale
  }
  USER_ROLES {
    uuid user_id FK
    text role
  }
  FAMILY_LINKS {
    uuid parent_id FK
    uuid child_id FK
    text status
    jsonb visibility
  }
  SESSIONS {
    uuid id PK
    uuid user_id FK
    text refresh_hash
    text device
    timestamptz expires_at
    timestamptz revoked_at
  }
```
- `FAMILY_LINKS.status`: `invited`, `active`, `revoked` (BR-FAM-*).
- `SESSIONS` lưu **băm** của refresh token, không lưu token thô.
- Ngày sinh dùng để xác định yêu cầu đồng ý của phụ huynh (ngưỡng là cấu hình).

## 2. Danh mục và khóa học (catalog)
```mermaid
erDiagram
  TAXONOMY_NODES ||--o{ TAXONOMY_NODES : parent_of
  COURSES ||--o{ COURSE_VERSIONS : has
  COURSE_VERSIONS ||--o{ SECTIONS : contains
  SECTIONS ||--o{ LESSONS : contains
  LESSONS ||--o{ LESSON_RESOURCES : uses
  COURSES }o--o{ TAXONOMY_NODES : tagged
  COURSES {
    uuid id PK
    text slug UK
    text status
    uuid current_version_id FK
  }
  COURSE_VERSIONS {
    uuid id PK
    uuid course_id FK
    int version_no
    text state
    timestamptz published_at
  }
  LESSONS {
    uuid id PK
    uuid section_id FK
    text type
    boolean is_free_preview
    int position
    jsonb content_ref
  }
```
- `type`: `video`, `document`, `quiz`, `exam`.
- Mỗi **phiên bản khóa** là một cây bất biến sau khi xuất bản (BR-ACC-03). Bản nháp là phiên bản đang soạn.
- `content_ref` trỏ tới video, tài liệu, đề; bài ổn định qua các phiên bản bằng `lesson_key` để giữ tiến độ.

## 3. Ghi danh, quyền truy cập, tiến độ
```mermaid
erDiagram
  USERS ||--o{ ENTITLEMENTS : holds
  PRODUCTS ||--o{ ENTITLEMENTS : grants
  USERS ||--o{ LESSON_PROGRESS : makes
  LESSONS ||--o{ LESSON_PROGRESS : tracked_in
  ENTITLEMENTS {
    uuid id PK
    uuid beneficiary_id FK
    uuid product_id FK
    text source
    uuid source_ref
    timestamptz starts_at
    timestamptz expires_at
    timestamptz revoked_at
  }
  LESSON_PROGRESS {
    uuid user_id FK
    text lesson_key
    int watched_seconds
    jsonb watched_ranges
    timestamptz completed_at
  }
```
- `source`: `purchase`, `gift`, `manual_grant`, `subscription`. `source_ref` trỏ tới đơn hàng hoặc bản ghi cấp tay.
- Chỉ mục: `(beneficiary_id, product_id)` kèm điều kiện đang hiệu lực; `LESSON_PROGRESS` khóa chính `(user_id, lesson_key)`.
- Truy cập khóa = tồn tại entitlement hiệu lực cho **bất kỳ sản phẩm nào có chứa khóa** (khóa lẻ, combo, thuê bao) qua bảng `product_items`.

## 4. Thư viện tài liệu
```mermaid
erDiagram
  DOCUMENTS ||--o{ DOCUMENT_FILES : has
  DOCUMENTS {
    uuid id PK
    text slug UK
    text access_level
    uuid product_id FK
    text status
  }
  DOCUMENT_FILES {
    uuid id PK
    uuid document_id FK
    text storage_key
    text mime
    bigint size_bytes
    text scan_status
  }
```
- `access_level`: `public`, `login`, `course`, `paid`.
- Chỉ phục vụ khi `scan_status = clean`.

## 5. Ngân hàng câu hỏi và đề thi
```mermaid
erDiagram
  QUESTIONS ||--o{ QUESTION_VERSIONS : has
  QUESTION_VERSIONS }o--o{ TAXONOMY_NODES : tagged
  EXAMS ||--o{ EXAM_VERSIONS : has
  EXAM_VERSIONS ||--o{ EXAM_ITEMS : contains
  EXAM_ITEMS }o--|| QUESTION_VERSIONS : pins
  EXAM_VERSIONS ||--o{ ATTEMPTS : taken_in
  USERS ||--o{ ATTEMPTS : makes
  ATTEMPTS ||--o{ ATTEMPT_ANSWERS : has
  ATTEMPTS ||--o{ GRADING_RECORDS : graded_by
  QUESTIONS {
    uuid id PK
    uuid current_version_id FK
  }
  QUESTION_VERSIONS {
    uuid id PK
    uuid question_id FK
    int version_no
    text type
    jsonb body
    jsonb answer_spec
    jsonb solution
    smallint difficulty
    text source
    text license_status
  }
  EXAM_VERSIONS {
    uuid id PK
    uuid exam_id FK
    int duration_seconds
    text mode
    jsonb rules
    timestamptz opens_at
    timestamptz closes_at
  }
  EXAM_ITEMS {
    uuid exam_version_id FK
    uuid question_version_id FK
    int position
    numeric points
  }
  ATTEMPTS {
    uuid id PK
    uuid exam_version_id FK
    uuid user_id FK
    text status
    timestamptz started_at
    timestamptz ends_at
    timestamptz submitted_at
    jsonb snapshot
    numeric score
  }
  ATTEMPT_ANSWERS {
    uuid attempt_id FK
    uuid question_version_id FK
    jsonb answer
    int seq
    timestamptz saved_at
  }
  GRADING_RECORDS {
    uuid id PK
    uuid attempt_id FK
    uuid question_version_id FK
    numeric points
    text method
    uuid graded_by
    text reason
    timestamptz created_at
  }
```
- `question_versions.type`: `mcq_single`, `mcq_multi`, `true_false_set`, `numeric`, `formula`, `equation`, `essay`.
- `answer_spec` (jsonb, kiểm bằng Zod theo `type`): ví dụ `numeric` có `value`, `tolerance`, `unit`, `sig_figs`; `equation` có `reactants`, `products`, `accepted_variants`, `coefficient_rule`.
- `attempts.snapshot`: thứ tự câu, thứ tự đáp án, seed (BR-EXM-02).
- `attempt_answers` khóa chính `(attempt_id, question_version_id)`, ghi bằng upsert có điều kiện `seq` mới hơn (BR-EXM-05); **phân vùng băm theo `attempt_id`** (16 phân vùng) vì khóa chính phân vùng phải chứa cột phân vùng; dọn dữ liệu cũ bằng lưu trữ theo lượt, không xóa phân vùng thời gian.
- `grading_records` **chỉ chèn thêm** (BR-EXM-12); điểm hiệu lực lấy bản mới nhất theo `(attempt_id, question_version_id)`. `attempts.score` là giá trị tổng hợp được tính lại từ đây.
- `license_status` hỗ trợ BR-EXM-16.

### 5.1 Tự tạo đề từ tệp
```mermaid
erDiagram
  FILES ||--o{ IMPORT_JOBS : source_of
  IMPORT_JOBS ||--o{ IMPORT_ITEMS : parsed_into
  IMPORT_ITEMS }o--o| QUESTION_VERSIONS : becomes
  IMPORT_JOBS ||--o| EXAMS : produces
  IMPORT_JOBS {
    uuid id PK
    text kind
    text status
    jsonb settings
    jsonb stats
  }
  IMPORT_ITEMS {
    uuid id PK
    uuid job_id FK
    int position
    jsonb raw_blocks
    jsonb draft
    jsonb answer_match
    numeric confidence
    text_array flags
    text status
  }
```
- `import_jobs.status`: `queued`, `parsing`, `needs_review`, `ready`, `committed`, `failed`, `cancelled`. `import_items.status`: `matched`, `needs_review`, `error`, `accepted`, `rejected`.
- Đề tạo ra có `exam_versions.source_import_job_id` để truy nguồn. Chi tiết luồng ở `docs/04-api/03-exam-import.md`.

## 6. Cộng đồng
```mermaid
erDiagram
  THREADS ||--o{ POSTS : has
  POSTS ||--o{ POSTS : replies
  POSTS ||--o{ VOTES : receives
  POSTS ||--o{ REPORTS : flagged_by
  REPORTS ||--o{ MODERATION_ACTIONS : resolved_by
  THREADS {
    uuid id PK
    uuid author_id FK
    text scope_type
    uuid scope_id
    text status
    uuid accepted_post_id
  }
  POSTS {
    uuid id PK
    uuid thread_id FK
    uuid parent_id FK
    uuid author_id FK
    text body_md
    text status
    int depth
  }
```
- `scope_type`: `lesson`, `course`, `topic`, `general`, quyết định ai có quyền đọc và đăng (BR-COM-01).
- `status`: `visible`, `hidden_pending`, `hidden`, `deleted`.

## 7. Thương mại
```mermaid
erDiagram
  PRODUCTS ||--o{ PRODUCT_ITEMS : bundles
  PRODUCTS ||--o{ PRICES : priced_by
  ORDERS ||--o{ ORDER_ITEMS : contains
  ORDERS ||--o{ PAYMENTS : paid_by
  PAYMENTS ||--o{ PAYMENT_EVENTS : logs
  ORDERS ||--o{ REFUNDS : refunded_by
  COUPONS ||--o{ COUPON_REDEMPTIONS : used_in
  ORDERS ||--o| COUPON_REDEMPTIONS : applies
  PRODUCTS {
    uuid id PK
    text type
    text status
    int access_days
  }
  ORDERS {
    uuid id PK
    uuid payer_id FK
    text status
    bigint subtotal
    bigint discount
    bigint total
    timestamptz expires_at
    text idempotency_key UK
  }
  ORDER_ITEMS {
    uuid id PK
    uuid order_id FK
    uuid product_id FK
    uuid beneficiary_id FK
    bigint unit_price
    bigint line_total
    jsonb product_snapshot
  }
  PAYMENTS {
    uuid id PK
    uuid order_id FK
    text provider
    text provider_txn_id
    bigint amount
    text status
  }
  PAYMENT_EVENTS {
    uuid id PK
    uuid payment_id FK
    text provider
    text event_key UK
    jsonb raw
    timestamptz received_at
  }
  REFUNDS {
    uuid id PK
    uuid order_id FK
    bigint amount
    text reason
    uuid approved_by
    text status
  }
```
- Ràng buộc duy nhất: `PAYMENTS (provider, provider_txn_id)` (BR-PAY-06); `PAYMENT_EVENTS (provider, event_key)` chống xử lý trùng sự kiện thô.
- `ORDER_ITEMS.product_snapshot` giữ bản chụp tên/giá/cấu hình tại thời điểm mua (BR-PAY-02).
- `ORDERS.payer_id` khác `ORDER_ITEMS.beneficiary_id` khi phụ huynh mua cho con (BR-PAY-14).
- Tổng đơn kiểm bằng ràng buộc: `total = subtotal - discount`, `total >= 0`.

## 8. Nền tảng
| Bảng | Mục đích |
|---|---|
| `outbox_events` | Sự kiện chờ relay (id, loại, payload, trạng thái, số lần thử); phân vùng và dọn theo hạn |
| `processed_events` | Khóa idempotency cho người nhận sự kiện (consumer, event_id) |
| `idempotency_keys` | Lưu kết quả của thao tác ghi quan trọng theo `Idempotency-Key` |
| `audit_logs` | Hành động nhạy cảm (ai, làm gì, trên đối tượng nào, trước/sau); chỉ chèn thêm, phân vùng |
| `files` | Metadata tệp tải lên, trạng thái quét |
| `media_assets` | Video ở dịch vụ ngoài (nhà cung cấp, id, trạng thái xử lý, thời lượng) |
| `notifications` | Thông báo trong ứng dụng |
| `settings` | Cấu hình (ngưỡng tuổi, cửa sổ hoàn tiền, giới hạn thiết bị...) có lịch sử thay đổi |

## 9. Các bất biến cốt lõi (kiểm bằng ràng buộc DB và test)
1. Không tồn tại hai `PAYMENTS` thành công khác nhau được tính cho cùng một đơn (trừ hoàn tiền tự động theo BR-PAY-08).
2. `ENTITLEMENTS` không bao giờ được tạo khi chưa có thanh toán xác nhận hoặc bản ghi cấp tay có lý do.
3. Một người chỉ có một `ATTEMPT` trạng thái `in_progress` cho mỗi `EXAM_VERSION` (chỉ mục duy nhất có điều kiện).
4. `QUESTION_VERSIONS` và `EXAM_VERSIONS` đã xuất bản không bị sửa (cưỡng chế bằng trigger hoặc quyền DB).
5. `GRADING_RECORDS` và `AUDIT_LOGS` chỉ chèn thêm.
6. `FAMILY_LINKS` chỉ có hiệu lực khi `status = active`.
