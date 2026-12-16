-- Valtry WhatsApp AI - Supabase Database & Storage Schema (Multi-User Isolated)
-- Safe to re-run in your Supabase SQL Editor.

-- 1. User Accounts
CREATE TABLE IF NOT EXISTS public.valtry_admin_credentials (
  id BIGINT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. Auth Sessions (access & refresh tokens)
CREATE TABLE IF NOT EXISTS public.valtry_sessions (
  id BIGINT PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE,
  token_hash TEXT UNIQUE NOT NULL,
  refresh_hash TEXT UNIQUE NOT NULL,
  expires_at BIGINT NOT NULL,
  refresh_expires_at BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_valtry_sessions_token_hash ON public.valtry_sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_valtry_sessions_refresh_hash ON public.valtry_sessions (refresh_hash);

-- 3. Runtime Configuration (per-user AI, WhatsApp, Response, API categories)
CREATE TABLE IF NOT EXISTS public.valtry_runtime_config (
  category TEXT NOT NULL,
  user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE,
  data JSONB NOT NULL DEFAULT '{}'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (category)
);

ALTER TABLE public.valtry_runtime_config
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE;

-- 4. Contacts & Firewall State (per-user)
CREATE TABLE IF NOT EXISTS public.valtry_contacts (
  chat_hash TEXT PRIMARY KEY,
  user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE,
  jid TEXT,
  name TEXT,
  state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('approved', 'blocked', 'pending')),
  is_self_chat BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.valtry_contacts
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_valtry_contacts_state ON public.valtry_contacts (state);
CREATE INDEX IF NOT EXISTS idx_valtry_contacts_user ON public.valtry_contacts (user_id, state);

-- 5. Conversation Messages (per-user, includes self-chat & approved contacts)
CREATE TABLE IF NOT EXISTS public.valtry_messages (
  id TEXT PRIMARY KEY,
  user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE,
  chat_hash TEXT NOT NULL,
  from_label TEXT,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  body TEXT,
  media_url TEXT,
  model TEXT,
  is_self_chat BOOLEAN NOT NULL DEFAULT FALSE,
  ts BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.valtry_messages
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_valtry_messages_chat_ts ON public.valtry_messages (chat_hash, ts DESC);
CREATE INDEX IF NOT EXISTS idx_valtry_messages_user_chat ON public.valtry_messages (user_id, chat_hash, ts DESC);

-- 6. Pending Unapproved Messages (per-user)
CREATE TABLE IF NOT EXISTS public.valtry_pending_messages (
  id TEXT PRIMARY KEY,
  user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE,
  chat_hash TEXT NOT NULL,
  from_label TEXT,
  body TEXT,
  ts BIGINT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.valtry_pending_messages
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_valtry_pending_ts ON public.valtry_pending_messages (ts DESC);
CREATE INDEX IF NOT EXISTS idx_valtry_pending_user_ts ON public.valtry_pending_messages (user_id, ts DESC);

-- 7. Baileys WhatsApp Auth State
CREATE TABLE IF NOT EXISTS public.valtry_whatsapp_auth (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Audit Logs (per-user)
CREATE TABLE IF NOT EXISTS public.valtry_audit_logs (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  actor TEXT NOT NULL DEFAULT 'admin',
  details JSONB,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.valtry_audit_logs
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_valtry_audit_created_at ON public.valtry_audit_logs (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_valtry_audit_user ON public.valtry_audit_logs (user_id, created_at DESC);

-- 9. Telemetry Metrics (per-user)
CREATE TABLE IF NOT EXISTS public.valtry_metrics (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE,
  metric_type TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.valtry_metrics
  ADD COLUMN IF NOT EXISTS user_id BIGINT REFERENCES public.valtry_admin_credentials(id) ON DELETE CASCADE;

CREATE INDEX IF NOT EXISTS idx_valtry_metrics_created_at ON public.valtry_metrics (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_valtry_metrics_user ON public.valtry_metrics (user_id, created_at DESC);

-- 10. Storage Bucket for Media (valtry-media)
INSERT INTO storage.buckets (id, name, public)
VALUES ('valtry-media', 'valtry-media', false)
ON CONFLICT (id) DO NOTHING;
