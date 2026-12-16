-- Valtry WhatsApp AI - Row Level Security (RLS) Policies
-- Run this in your Supabase SQL Editor AFTER running supabase/schema.sql.
--
-- Security Model:
-- - The Render backend connects with SUPABASE_SERVICE_ROLE_KEY (service_role),
--   which is explicitly permitted full access (and bypasses RLS by default).
-- - Public `anon` and `authenticated` roles are denied all direct Data API access
--   to prevent leaking WhatsApp messages, credentials, or session keys.

-- ============================================================================
-- 1. Enable RLS on all application tables
-- ============================================================================
ALTER TABLE public.valtry_admin_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_runtime_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_pending_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_whatsapp_auth ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.valtry_metrics ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 2. Service-role full access policies (deny anon/authenticated by omission)
-- ============================================================================
DROP POLICY IF EXISTS "service_role_all_admin_credentials" ON public.valtry_admin_credentials;
CREATE POLICY "service_role_all_admin_credentials"
  ON public.valtry_admin_credentials
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_sessions" ON public.valtry_sessions;
CREATE POLICY "service_role_all_sessions"
  ON public.valtry_sessions
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_runtime_config" ON public.valtry_runtime_config;
CREATE POLICY "service_role_all_runtime_config"
  ON public.valtry_runtime_config
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_contacts" ON public.valtry_contacts;
CREATE POLICY "service_role_all_contacts"
  ON public.valtry_contacts
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_messages" ON public.valtry_messages;
CREATE POLICY "service_role_all_messages"
  ON public.valtry_messages
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_pending_messages" ON public.valtry_pending_messages;
CREATE POLICY "service_role_all_pending_messages"
  ON public.valtry_pending_messages
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_whatsapp_auth" ON public.valtry_whatsapp_auth;
CREATE POLICY "service_role_all_whatsapp_auth"
  ON public.valtry_whatsapp_auth
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_audit_logs" ON public.valtry_audit_logs;
CREATE POLICY "service_role_all_audit_logs"
  ON public.valtry_audit_logs
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

DROP POLICY IF EXISTS "service_role_all_metrics" ON public.valtry_metrics;
CREATE POLICY "service_role_all_metrics"
  ON public.valtry_metrics
  FOR ALL
  TO service_role
  USING (true)
  WITH CHECK (true);

-- ============================================================================
-- 3. Storage bucket RLS (`valtry-media` on storage.objects)
-- ============================================================================
DROP POLICY IF EXISTS "service_role_all_valtry_media" ON storage.objects;
CREATE POLICY "service_role_all_valtry_media"
  ON storage.objects
  FOR ALL
  TO service_role
  USING (bucket_id = 'valtry-media')
  WITH CHECK (bucket_id = 'valtry-media');
