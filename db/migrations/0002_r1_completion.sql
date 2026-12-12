-- R1 completion: staff 2FA, payment gateways, Bunny video upload, document library uploads.
-- Expand only (backward compatible).
BEGIN;

-- BR-SEC-09: TOTP 2FA. users.mfa_secret (already present) holds the AES-GCM encrypted secret.
ALTER TABLE users ADD COLUMN mfa_enabled_at timestamptz;
ALTER TABLE users ADD COLUMN mfa_recovery_hashes bytea[] NOT NULL DEFAULT '{}';

-- PAY-03/04: gateway payments. provider_ref is what we send to the gateway (VNPay vnp_TxnRef,
-- MoMo orderId, PayOS orderCode); provider_txn_id is the gateway's own transaction id.
ALTER TABLE payments ADD COLUMN provider_ref text;
ALTER TABLE payments ADD COLUMN checkout_url text;
ALTER TABLE payments ADD COLUMN raw jsonb;
ALTER TABLE payments ADD COLUMN failed_reason text;
ALTER TABLE payments ADD COLUMN checked_at timestamptz;          -- last reconciliation query (PAY-06)
CREATE UNIQUE INDEX ux_payment_provider_ref ON payments (provider, provider_ref) WHERE provider_ref IS NOT NULL;
CREATE INDEX ix_payments_open ON payments (provider, created_at) WHERE status = 'initiated';
-- PayOS needs an integer order code per payment link.
CREATE SEQUENCE payos_order_code_seq START 100001;

-- Video library: titles for the teacher's media list; Bunny upload/encode status.
ALTER TABLE media_assets ADD COLUMN title text;
ALTER TABLE media_assets ADD COLUMN failure_reason text;

-- DOC-02/03: uploads go to object storage first, then get scanned.
ALTER TABLE files ADD COLUMN uploaded_at timestamptz;
ALTER TABLE files ADD COLUMN scan_detail text;
ALTER TABLE files ADD COLUMN scanned_at timestamptz;
ALTER TABLE files DROP CONSTRAINT files_scan_status_check;
ALTER TABLE files ADD CONSTRAINT files_scan_status_check
  CHECK (scan_status IN ('awaiting_upload','pending','clean','infected','rejected','error'));
-- A file can only be served when scanned clean (BR-SEC-04).
CREATE INDEX ix_files_scan_pending ON files (created_at) WHERE scan_status = 'pending';

-- LRN-04 / DOC-01: documents are viewable in the page; download is a separate permission.
ALTER TABLE documents ADD COLUMN allow_download boolean NOT NULL DEFAULT true;
ALTER TABLE documents ADD COLUMN published_at timestamptz;
CREATE INDEX ix_documents_published ON documents (published_at DESC) WHERE status = 'published';
-- BR-DOC-01: an unknown licence can never be public.
ALTER TABLE documents ADD CONSTRAINT ck_documents_license_public
  CHECK (status <> 'published' OR license_status <> 'unknown');

INSERT INTO settings (key, value) VALUES
  ('doc_max_file_mb', '50'),
  ('gateway_payment_ttl_minutes', '15')
ON CONFLICT (key) DO NOTHING;

COMMIT;
