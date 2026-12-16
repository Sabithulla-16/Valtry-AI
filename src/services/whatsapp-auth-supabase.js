import { BufferJSON, initAuthCreds, proto } from '@whiskeysockets/baileys';
import { getSupabaseAdmin } from '../supabase.js';

const TABLE = 'valtry_whatsapp_auth';

function serialize(data) {
  return JSON.parse(JSON.stringify(data, BufferJSON.replacer));
}

function deserialize(data) {
  if (data === null || data === undefined) return null;
  return JSON.parse(JSON.stringify(data), BufferJSON.reviver);
}

/**
 * Baileys multi-file auth replacement backed by Supabase (`valtry_whatsapp_auth`).
 * Keeps WhatsApp sessions alive across ephemeral container restarts (e.g. Render).
 */
export async function useSupabaseAuthState() {
  const supabase = getSupabaseAdmin();
  if (!supabase) {
    throw new Error('Supabase client is not configured');
  }

  // Preload all existing auth keys into memory for fast Signal lookup
  const cache = new Map();
  const { data: rows, error } = await supabase.from(TABLE).select('key, value');
  if (error) {
    throw new Error(`Failed to load WhatsApp auth state from Supabase: ${error.message}`);
  }
  for (const row of rows || []) {
    cache.set(row.key, deserialize(row.value));
  }

  const writeData = async (key, value) => {
    cache.set(key, value);
    const { error: upsertErr } = await supabase
      .from(TABLE)
      .upsert({ key, value: serialize(value), updated_at: new Date().toISOString() }, { onConflict: 'key' });
    if (upsertErr) {
      console.warn(`[WhatsApp Auth Supabase] Failed to write ${key}:`, upsertErr.message);
    }
  };

  const removeData = async (key) => {
    cache.delete(key);
    const { error: delErr } = await supabase.from(TABLE).delete().eq('key', key);
    if (delErr) {
      console.warn(`[WhatsApp Auth Supabase] Failed to delete ${key}:`, delErr.message);
    }
  };

  const creds = cache.get('creds') || initAuthCreds();
  if (!cache.has('creds')) {
    await writeData('creds', creds);
  }

  return {
    state: {
      creds,
      keys: {
        get: async (type, ids) => {
          const result = {};
          for (const id of ids) {
            const key = `${type}-${id}`;
            let value = cache.get(key) ?? null;
            if (type === 'app-state-sync-key' && value) {
              value = proto.Message.AppStateSyncKeyData.fromObject(value);
            }
            result[id] = value;
          }
          return result;
        },
        set: async (data) => {
          const upserts = [];
          const deletes = [];

          for (const category of Object.keys(data)) {
            for (const id of Object.keys(data[category])) {
              const value = data[category][id];
              const key = `${category}-${id}`;
              if (value) {
                cache.set(key, value);
                upserts.push({
                  key,
                  value: serialize(value),
                  updated_at: new Date().toISOString()
                });
              } else {
                cache.delete(key);
                deletes.push(key);
              }
            }
          }

          if (upserts.length > 0) {
            const { error: upsertErr } = await supabase
              .from(TABLE)
              .upsert(upserts, { onConflict: 'key' });
            if (upsertErr) {
              console.warn('[WhatsApp Auth Supabase] Batch upsert error:', upsertErr.message);
            }
          }

          if (deletes.length > 0) {
            const { error: delErr } = await supabase.from(TABLE).delete().in('key', deletes);
            if (delErr) {
              console.warn('[WhatsApp Auth Supabase] Batch delete error:', delErr.message);
            }
          }
        }
      }
    },
    saveCreds: async () => {
      await writeData('creds', creds);
    }
  };
}

export async function clearSupabaseAuthState() {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  const { error } = await supabase.from(TABLE).delete().neq('key', '');
  if (error) {
    console.warn('[WhatsApp Auth Supabase] Failed to clear auth state:', error.message);
  }
}
