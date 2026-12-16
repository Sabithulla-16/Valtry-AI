import { getSupabaseAdmin } from '../supabase.js';

/**
 * Contacts persistence in Supabase (`valtry_contacts`)
 */
export async function upsertContactInSupabase({
  chatHash,
  userId = null,
  jid = null,
  name = null,
  state = 'pending',
  isSelfChat = false
}) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !chatHash) return null;

  const payload = {
    chat_hash: chatHash,
    state,
    is_self_chat: Boolean(isSelfChat),
    updated_at: new Date().toISOString()
  };
  if (userId !== null && userId !== undefined) payload.user_id = Number(userId);
  if (jid !== null && jid !== undefined) payload.jid = jid;
  if (name !== null && name !== undefined) payload.name = name;

  const { data, error } = await supabase
    .from('valtry_contacts')
    .upsert(payload, { onConflict: 'chat_hash' })
    .select()
    .single();

  if (error) {
    console.warn('[Supabase Store] upsertContact error:', error.message);
    return null;
  }
  return data;
}

export async function getContactsFromSupabase(userId = null) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

  let query = supabase
    .from('valtry_contacts')
    .select('*')
    .order('updated_at', { ascending: false });

  if (userId !== null && userId !== undefined) {
    query = query.eq('user_id', Number(userId));
  }

  const { data, error } = await query;
  if (error) {
    console.warn('[Supabase Store] getContacts error:', error.message);
    return [];
  }
  return data || [];
}

export async function deleteContactFromSupabase({ chatHash, userId = null }) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !chatHash) return false;

  let query = supabase.from('valtry_contacts').delete().eq('chat_hash', chatHash);
  if (userId !== null && userId !== undefined) {
    query = query.eq('user_id', Number(userId));
  }
  const { error } = await query;
  if (error) {
    console.warn('[Supabase Store] deleteContact error:', error.message);
    return false;
  }
  return true;
}

/**
 * Conversation messages persistence in Supabase (`valtry_messages`)
 */
export async function saveMessageToSupabase({
  id,
  userId = null,
  chatHash,
  fromLabel = null,
  role = 'user',
  body = '',
  mediaUrl = null,
  model = null,
  isSelfChat = false,
  ts = Date.now()
}) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !chatHash) return null;

  const msgId = String(id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const payload = {
    id: msgId,
    chat_hash: chatHash,
    from_label: fromLabel,
    role,
    body: body ?? '',
    media_url: mediaUrl,
    model,
    is_self_chat: Boolean(isSelfChat),
    ts: Number(ts) || Date.now()
  };
  if (userId !== null && userId !== undefined) payload.user_id = Number(userId);

  const { data, error } = await supabase
    .from('valtry_messages')
    .upsert(payload, { onConflict: 'id' })
    .select()
    .single();

  if (error) {
    console.warn('[Supabase Store] saveMessage error:', error.message);
    return null;
  }
  return data;
}

export async function getMessagesFromSupabase({ userId = null, chatHash = null, limit = 100 } = {}) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

  let query = supabase
    .from('valtry_messages')
    .select('*')
    .order('ts', { ascending: false })
    .limit(Math.min(Number(limit) || 100, 500));

  if (userId !== null && userId !== undefined) {
    query = query.eq('user_id', Number(userId));
  }
  if (chatHash) {
    query = query.eq('chat_hash', chatHash);
  }

  const { data, error } = await query;
  if (error) {
    console.warn('[Supabase Store] getMessages error:', error.message);
    return [];
  }
  return (data || []).reverse();
}

export async function deleteMessagesFromSupabase({ userId = null, chatHash = null } = {}) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return false;

  let query = supabase.from('valtry_messages').delete();
  if (userId !== null && userId !== undefined) {
    query = query.eq('user_id', Number(userId));
  }
  if (chatHash) {
    query = query.eq('chat_hash', chatHash);
  } else {
    query = query.neq('id', '');
  }

  const { error } = await query;
  if (error) {
    console.warn('[Supabase Store] deleteMessages error:', error.message);
    return false;
  }
  return true;
}

/**
 * Pending messages persistence in Supabase (`valtry_pending_messages`)
 */
export async function savePendingToSupabase({ id, userId = null, chatHash, fromLabel = null, body = '', ts = Date.now() }) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !chatHash) return null;

  const pendingId = String(id || `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`);
  const payload = {
    id: pendingId,
    chat_hash: chatHash,
    from_label: fromLabel,
    body: body ?? '',
    ts: Number(ts) || Date.now()
  };
  if (userId !== null && userId !== undefined) payload.user_id = Number(userId);

  const { data, error } = await supabase
    .from('valtry_pending_messages')
    .upsert(payload, { onConflict: 'id' })
    .select()
    .single();

  if (error) {
    console.warn('[Supabase Store] savePending error:', error.message);
    return null;
  }
  return data;
}

export async function getPendingFromSupabase(userId = null, limit = 100) {
  const supabase = getSupabaseAdmin();
  if (!supabase) return [];

  let query = supabase
    .from('valtry_pending_messages')
    .select('*')
    .order('ts', { ascending: false })
    .limit(limit);

  if (userId !== null && userId !== undefined) {
    query = query.eq('user_id', Number(userId));
  }

  const { data, error } = await query;
  if (error) {
    console.warn('[Supabase Store] getPending error:', error.message);
    return [];
  }
  return data || [];
}

export async function deletePendingForChatFromSupabase({ chatHash, userId = null }) {
  const supabase = getSupabaseAdmin();
  if (!supabase || !chatHash) return false;

  let query = supabase
    .from('valtry_pending_messages')
    .delete()
    .eq('chat_hash', chatHash);

  if (userId !== null && userId !== undefined) {
    query = query.eq('user_id', Number(userId));
  }

  const { error } = await query;
  if (error) {
    console.warn('[Supabase Store] deletePending error:', error.message);
    return false;
  }
  return true;
}
