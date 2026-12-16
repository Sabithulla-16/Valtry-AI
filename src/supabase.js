import { createClient } from '@supabase/supabase-js';
import { config } from './config.js';

let supabaseAdminClient = null;
let bucketEnsured = false;
const nativeFetch = typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : undefined;

/**
 * Returns whether Supabase credentials are configured.
 */
export function isSupabaseEnabled() {
  if (process.env.NODE_ENV === 'test' && process.env.ENABLE_SUPABASE_IN_TEST !== 'true') {
    return false;
  }
  return Boolean(config.supabaseUrl && config.supabaseServiceRoleKey);
}

/**
 * Returns a singleton Supabase admin client (service role) or null if not configured.
 */
export function getSupabaseAdmin() {
  if (!isSupabaseEnabled()) return null;
  if (!supabaseAdminClient) {
    supabaseAdminClient = createClient(config.supabaseUrl, config.supabaseServiceRoleKey, {
      auth: {
        persistSession: false,
        autoRefreshToken: false
      },
      ...(nativeFetch ? { global: { fetch: nativeFetch } } : {})
    });
  }
  return supabaseAdminClient;
}

/**
 * Ensures the Supabase Storage bucket for WhatsApp media exists.
 */
export async function ensureStorageBucket() {
  if (bucketEnsured) return true;
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  const bucket = config.supabaseStorageBucket || 'valtry-media';
  try {
    const { data: buckets, error } = await supabase.storage.listBuckets();
    if (error) {
      console.warn('[Supabase] Failed to list storage buckets:', error.message);
      return false;
    }

    const exists = Array.isArray(buckets) && buckets.some((b) => b.name === bucket);
    if (!exists) {
      const { error: createErr } = await supabase.storage.createBucket(bucket, {
        public: false,
        fileSizeLimit: config.maxImageBytes || 12000000
      });
      if (createErr && !/already exists/i.test(createErr.message)) {
        console.warn('[Supabase] Failed to create storage bucket:', createErr.message);
        return false;
      }
    }

    bucketEnsured = true;
    return true;
  } catch (err) {
    console.warn('[Supabase] Storage bucket check error:', err.message);
    return false;
  }
}

/**
 * Uploads a media data URL or buffer to Supabase Storage and returns a signed URL.
 */
export async function uploadMediaToSupabase({ dataUrl, buffer, mimeType = 'image/jpeg', chatHash = 'general', messageId = '' }) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return null;

  try {
    await ensureStorageBucket();

    let fileBuffer = buffer;
    let resolvedMime = mimeType;

    if (!fileBuffer && typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
      const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl);
      if (!match) return null;
      resolvedMime = match[1] || mimeType;
      fileBuffer = Buffer.from(match[2], 'base64');
    }

    if (!fileBuffer || fileBuffer.length === 0) return null;

    const ext = resolvedMime.split('/')[1]?.split(';')[0]?.replace(/[^a-z0-9]/gi, '') || 'bin';
    const safeChat = String(chatHash || 'general').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'general';
    const safeId = String(messageId || Date.now()).replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
    const objectPath = `${safeChat}/${Date.now()}-${safeId}.${ext}`;
    const bucket = config.supabaseStorageBucket || 'valtry-media';

    const { error: uploadErr } = await supabase.storage
      .from(bucket)
      .upload(objectPath, fileBuffer, {
        contentType: resolvedMime,
        upsert: true
      });

    if (uploadErr) {
      console.warn('[Supabase] Media upload failed:', uploadErr.message);
      return null;
    }

    // Create a long-lived signed URL (7 days)
    const { data: signedData, error: signErr } = await supabase.storage
      .from(bucket)
      .createSignedUrl(objectPath, 60 * 60 * 24 * 7);

    if (signErr) {
      return `${bucket}/${objectPath}`;
    }

    return signedData?.signedUrl || `${bucket}/${objectPath}`;
  } catch (err) {
    console.warn('[Supabase] uploadMediaToSupabase error:', err.message);
    return null;
  }
}
