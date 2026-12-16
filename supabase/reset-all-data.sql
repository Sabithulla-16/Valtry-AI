-- Valtry WhatsApp AI - Wipe All Data from Supabase
-- Run this in your Supabase SQL Editor to reset all tables and media storage cleanly.

TRUNCATE TABLE
  public.valtry_sessions,
  public.valtry_pending_messages,
  public.valtry_messages,
  public.valtry_contacts,
  public.valtry_runtime_config,
  public.valtry_whatsapp_auth,
  public.valtry_audit_logs,
  public.valtry_metrics,
  public.valtry_admin_credentials
RESTART IDENTITY CASCADE;

-- Also clear all uploaded media files in the valtry-media storage bucket
DELETE FROM storage.objects WHERE bucket_id = 'valtry-media';
