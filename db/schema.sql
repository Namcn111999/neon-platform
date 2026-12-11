-- Neon: lược đồ PostgreSQL (bản thiết kế, đã kiểm chạy được trên PostgreSQL 16+).
-- Quy ước: id UUID do ứng dụng sinh (UUID v7); thời gian timestamptz UTC; tiền bigint VND.
-- Mỗi mục có tham chiếu tới quy tắc nghiệp vụ (BR-*) và bất biến trong docs/02-architecture/02-domain-model.md mục 9.

BEGIN;

CREATE EXTENSION IF NOT EXISTS pgcrypto;  -- gen_random_uuid() dự phòng, digest()
CREATE EXTENSION IF NOT EXISTS citext;
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS btree_gist; -- chống trùng lịch giáo viên/học sinh

-- ============ 0. Hàm dùng chung ============
CREATE OR REPLACE FUNCTION set_updated_at() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN NEW.updated_at := now(); RETURN NEW; END $$;

CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Bảng % chỉ được chèn thêm (append-only)', TG_TABLE_NAME USING ERRCODE = '42501'; END $$;

-- ============ 1. Định danh ============
CREATE TABLE users (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  email         citext NOT NULL UNIQUE,
  email_verified_at timestamptz,
  password_hash text,                       -- null nếu chỉ đăng nhập qua Google
  display_name  text NOT NULL,
  avatar_file_id uuid,
  grade         smallint CHECK (grade BETWEEN 1 AND 12),
  birth_date    date,
  locale        text NOT NULL DEFAULT 'vi' CHECK (locale IN ('vi','en')),
  timezone      text NOT NULL DEFAULT 'Asia/Ho_Chi_Minh',
  status        text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','active','suspended','deleted')),
  mfa_secret    text,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  deleted_at    timestamptz
);
CREATE TRIGGER trg_users_updated BEFORE UPDATE ON users FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE user_roles (
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role    text NOT NULL CHECK (role IN ('student','parent','teacher','moderator','editor','finance','admin')),
  granted_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, role)
);

CREATE TABLE auth_identities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('google','facebook','zalo')),
  provider_uid text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_uid)
);

CREATE TABLE sessions (                      -- BR-SEC-03: chỉ lưu băm refresh token
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  family_id uuid NOT NULL,                   -- một chuỗi xoay vòng; tái sử dụng token cũ thì thu hồi cả family
  refresh_hash bytea NOT NULL UNIQUE,
  device_label text,
  ip inet,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL,
  rotated_at timestamptz,
  revoked_at timestamptz
);
CREATE INDEX ix_sessions_user_active ON sessions (user_id) WHERE revoked_at IS NULL;

CREATE TABLE family_links (                  -- BR-FAM-*
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid NOT NULL REFERENCES users(id),
  child_id  uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','active','revoked')),
  invite_code_hash bytea UNIQUE,
  visibility jsonb NOT NULL DEFAULT '{"progress":true,"exams":true,"community":false}',
  created_at timestamptz NOT NULL DEFAULT now(),
  confirmed_at timestamptz,
  CHECK (parent_id <> child_id),
  UNIQUE (parent_id, child_id)
);

CREATE TABLE guardian_consents (             -- ACC-07
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  child_id uuid NOT NULL REFERENCES users(id),
  guardian_id uuid NOT NULL REFERENCES users(id),
  policy_version text NOT NULL,
  given_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz
);

-- ============ 2. Tệp và media ============
CREATE TABLE files (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id uuid REFERENCES users(id),
  purpose text NOT NULL CHECK (purpose IN ('avatar','document','lesson_attachment','exam_import','question_image','cover','live_recording')),
  storage_key text NOT NULL UNIQUE,
  original_name text NOT NULL,
  mime text NOT NULL,
  size_bytes bigint NOT NULL CHECK (size_bytes >= 0),
  sha256 bytea,
  scan_status text NOT NULL DEFAULT 'pending' CHECK (scan_status IN ('pending','clean','infected','error')),  -- DOC-03
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_files_sha ON files (sha256);   -- phát hiện trùng khi tải lên

CREATE TABLE media_assets (                  -- video ở dịch vụ ngoài (ADR-05)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL CHECK (provider IN ('bunny','cloudflare')),
  provider_asset_id text NOT NULL,
  status text NOT NULL DEFAULT 'uploading' CHECK (status IN ('uploading','processing','ready','failed')),
  duration_seconds int,
  uploaded_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (provider, provider_asset_id)
);

-- ============ 3. Danh mục và khóa học ============
CREATE TABLE taxonomy_nodes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_id uuid REFERENCES taxonomy_nodes(id),
  kind text NOT NULL CHECK (kind IN ('level','grade','topic','exam_type','school')),
  slug text NOT NULL,
  name text NOT NULL,
  position int NOT NULL DEFAULT 0,
  UNIQUE (parent_id, slug)
);

CREATE TABLE courses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','published','archived')),
  current_version_id uuid,                   -- FK thêm sau để tránh vòng
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TRIGGER trg_courses_updated BEFORE UPDATE ON courses FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE course_versions (               -- BR-ACC-03: bất biến sau khi xuất bản
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  version_no int NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','in_review','published','superseded')),
  title text NOT NULL,
  summary text,
  description_md text,
  cover_file_id uuid REFERENCES files(id),
  seo jsonb NOT NULL DEFAULT '{}',
  published_at timestamptz,
  reviewed_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (course_id, version_no),
  CHECK ((state = 'published') = (published_at IS NOT NULL) OR state = 'superseded')
);
ALTER TABLE courses ADD CONSTRAINT fk_courses_current FOREIGN KEY (current_version_id) REFERENCES course_versions(id);
CREATE UNIQUE INDEX ux_one_draft_per_course ON course_versions (course_id) WHERE state IN ('draft','in_review');

CREATE TABLE course_authors (
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  PRIMARY KEY (course_id, user_id)
);
CREATE TABLE course_taxonomy (
  course_id uuid NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES taxonomy_nodes(id),
  PRIMARY KEY (course_id, node_id)
);

CREATE TABLE sections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  course_version_id uuid NOT NULL REFERENCES course_versions(id) ON DELETE CASCADE,
  title text NOT NULL,
  position int NOT NULL,
  UNIQUE (course_version_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE lessons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  lesson_key uuid NOT NULL,                  -- ổn định qua các phiên bản, giữ tiến độ học
  section_id uuid NOT NULL REFERENCES sections(id) ON DELETE CASCADE,
  type text NOT NULL CHECK (type IN ('video','document','quiz','exam')),
  title text NOT NULL,
  position int NOT NULL,
  is_free_preview boolean NOT NULL DEFAULT false,   -- CAT-05
  media_asset_id uuid REFERENCES media_assets(id),
  body_md text,                              -- nội dung chữ, công thức $...$ hoặc mhchem
  exam_id uuid,                              -- FK thêm sau
  require_complete boolean NOT NULL DEFAULT false,
  allow_download boolean NOT NULL DEFAULT false,
  chapters jsonb NOT NULL DEFAULT '[]',      -- mục lục theo thời gian: [{at:0,title:"..."}]
  UNIQUE (section_id, position) DEFERRABLE INITIALLY DEFERRED
);  -- bài video chưa có video vẫn lưu được ở bản nháp; kiểm đủ video khi gửi duyệt ở tầng ứng dụng
CREATE INDEX ix_lessons_key ON lessons (lesson_key);

CREATE TABLE lesson_files (
  lesson_id uuid NOT NULL REFERENCES lessons(id) ON DELETE CASCADE,
  document_id uuid,                          -- FK thêm sau
  position int NOT NULL DEFAULT 0,
  PRIMARY KEY (lesson_id, position)
);

-- ============ 4. Thương mại ============
CREATE TABLE products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  type text NOT NULL CHECK (type IN ('course','bundle','exam_pack','subscription','document','live_session')),
  name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','active','archived')),
  access_days int CHECK (access_days IS NULL OR access_days > 0),   -- null = trọn đời
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE product_items (                 -- sản phẩm chứa những gì
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  item_type text NOT NULL CHECK (item_type IN ('course','exam','document')),
  item_id uuid NOT NULL,
  PRIMARY KEY (product_id, item_type, item_id)
);
CREATE INDEX ix_product_items_item ON product_items (item_type, item_id);
CREATE TABLE prices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id uuid NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  amount bigint NOT NULL CHECK (amount >= 0),
  list_amount bigint CHECK (list_amount IS NULL OR list_amount >= amount),
  starts_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz,
  created_by uuid REFERENCES users(id),        -- BR-PAY-16: chỉ admin/finance đặt giá, ghi người đặt
  reason text,
  CHECK (ends_at IS NULL OR ends_at > starts_at),
  EXCLUDE USING gist (product_id WITH =, tstzrange(starts_at, ends_at) WITH &&)   -- một sản phẩm không có hai giá cùng lúc
);

CREATE TABLE coupons (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code citext NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('percent','fixed')),
  value bigint NOT NULL CHECK (value > 0),
  max_uses int, per_user_limit int NOT NULL DEFAULT 1,
  min_order bigint NOT NULL DEFAULT 0,
  starts_at timestamptz, ends_at timestamptz,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','expired')),
  CHECK (kind <> 'percent' OR value <= 100)
);

CREATE TABLE orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,                 -- mã đơn người đọc được, ví dụ DH-1042
  payer_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','expired','cancelled','refunded','partially_refunded')),
  subtotal bigint NOT NULL CHECK (subtotal >= 0),
  discount bigint NOT NULL DEFAULT 0 CHECK (discount >= 0),
  total bigint NOT NULL,
  expires_at timestamptz NOT NULL,
  idempotency_key text NOT NULL,
  transfer_content text UNIQUE,              -- nội dung chuyển khoản sinh theo đơn (BR-PAY-17)
  paid_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (total = subtotal - discount AND total >= 0),
  CHECK (transfer_content IS NULL OR (length(transfer_content) <= 50 AND transfer_content ~ '^NEON DH[0-9]{3,10}( [A-Z0-9]+)*$' AND position(replace(code,'-','') IN transfer_content) > 0)),
  UNIQUE (payer_id, idempotency_key)
);
CREATE INDEX ix_orders_status_exp ON orders (expires_at) WHERE status = 'pending';

CREATE TABLE order_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES products(id),
  beneficiary_id uuid NOT NULL REFERENCES users(id),     -- BR-PAY-14
  unit_price bigint NOT NULL CHECK (unit_price >= 0),
  line_total bigint NOT NULL CHECK (line_total >= 0),
  product_snapshot jsonb NOT NULL                        -- BR-PAY-02
);
CREATE INDEX ix_order_items_order ON order_items (order_id);

CREATE TABLE coupon_redemptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  coupon_id uuid NOT NULL REFERENCES coupons(id),
  order_id uuid NOT NULL UNIQUE REFERENCES orders(id),
  user_id uuid NOT NULL REFERENCES users(id),
  released_at timestamptz                                -- trả lượt khi đơn hết hạn
);

CREATE TABLE payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id),
  provider text NOT NULL CHECK (provider IN ('vnpay','momo','payos','bank_qr')),
  provider_txn_id text,
  amount bigint NOT NULL CHECK (amount > 0),
  status text NOT NULL DEFAULT 'initiated' CHECK (status IN ('initiated','succeeded','failed','refunded')),
  created_at timestamptz NOT NULL DEFAULT now(),
  succeeded_at timestamptz
);
-- BR-PAY-06: một giao dịch cổng chỉ ứng với một payment
CREATE UNIQUE INDEX ux_payment_provider_txn ON payments (provider, provider_txn_id) WHERE provider_txn_id IS NOT NULL;
-- Bất biến 1: mỗi đơn chỉ có một payment thành công
CREATE UNIQUE INDEX ux_one_success_per_order ON payments (order_id) WHERE status = 'succeeded';

CREATE TABLE payment_events (                -- webhook thô, chống xử lý trùng (không phân vùng vì cần UNIQUE toàn cục; dọn cột raw)
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  provider text NOT NULL,
  event_key text NOT NULL,
  payment_id uuid REFERENCES payments(id),
  raw jsonb,
  signature_ok boolean NOT NULL,
  processed_at timestamptz,
  received_at timestamptz NOT NULL DEFAULT now(),
  raw_purged_at timestamptz,                 -- sau 180 ngày xóa phần thô, giữ khóa chống trùng
  UNIQUE (provider, event_key)
);

CREATE TABLE refunds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id uuid NOT NULL REFERENCES orders(id),
  amount bigint NOT NULL CHECK (amount > 0),
  reason text NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','approved','rejected','completed')),
  requested_by uuid NOT NULL REFERENCES users(id),
  approved_by uuid REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status NOT IN ('approved','completed') OR approved_by IS NOT NULL)
);

-- ============ 5. Quyền truy cập và tiến độ ============
CREATE TABLE entitlements (                  -- ADR-10, tách khỏi đơn hàng
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  beneficiary_id uuid NOT NULL REFERENCES users(id),
  product_id uuid NOT NULL REFERENCES products(id),
  source text NOT NULL CHECK (source IN ('purchase','gift','manual_grant','subscription')),
  order_item_id uuid REFERENCES order_items(id),
  grant_reason text,
  granted_by uuid REFERENCES users(id),
  starts_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  -- Bất biến 2: có đơn đã thanh toán hoặc cấp tay có lý do
  CHECK ((source IN ('purchase','subscription') AND order_item_id IS NOT NULL)
      OR (source IN ('gift','manual_grant') AND grant_reason IS NOT NULL AND granted_by IS NOT NULL))
);
CREATE INDEX ix_ent_lookup ON entitlements (beneficiary_id, product_id) WHERE revoked_at IS NULL;
CREATE UNIQUE INDEX ux_ent_order_item ON entitlements (order_item_id) WHERE order_item_id IS NOT NULL;  -- cấp quyền idempotent

CREATE TABLE lesson_progress (               -- bảng lớn nhất theo số dòng (người học x bài); phân vùng băm theo user
  user_id uuid NOT NULL,
  lesson_key uuid NOT NULL,
  watched_seconds int NOT NULL DEFAULT 0,
  watched_ranges jsonb NOT NULL DEFAULT '[]',
  last_position int NOT NULL DEFAULT 0,
  completed_at timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, lesson_key)
) PARTITION BY HASH (user_id);
DO $$ BEGIN
  FOR i IN 0..15 LOOP
    EXECUTE format('CREATE TABLE lesson_progress_p%s PARTITION OF lesson_progress FOR VALUES WITH (MODULUS 16, REMAINDER %s)', i, i);
  END LOOP;
END $$;

-- ============ 6. Thư viện tài liệu ============
CREATE TABLE documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  title text NOT NULL,
  description text,
  kind text NOT NULL DEFAULT 'study' CHECK (kind IN ('study','exam_source')),
  access_level text NOT NULL DEFAULT 'login' CHECK (access_level IN ('public','login','course','paid')),
  product_id uuid REFERENCES products(id),
  grade smallint, 
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','pending_review','published','rejected','removed')),
  uploaded_by uuid NOT NULL REFERENCES users(id),
  reviewed_by uuid REFERENCES users(id),
  reject_reason text,
  license_status text NOT NULL DEFAULT 'unknown' CHECK (license_status IN ('unknown','own_work','licensed','public_domain')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (access_level <> 'paid' OR product_id IS NOT NULL)
);
CREATE TRIGGER trg_documents_updated BEFORE UPDATE ON documents FOR EACH ROW EXECUTE FUNCTION set_updated_at();
CREATE TABLE document_files (
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  file_id uuid NOT NULL REFERENCES files(id),
  position int NOT NULL DEFAULT 0,
  PRIMARY KEY (document_id, file_id)
);
CREATE TABLE document_taxonomy (
  document_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES taxonomy_nodes(id),
  PRIMARY KEY (document_id, node_id)
);
CREATE TABLE document_downloads (            -- DOC-05; phân vùng theo tháng, giữ 6 tháng
  id bigserial,
  document_id uuid NOT NULL,
  user_id uuid NOT NULL,
  downloaded_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, downloaded_at)
) PARTITION BY RANGE (downloaded_at);
CREATE TABLE document_downloads_default PARTITION OF document_downloads DEFAULT;
CREATE INDEX ix_dl_user_day ON document_downloads (user_id, downloaded_at);
ALTER TABLE lesson_files ADD CONSTRAINT fk_lf_doc FOREIGN KEY (document_id) REFERENCES documents(id);

-- ============ 7. Ngân hàng câu hỏi và đề thi ============
CREATE TABLE questions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  current_version_id uuid,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE question_versions (             -- Bất biến 4: đã xuất bản thì không sửa
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id uuid NOT NULL REFERENCES questions(id),
  version_no int NOT NULL,
  type text NOT NULL CHECK (type IN ('mcq_single','mcq_multi','true_false_set','numeric','formula','equation','essay')),
  body jsonb NOT NULL,                       -- đề bài, lựa chọn, hình
  answer_spec jsonb NOT NULL,                -- kiểm bằng Zod theo type ở tầng ứng dụng
  solution jsonb,
  rubric jsonb,                              -- barem cho tự luận (BR-EXM-11)
  difficulty smallint CHECK (difficulty BETWEEN 1 AND 5),
  source text,
  license_status text NOT NULL DEFAULT 'unknown' CHECK (license_status IN ('unknown','own_work','licensed','public_domain')),
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','retired')),
  origin text NOT NULL DEFAULT 'manual' CHECK (origin IN ('manual','csv','import_file','ai')),
  reviewed_by uuid REFERENCES users(id),     -- bắt buộc với câu do AI viết trước khi xuất bản (BR-AI-03)
  reviewed_at timestamptz,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (question_id, version_no),
  CHECK (type <> 'essay' OR rubric IS NOT NULL OR state = 'draft'),
  CHECK (origin <> 'ai' OR state = 'draft' OR (reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL))
);
ALTER TABLE questions ADD CONSTRAINT fk_q_current FOREIGN KEY (current_version_id) REFERENCES question_versions(id);
CREATE TABLE question_taxonomy (
  question_id uuid NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  node_id uuid NOT NULL REFERENCES taxonomy_nodes(id),
  PRIMARY KEY (question_id, node_id)
);

CREATE TABLE exams (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  slug text NOT NULL UNIQUE,
  current_version_id uuid,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','published','archived')),
  access_level text NOT NULL DEFAULT 'login' CHECK (access_level IN ('public','login','course','paid')),
  product_id uuid REFERENCES products(id),
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (access_level <> 'paid' OR product_id IS NOT NULL)
);
ALTER TABLE lessons ADD CONSTRAINT fk_lesson_exam FOREIGN KEY (exam_id) REFERENCES exams(id);
CREATE TABLE exam_versions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id uuid NOT NULL REFERENCES exams(id),
  version_no int NOT NULL,
  title text NOT NULL,
  state text NOT NULL DEFAULT 'draft' CHECK (state IN ('draft','published','superseded')),
  duration_seconds int NOT NULL CHECK (duration_seconds > 0),
  mode text NOT NULL DEFAULT 'mock' CHECK (mode IN ('practice','mock')),   -- EXM-07
  max_attempts int,
  rules jsonb NOT NULL DEFAULT '{"shuffle_questions":true,"shuffle_options":true,"show_solution":"after_submit"}',
  opens_at timestamptz, closes_at timestamptz,
  source_import_job_id uuid,                 -- đề được tạo từ tệp nào
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (exam_id, version_no),
  CHECK (closes_at IS NULL OR opens_at IS NULL OR closes_at > opens_at)
);
ALTER TABLE exams ADD CONSTRAINT fk_exam_current FOREIGN KEY (current_version_id) REFERENCES exam_versions(id);
CREATE TABLE exam_items (
  exam_version_id uuid NOT NULL REFERENCES exam_versions(id) ON DELETE CASCADE,
  question_version_id uuid NOT NULL REFERENCES question_versions(id),
  position int NOT NULL,
  points numeric(6,2) NOT NULL CHECK (points > 0),
  section_label text,
  PRIMARY KEY (exam_version_id, question_version_id),
  UNIQUE (exam_version_id, position) DEFERRABLE INITIALLY DEFERRED
);

CREATE TABLE attempts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_version_id uuid NOT NULL REFERENCES exam_versions(id),
  user_id uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress','submitted','auto_submitted','graded')),
  started_at timestamptz NOT NULL DEFAULT now(),
  ends_at timestamptz NOT NULL,              -- BR-EXM-03: do máy chủ quyết định
  submitted_at timestamptz,
  snapshot jsonb NOT NULL,                   -- BR-EXM-02
  score numeric(7,2),                        -- tổng hợp từ grading_records, làm tròn một lần (BR-EXM-15)
  CHECK (ends_at > started_at)
);
-- Bất biến 3: một lượt đang làm cho mỗi người mỗi đề
CREATE UNIQUE INDEX ux_one_active_attempt ON attempts (exam_version_id, user_id) WHERE status = 'in_progress';
CREATE INDEX ix_attempts_user ON attempts (user_id, started_at DESC);
CREATE INDEX ix_attempts_deadline ON attempts (ends_at) WHERE status = 'in_progress';  -- worker tự nộp hết giờ

CREATE TABLE attempt_answers (               -- BR-EXM-05; phân vùng băm theo attempt_id
  attempt_id uuid NOT NULL,
  question_version_id uuid NOT NULL,
  answer jsonb NOT NULL,
  seq int NOT NULL,
  saved_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (attempt_id, question_version_id)
) PARTITION BY HASH (attempt_id);
DO $$ BEGIN
  FOR i IN 0..15 LOOP
    EXECUTE format('CREATE TABLE attempt_answers_p%s PARTITION OF attempt_answers FOR VALUES WITH (MODULUS 16, REMAINDER %s)', i, i);
  END LOOP;
END $$;

CREATE TABLE grading_records (               -- BR-EXM-12: chỉ chèn thêm
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  seq bigint GENERATED ALWAYS AS IDENTITY,   -- thứ tự chèn; created_at có thể trùng khi cùng giao dịch
  attempt_id uuid NOT NULL REFERENCES attempts(id),
  question_version_id uuid NOT NULL REFERENCES question_versions(id),
  points numeric(6,2) NOT NULL CHECK (points >= 0),
  max_points numeric(6,2) NOT NULL,
  method text NOT NULL CHECK (method IN ('auto','manual','regrade','appeal')),
  graded_by uuid REFERENCES users(id),
  reason text,
  detail jsonb,                              -- theo từng ý barem, phản hồi cho học sinh
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (points <= max_points),
  CHECK (method = 'auto' OR graded_by IS NOT NULL)
);
CREATE INDEX ix_grading_latest ON grading_records (attempt_id, question_version_id, seq DESC);
CREATE TRIGGER trg_grading_append_only BEFORE UPDATE OR DELETE ON grading_records FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Điểm hiệu lực: bản ghi mới nhất theo (attempt, question)
CREATE VIEW effective_grades AS
SELECT DISTINCT ON (attempt_id, question_version_id) attempt_id, question_version_id, points, max_points, method, created_at
FROM grading_records ORDER BY attempt_id, question_version_id, seq DESC;

-- Bất biến 4: chặn sửa bản đã xuất bản
CREATE OR REPLACE FUNCTION forbid_edit_published() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD.state IN ('published','superseded','retired') THEN RAISE EXCEPTION '% đã xuất bản, không được xóa', TG_TABLE_NAME; END IF;
    RETURN OLD;
  END IF;
  IF OLD.state IN ('published','superseded','retired') THEN
    -- chỉ cho phép chuyển trạng thái tiến (published -> superseded/retired), không đổi nội dung
    IF NEW.state IS DISTINCT FROM OLD.state AND NEW.state IN ('superseded','retired')
       AND to_jsonb(NEW) - 'state' = to_jsonb(OLD) - 'state' THEN RETURN NEW; END IF;
    RAISE EXCEPTION '% đã xuất bản, không được sửa nội dung', TG_TABLE_NAME;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_qv_immutable BEFORE UPDATE OR DELETE ON question_versions FOR EACH ROW EXECUTE FUNCTION forbid_edit_published();
CREATE TRIGGER trg_ev_immutable BEFORE UPDATE OR DELETE ON exam_versions FOR EACH ROW EXECUTE FUNCTION forbid_edit_published();

-- ============ 8. Tự tạo đề từ tệp (EXM-18) ============
CREATE TABLE import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('exam','questions')),
  source_file_id uuid NOT NULL REFERENCES files(id),
  document_id uuid REFERENCES documents(id),
  created_by uuid NOT NULL REFERENCES users(id),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','parsing','needs_review','ready','committed','failed','cancelled')),
  parser_version text,
  settings jsonb NOT NULL DEFAULT '{}',      -- tổng điểm, thời gian, chuyên đề mặc định, nguồn và quyền sử dụng
  stats jsonb NOT NULL DEFAULT '{}',         -- {total, matched, needs_review, error}
  error text,
  exam_id uuid REFERENCES exams(id),         -- đề tạo ra sau khi chốt
  created_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);
ALTER TABLE exam_versions ADD CONSTRAINT fk_ev_import FOREIGN KEY (source_import_job_id) REFERENCES import_jobs(id);
CREATE INDEX ix_import_jobs_user ON import_jobs (created_by, created_at DESC);

CREATE TABLE import_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_id uuid NOT NULL REFERENCES import_jobs(id) ON DELETE CASCADE,
  position int NOT NULL,
  label text,                                -- "Câu 5" như trong tệp
  raw_blocks jsonb NOT NULL,                 -- khối văn bản, ảnh, bảng đã tách
  draft jsonb NOT NULL,                      -- câu hỏi nháp theo định dạng question_versions
  answer_match jsonb,                        -- {source:"answer_table"|"inline"|"solution", value, confidence}
  confidence numeric(4,3) NOT NULL DEFAULT 0 CHECK (confidence BETWEEN 0 AND 1),
  flags text[] NOT NULL DEFAULT '{}',        -- NO_ANSWER, HAS_IMAGE, FORMULA_UNPARSED, AMBIGUOUS_TYPE, DUPLICATE ...
  status text NOT NULL DEFAULT 'needs_review' CHECK (status IN ('matched','needs_review','error','accepted','rejected')),
  points numeric(6,2),
  question_version_id uuid REFERENCES question_versions(id),  -- gắn sau khi chốt
  reviewed_by uuid REFERENCES users(id),
  UNIQUE (job_id, position)
);
CREATE INDEX ix_import_items_status ON import_items (job_id, status);

-- ============ 9. Cộng đồng ============
CREATE TABLE threads (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES users(id),
  scope_type text NOT NULL CHECK (scope_type IN ('lesson','course','topic','general')),   -- BR-COM-01
  scope_id uuid,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden_pending','hidden','deleted')),
  accepted_post_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_activity_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((scope_type = 'general') = (scope_id IS NULL))
);
CREATE INDEX ix_threads_scope ON threads (scope_type, scope_id, last_activity_at DESC) WHERE status = 'visible';
CREATE TABLE posts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  thread_id uuid NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  parent_id uuid REFERENCES posts(id),
  author_id uuid NOT NULL REFERENCES users(id),
  body_md text NOT NULL CHECK (length(body_md) BETWEEN 1 AND 20000),
  status text NOT NULL DEFAULT 'visible' CHECK (status IN ('visible','hidden_pending','hidden','deleted')),
  depth smallint NOT NULL DEFAULT 0 CHECK (depth BETWEEN 0 AND 3),
  vote_count int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE threads ADD CONSTRAINT fk_thread_accepted FOREIGN KEY (accepted_post_id) REFERENCES posts(id);
CREATE INDEX ix_posts_thread ON posts (thread_id, created_at);
CREATE TABLE votes (
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES users(id),
  PRIMARY KEY (post_id, user_id)
);
CREATE TABLE reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  post_id uuid NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  reporter_id uuid NOT NULL REFERENCES users(id),
  reason text NOT NULL CHECK (reason IN ('ads','contact_info','wrong_content','abuse','other')),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open','resolved','dismissed')),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (post_id, reporter_id)
);
CREATE TABLE moderation_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  report_id uuid REFERENCES reports(id),
  post_id uuid REFERENCES posts(id),
  actor_id uuid NOT NULL REFERENCES users(id),
  action text NOT NULL CHECK (action IN ('hide','restore','warn','mute_user','pin_note')),
  reason text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ============ 10. Nền tảng ============
CREATE TABLE outbox_events (                 -- ADR-04; phân vùng theo ngày, xóa phân vùng cũ thay vì DELETE
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  type text NOT NULL,
  aggregate_id uuid,
  payload jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','sent','failed')),
  attempts int NOT NULL DEFAULT 0,
  available_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
CREATE TABLE outbox_events_default PARTITION OF outbox_events DEFAULT;
CREATE INDEX ix_outbox_pending ON outbox_events (available_at) WHERE status = 'pending';
CREATE TABLE processed_events (
  consumer text NOT NULL,
  event_id uuid NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);
CREATE INDEX ix_processed_events_age ON processed_events (processed_at);  -- dọn theo tuổi
CREATE TABLE idempotency_keys (
  key text NOT NULL,
  scope text NOT NULL,                       -- ví dụ user_id:endpoint
  request_hash bytea NOT NULL,
  response_status int,
  response_body jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (scope, key)
);
CREATE INDEX ix_idem_age ON idempotency_keys (created_at);  -- dọn khóa quá 24 giờ
CREATE TABLE audit_logs (                    -- Bất biến 5; phân vùng theo tháng
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  actor_id uuid,
  actor_ip inet,
  action text NOT NULL,
  object_type text NOT NULL,
  object_id text,
  before jsonb, after jsonb,
  reason text,
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
CREATE TABLE audit_logs_default PARTITION OF audit_logs DEFAULT;
CREATE TRIGGER trg_audit_append_only BEFORE UPDATE OR DELETE ON audit_logs FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE INDEX ix_audit_object ON audit_logs (object_type, object_id, created_at DESC);
CREATE TABLE notifications (                 -- phân vùng theo tháng, giữ 12 tháng
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL,
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  read_at timestamptz,
  PRIMARY KEY (id, created_at)
) PARTITION BY RANGE (created_at);
CREATE TABLE notifications_default PARTITION OF notifications DEFAULT;
CREATE INDEX ix_notif_user_unread ON notifications (user_id, created_at DESC) WHERE read_at IS NULL;
CREATE INDEX ix_notif_user ON notifications (user_id, created_at DESC);
CREATE TABLE settings (
  key text PRIMARY KEY,
  value jsonb NOT NULL,
  updated_by uuid REFERENCES users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Cấu hình mặc định (ngưỡng là cấu hình, không cứng trong mã)
INSERT INTO settings (key, value) VALUES
  ('child_consent_age', '16'),
  ('refund_window_days', '7'),
  ('refund_max_progress_pct', '20'),
  ('max_video_devices', '2'),
  ('order_ttl_minutes', '30'),
  ('doc_daily_download_limit', '30'),
  ('import_max_file_mb', '20'),
  ('import_auto_accept_confidence', '0.9');

-- ============ 11. Quản lý phân vùng và dọn dữ liệu (chạy bởi tác vụ `scheduled`) ============
-- Tạo phân vùng theo tháng cho bảng cha, từ tháng của p_from, p_months tháng liên tiếp. Chạy lại an toàn.
CREATE OR REPLACE FUNCTION create_month_partitions(p_parent regclass, p_from date, p_months int) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE d date := date_trunc('month', p_from)::date; n int := 0; nm text;
BEGIN
  FOR i IN 0..p_months-1 LOOP
    nm := format('%s_%s', p_parent::text, to_char(d,'YYYYMM'));
    IF to_regclass(nm) IS NULL THEN
      EXECUTE format('CREATE TABLE %I PARTITION OF %s FOR VALUES FROM (%L) TO (%L)', nm, p_parent, d, (d + interval '1 month')::date);
      n := n + 1;
    END IF;
    d := (d + interval '1 month')::date;
  END LOOP;
  RETURN n;
END $$;

-- Tạo phân vùng theo ngày (outbox_events).
CREATE OR REPLACE FUNCTION create_day_partitions(p_parent regclass, p_from date, p_days int) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE d date := p_from; n int := 0; nm text;
BEGIN
  FOR i IN 0..p_days-1 LOOP
    nm := format('%s_%s', p_parent::text, to_char(d,'YYYYMMDD'));
    IF to_regclass(nm) IS NULL THEN
      EXECUTE format('CREATE TABLE %I PARTITION OF %s FOR VALUES FROM (%L) TO (%L)', nm, p_parent, d, d + 1);
      n := n + 1;
    END IF;
    d := d + 1;
  END LOOP;
  RETURN n;
END $$;

-- Gỡ và xóa các phân vùng có cận trên cũ hơn p_before (mặc định bỏ qua phân vùng DEFAULT). Trả về số phân vùng đã xóa.
-- Xóa cả phân vùng nhanh và không làm phình bảng, khác với DELETE hàng loạt.
CREATE OR REPLACE FUNCTION drop_old_partitions(p_parent regclass, p_before timestamptz) RETURNS int
LANGUAGE plpgsql AS $$
DECLARE r record; ub timestamptz; n int := 0;
BEGIN
  FOR r IN SELECT c.oid::regclass AS child, pg_get_expr(c.relpartbound, c.oid) AS bound
           FROM pg_inherits i JOIN pg_class c ON c.oid = i.inhrelid WHERE i.inhparent = p_parent LOOP
    IF r.bound = 'DEFAULT' THEN CONTINUE; END IF;
    ub := (regexp_match(r.bound, 'TO \(''([^'']+)''\)'))[1]::timestamptz;
    IF ub <= p_before THEN EXECUTE format('DROP TABLE %s', r.child); n := n + 1; END IF;
  END LOOP;
  RETURN n;
END $$;

-- ========== Thi thời gian thực và ôn thi chuyên (R5) ==========
-- Thách đấu học sinh với học sinh. Bộ câu hỏi cố định lúc tạo trận; đáp án của người kia không lộ trước khi cả hai chốt.
CREATE TABLE duels (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenger_id uuid NOT NULL REFERENCES users(id),
  opponent_id uuid NOT NULL REFERENCES users(id),
  topic_node_id uuid REFERENCES taxonomy_nodes(id),
  question_count smallint NOT NULL DEFAULT 10 CHECK (question_count BETWEEN 5 AND 30),
  seconds_per_question smallint NOT NULL DEFAULT 30 CHECK (seconds_per_question BETWEEN 10 AND 120),
  status text NOT NULL DEFAULT 'invited' CHECK (status IN ('invited','declined','expired','in_progress','finished','forfeited','cancelled')),
  invite_expires_at timestamptz NOT NULL,
  started_at timestamptz,
  finished_at timestamptz,
  winner_id uuid REFERENCES users(id),
  forfeited_by uuid REFERENCES users(id),
  ranked boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (challenger_id <> opponent_id),
  CHECK (winner_id IS NULL OR winner_id IN (challenger_id, opponent_id)),
  CHECK (forfeited_by IS NULL OR forfeited_by IN (challenger_id, opponent_id)),
  CHECK (status NOT IN ('finished','forfeited') OR finished_at IS NOT NULL),
  CHECK (status <> 'forfeited' OR forfeited_by IS NOT NULL)
);
CREATE INDEX duels_challenger_idx ON duels (challenger_id, created_at DESC);
CREATE INDEX duels_opponent_idx ON duels (opponent_id, created_at DESC);
CREATE INDEX duels_expire_idx ON duels (invite_expires_at) WHERE status = 'invited';

CREATE TABLE duel_questions (
  duel_id uuid NOT NULL REFERENCES duels(id) ON DELETE CASCADE,
  position smallint NOT NULL CHECK (position >= 1),
  question_version_id uuid NOT NULL REFERENCES question_versions(id),
  PRIMARY KEY (duel_id, position)
);

CREATE TABLE duel_answers (                   -- mỗi người một lần mỗi câu; không sửa sau khi chốt
  duel_id uuid NOT NULL,
  position smallint NOT NULL,
  user_id uuid NOT NULL REFERENCES users(id),
  answer jsonb,
  is_correct boolean NOT NULL,
  answered_ms int NOT NULL CHECK (answered_ms >= 0),   -- do máy chủ tính từ lúc phát câu hỏi
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (duel_id, position, user_id),
  FOREIGN KEY (duel_id, position) REFERENCES duel_questions(duel_id, position) ON DELETE CASCADE
);
CREATE TRIGGER trg_duel_answers_append_only BEFORE UPDATE OR DELETE ON duel_answers FOR EACH ROW EXECUTE FUNCTION forbid_change();

CREATE TABLE duel_ratings (                   -- bảng xếp hạng theo tuần; chỉ trận hợp lệ (ranked) mới cộng
  user_id uuid NOT NULL REFERENCES users(id),
  week_start date NOT NULL,
  points int NOT NULL DEFAULT 0,
  wins int NOT NULL DEFAULT 0 CHECK (wins >= 0),
  losses int NOT NULL DEFAULT 0 CHECK (losses >= 0),
  PRIMARY KEY (user_id, week_start)
);
CREATE INDEX duel_ratings_rank_idx ON duel_ratings (week_start, points DESC);

-- Khung giờ rảnh hằng tuần của giáo viên
CREATE TABLE live_availability (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES users(id),
  weekday smallint NOT NULL CHECK (weekday BETWEEN 0 AND 6),
  start_time time NOT NULL,
  end_time time NOT NULL,
  CHECK (end_time > start_time)
);
CREATE INDEX live_availability_teacher_idx ON live_availability (teacher_id, weekday);

-- Buổi thi trực tiếp 1-1 giáo viên và học sinh
CREATE TABLE live_sessions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  teacher_id uuid NOT NULL REFERENCES users(id),
  student_id uuid NOT NULL REFERENCES users(id),
  kind text NOT NULL CHECK (kind IN ('oral','proctored_exam')),
  exam_id uuid REFERENCES exams(id),
  scheduled_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','in_progress','completed','declined','cancelled','no_show_student','no_show_teacher')),
  order_id uuid REFERENCES orders(id),
  guardian_consented_at timestamptz,            -- bắt buộc với học sinh dưới ngưỡng tuổi (BR-RTM-07)
  record_consent_student boolean NOT NULL DEFAULT false,
  record_consent_guardian boolean NOT NULL DEFAULT false,
  recording_file_id uuid,
  recording_expires_at timestamptz,
  room_ref text,                                -- mã phòng ở nhà cung cấp video
  started_at timestamptz,
  ended_at timestamptz,
  total_score numeric(5,2),
  max_score numeric(5,2),
  teacher_comment text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (teacher_id <> student_id),
  CHECK (ends_at > scheduled_at),
  CHECK (kind <> 'proctored_exam' OR exam_id IS NOT NULL),
  CHECK (total_score IS NULL OR (max_score IS NOT NULL AND total_score BETWEEN 0 AND max_score)),
  CHECK (recording_file_id IS NULL OR (record_consent_student AND record_consent_guardian)),
  CHECK (status <> 'completed' OR ended_at IS NOT NULL),
  -- một giáo viên và một học sinh không có hai buổi còn hiệu lực chồng giờ
  EXCLUDE USING gist (teacher_id WITH =, tstzrange(scheduled_at, ends_at) WITH &&) WHERE (status IN ('requested','confirmed','in_progress')),
  EXCLUDE USING gist (student_id WITH =, tstzrange(scheduled_at, ends_at) WITH &&) WHERE (status IN ('requested','confirmed','in_progress'))
);
CREATE INDEX live_sessions_teacher_idx ON live_sessions (teacher_id, scheduled_at);
CREATE INDEX live_sessions_student_idx ON live_sessions (student_id, scheduled_at DESC);

CREATE TABLE live_session_scores (            -- chấm theo barem
  session_id uuid NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  criterion text NOT NULL,
  score numeric(4,2) NOT NULL CHECK (score >= 0),
  max_score numeric(4,2) NOT NULL CHECK (max_score > 0),
  note text,
  PRIMARY KEY (session_id, criterion),
  CHECK (score <= max_score)
);

CREATE TABLE live_session_events (             -- vào, rời, mất kết nối, gửi câu hỏi; dùng khi có khiếu nại
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  session_id uuid NOT NULL REFERENCES live_sessions(id) ON DELETE CASCADE,
  user_id uuid REFERENCES users(id),
  type text NOT NULL,
  payload jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX live_session_events_idx ON live_session_events (session_id, id);
CREATE TRIGGER trg_live_events_append_only BEFORE UPDATE OR DELETE ON live_session_events FOR EACH ROW EXECUTE FUNCTION forbid_change();

-- Kế hoạch ôn thi chuyên theo tuần
CREATE TABLE study_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id),
  target_school_id uuid REFERENCES taxonomy_nodes(id),   -- kind = 'school'
  exam_date date NOT NULL,
  weekly_hours smallint NOT NULL DEFAULT 6 CHECK (weekly_hours BETWEEN 1 AND 40),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active','paused','done')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX study_plans_one_active ON study_plans (user_id) WHERE status = 'active';
CREATE TABLE study_plan_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES study_plans(id) ON DELETE CASCADE,
  week_no smallint NOT NULL CHECK (week_no >= 1),
  title text NOT NULL,
  ref_type text CHECK (ref_type IN ('lesson','exam','document','live_session')),
  ref_id uuid,
  done_at timestamptz,
  CHECK ((ref_type IS NULL) = (ref_id IS NULL))
);
CREATE INDEX study_plan_items_idx ON study_plan_items (plan_id, week_no);

-- ========== Ràng buộc kiểm tra dữ liệu ở lớp cuối (docs/04-api/05-validation-security.md) ==========
ALTER TABLE users ADD CONSTRAINT ck_users_email CHECK (length(email) <= 254 AND email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$');
ALTER TABLE users ADD CONSTRAINT ck_users_name CHECK (char_length(display_name) BETWEEN 2 AND 60 AND display_name !~ '[<>\u202E[:cntrl:]]');
ALTER TABLE coupons ADD CONSTRAINT ck_coupon_code CHECK (code ~ '^[A-Za-z0-9]{4,24}$');
ALTER TABLE coupons ADD CONSTRAINT ck_coupon_percent CHECK (kind <> 'percent' OR value BETWEEN 1 AND 100);
ALTER TABLE live_sessions ADD CONSTRAINT ck_live_length CHECK (ends_at - scheduled_at <= interval '3 hours');

-- ========== Giáo án và trợ lý AI (R3) ==========
CREATE TABLE lesson_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  author_id uuid NOT NULL REFERENCES users(id),
  title text NOT NULL CHECK (char_length(title) BETWEEN 3 AND 200),
  grade smallint CHECK (grade BETWEEN 6 AND 12),
  topic_node_id uuid REFERENCES taxonomy_nodes(id),     -- chuyên đề (kind = 'topic')
  periods smallint NOT NULL DEFAULT 1 CHECK (periods BETWEEN 1 AND 10),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','in_review','approved','archived')),
  current_version_id uuid,
  approved_by uuid REFERENCES users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK (status <> 'approved' OR (approved_by IS NOT NULL AND approved_at IS NOT NULL))
);
CREATE INDEX lesson_plans_author_idx ON lesson_plans (author_id, updated_at DESC);
CREATE INDEX lesson_plans_topic_idx ON lesson_plans (grade, topic_node_id) WHERE status <> 'archived';
CREATE TRIGGER trg_lesson_plans_updated BEFORE UPDATE ON lesson_plans FOR EACH ROW EXECUTE FUNCTION set_updated_at();

CREATE TABLE lesson_plan_versions (            -- mỗi lần lưu có chủ đích là một phiên bản; chỉ thêm
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES lesson_plans(id) ON DELETE CASCADE,
  version_no int NOT NULL,
  sections jsonb NOT NULL,                      -- mục tiêu, chuẩn bị, tiến trình, đánh giá...
  ai_assisted boolean NOT NULL DEFAULT false,
  created_by uuid NOT NULL REFERENCES users(id),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (plan_id, version_no),
  CHECK (pg_column_size(sections) < 524288)
);
CREATE TRIGGER trg_lpv_append_only BEFORE UPDATE OR DELETE ON lesson_plan_versions FOR EACH ROW EXECUTE FUNCTION forbid_change();
ALTER TABLE lesson_plans ADD CONSTRAINT fk_lp_current FOREIGN KEY (current_version_id) REFERENCES lesson_plan_versions(id);

-- Nhật ký gọi AI: phân vùng theo tháng, giữ 12 tháng; nội dung lời nhắc xóa sau 30 ngày (input = NULL, input_purged_at)
CREATE TABLE ai_jobs (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  user_id uuid NOT NULL,
  feature text NOT NULL CHECK (feature IN ('lesson_plan','exam_generate','grading_hint','explain_answer','import_assist')),
  status text NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed','blocked')),
  prompt_version text NOT NULL,
  input jsonb,
  input_purged_at timestamptz,
  result_ref jsonb,                              -- tham chiếu bản nháp được tạo, không lưu bản sao nội dung
  tokens_in int CHECK (tokens_in >= 0),
  tokens_out int CHECK (tokens_out >= 0),
  cost_vnd int NOT NULL DEFAULT 0 CHECK (cost_vnd >= 0),
  outcome text CHECK (outcome IN ('used','edited','discarded')),
  block_reason text,
  PRIMARY KEY (id, created_at),
  CHECK (status <> 'blocked' OR block_reason IS NOT NULL)
) PARTITION BY RANGE (created_at);
CREATE TABLE ai_jobs_default PARTITION OF ai_jobs DEFAULT;
CREATE INDEX ix_ai_jobs_user ON ai_jobs (user_id, created_at DESC);

CREATE TABLE ai_daily_usage (                  -- hạn mức mỗi ngày theo người dùng; mã nguồn kiểm hạn mức trước khi gọi
  user_id uuid NOT NULL REFERENCES users(id),
  day date NOT NULL,
  calls int NOT NULL DEFAULT 0 CHECK (calls >= 0),
  PRIMARY KEY (user_id, day)
);

-- ========== Thanh toán chuyển khoản QR và bảng giá do quản trị đặt ==========
-- Giá chỉ được thêm mới; chỉ cho phép đóng kỳ giá cũ bằng cách đặt ends_at (không sửa số tiền, không xóa).
CREATE OR REPLACE FUNCTION prices_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Không xóa giá, chỉ đóng kỳ giá' USING ERRCODE = '42501'; END IF;
  IF NEW.product_id <> OLD.product_id OR NEW.amount <> OLD.amount OR NEW.list_amount IS DISTINCT FROM OLD.list_amount OR NEW.starts_at <> OLD.starts_at THEN
    RAISE EXCEPTION 'Chỉ được đặt ends_at của một kỳ giá' USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER trg_prices_guard BEFORE UPDATE OR DELETE ON prices FOR EACH ROW EXECUTE FUNCTION prices_guard();

-- Giá đang hiệu lực và sản phẩm bán được (đang bán và có giá). Sản phẩm không có giá thì không đặt hàng được.
CREATE VIEW current_prices AS
  SELECT DISTINCT ON (product_id) product_id, amount, list_amount, starts_at, ends_at
  FROM prices WHERE starts_at <= now() AND (ends_at IS NULL OR ends_at > now()) ORDER BY product_id, starts_at DESC;
CREATE VIEW sellable_products AS
  SELECT p.*, c.amount AS price, c.list_amount FROM products p JOIN current_prices c ON c.product_id = p.id WHERE p.status = 'active';

CREATE TABLE bank_accounts (                  -- tài khoản nhận tiền do admin cấu hình; chỉ một tài khoản đang dùng
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  bank_bin text NOT NULL CHECK (bank_bin ~ '^[0-9]{6}$'),
  bank_name text NOT NULL,
  account_no text NOT NULL CHECK (account_no ~ '^[0-9]{6,19}$'),
  account_name text NOT NULL CHECK (account_name ~ '^[A-Z ]{3,60}$'),
  is_active boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (bank_bin, account_no)
);
CREATE UNIQUE INDEX bank_accounts_one_active ON bank_accounts ((true)) WHERE is_active;

-- Giao dịch tiền vào từ ngân hàng (qua webhook của đơn vị trung gian), phân vùng theo tháng, giữ 24 tháng.
CREATE TABLE bank_transactions (
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  received_at timestamptz NOT NULL,
  account_id uuid NOT NULL REFERENCES bank_accounts(id),
  bank_txn_ref text NOT NULL,
  amount bigint NOT NULL CHECK (amount > 0),
  content text NOT NULL,
  status text NOT NULL DEFAULT 'unmatched' CHECK (status IN ('matched','unmatched','amount_short','amount_over','late','duplicate','manual')),
  matched_order_id uuid,
  matched_by uuid REFERENCES users(id),
  match_reason text,
  raw jsonb,
  raw_purged_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, received_at),
  UNIQUE (account_id, bank_txn_ref, received_at),
  CHECK (status NOT IN ('matched','amount_over','manual') OR matched_order_id IS NOT NULL),
  CHECK (status <> 'manual' OR (matched_by IS NOT NULL AND match_reason IS NOT NULL))
) PARTITION BY RANGE (received_at);
CREATE TABLE bank_transactions_default PARTITION OF bank_transactions DEFAULT;
CREATE INDEX ix_bank_tx_status ON bank_transactions (status, received_at DESC) WHERE status <> 'matched';
CREATE INDEX ix_bank_tx_order ON bank_transactions (matched_order_id) WHERE matched_order_id IS NOT NULL;

-- Phân vùng khởi tạo: tháng hiện tại và 3 tháng tới; outbox 7 ngày tới. Tác vụ định kỳ gọi lại hằng ngày.
DO $$ BEGIN
  PERFORM create_month_partitions('audit_logs', current_date, 4);
  PERFORM create_month_partitions('notifications', current_date, 4);
  PERFORM create_month_partitions('ai_jobs', current_date, 4);
  PERFORM create_month_partitions('bank_transactions', current_date, 4);
  PERFORM create_month_partitions('document_downloads', current_date, 4);
  PERFORM create_day_partitions('outbox_events', current_date, 7);
END $$;

COMMIT;
