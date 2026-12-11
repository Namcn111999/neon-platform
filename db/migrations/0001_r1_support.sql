-- R1 support (expand only, backward compatible).
BEGIN;

-- ACC-01, ACC-03: single-use, expiring email tokens (only the SHA-256 hash is stored).
CREATE TABLE email_tokens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose text NOT NULL CHECK (purpose IN ('verify_email','reset_password')),
  token_hash bytea NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_email_tokens_user ON email_tokens (user_id, purpose) WHERE used_at IS NULL;

-- Human readable order codes DH-1001, DH-1002 ... (BR-PAY-17 needs digits only).
CREATE SEQUENCE order_code_seq START 1001;

-- Staging/demo video provider: files served by the API behind short-lived signed URLs (BR-ACC-06).
-- Production uses bunny or cloudflare once C7 is decided.
ALTER TABLE media_assets DROP CONSTRAINT media_assets_provider_check;
ALTER TABLE media_assets ADD CONSTRAINT media_assets_provider_check CHECK (provider IN ('bunny','cloudflare','demo'));

-- Course card and landing content shown on public pages (design: Courses, CourseDetail).
ALTER TABLE course_versions ADD COLUMN card jsonb NOT NULL DEFAULT '{}';      -- {tone, z, symbol, formula}
ALTER TABLE course_versions ADD COLUMN outcomes text[] NOT NULL DEFAULT '{}'; -- "Bạn sẽ học được"

-- Demo data marker: rows created by the seed script can be removed in one statement before go-live.
ALTER TABLE users ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE courses ADD COLUMN is_demo boolean NOT NULL DEFAULT false;
ALTER TABLE products ADD COLUMN is_demo boolean NOT NULL DEFAULT false;

-- BR-PAY-18: the QR of a pending order keeps pointing at the account it was generated for.
ALTER TABLE orders ADD COLUMN bank_account_id uuid REFERENCES bank_accounts(id);

-- SRC-01 fallback search without diacritics (Meilisearch comes later, ADR-09).
CREATE EXTENSION IF NOT EXISTS unaccent;
CREATE OR REPLACE FUNCTION unaccent_lower(text) RETURNS text
  LANGUAGE sql IMMUTABLE PARALLEL SAFE STRICT
  AS $$ SELECT lower(public.unaccent('public.unaccent'::regdictionary, replace(replace($1, 'đ', 'd'), 'Đ', 'D'))) $$;

-- Lookup for the bank matcher (BR-PAY-22: one bank reference is used once per account).
CREATE INDEX ix_bank_tx_ref ON bank_transactions (account_id, bank_txn_ref);

COMMIT;
