import { getSupabaseAdmin } from '../supabase.js';

// Audit & metrics store (in-memory ring buffer + optional Supabase persistence)
const inMemoryAuditLogs = [];
const inMemoryMetrics = [];
const MAX_LOGS = 100;

export async function hydrateAuditFromSupabase() {
  const supabase = getSupabaseAdmin();
  if (!supabase) return;
  try {
    const [{ data: logs }, { data: metrics }] = await Promise.all([
      supabase.from('valtry_audit_logs').select('*').order('created_at', { ascending: false }).limit(MAX_LOGS),
      supabase.from('valtry_metrics').select('*').order('created_at', { ascending: false }).limit(MAX_LOGS)
    ]);
    if (Array.isArray(logs) && logs.length > 0) {
      inMemoryAuditLogs.splice(0, inMemoryAuditLogs.length, ...logs.map((l) => ({
        id: l.id,
        action: l.action,
        actor: l.actor,
        details: l.details,
        ipAddress: l.ip_address,
        created_at: l.created_at
      })));
    }
    if (Array.isArray(metrics) && metrics.length > 0) {
      inMemoryMetrics.splice(0, inMemoryMetrics.length, ...metrics.map((m) => ({
        id: m.id,
        metricType: m.metric_type,
        metadata: m.metadata,
        created_at: m.created_at
      })));
    }
  } catch (err) {
    console.warn('[Audit Supabase] Hydration error:', err.message);
  }
}

export function recordAuditLog({ action, actor = 'admin', details = null, ipAddress = null }) {
  try {
    const entry = {
      id: inMemoryAuditLogs.length + 1,
      action,
      actor,
      details,
      ipAddress,
      created_at: new Date().toISOString()
    };
    inMemoryAuditLogs.unshift(entry);
    if (inMemoryAuditLogs.length > MAX_LOGS) inMemoryAuditLogs.pop();

    const supabase = getSupabaseAdmin();
    if (supabase) {
      supabase
        .from('valtry_audit_logs')
        .insert({ action, actor, details, ip_address: ipAddress })
        .then(({ error }) => {
          if (error) console.warn('[Audit Supabase] Failed to insert log:', error.message);
        });
    }
  } catch (error) {
    console.error('[Audit Log] Failed to record in-memory audit log:', error.message);
  }
}

export function recordMetric({ metricType, metadata = null }) {
  try {
    const entry = {
      id: inMemoryMetrics.length + 1,
      metricType,
      metadata,
      created_at: new Date().toISOString()
    };
    inMemoryMetrics.unshift(entry);
    if (inMemoryMetrics.length > MAX_LOGS) inMemoryMetrics.pop();

    const supabase = getSupabaseAdmin();
    if (supabase) {
      supabase
        .from('valtry_metrics')
        .insert({ metric_type: metricType, metadata })
        .then(({ error }) => {
          if (error) console.warn('[Audit Supabase] Failed to insert metric:', error.message);
        });
    }
  } catch (error) {
    console.error('[Metric] Failed to record in-memory metric:', error.message);
  }
}

export function getAuditLogs({ limit = 50, offset = 0, action = null } = {}) {
  let filtered = inMemoryAuditLogs;
  if (action) {
    filtered = filtered.filter((item) => item.action === action);
  }
  const total = filtered.length;
  const items = filtered.slice(offset, offset + limit);
  return { total, limit, offset, items };
}

export function getActivityMetrics({ limit = 100, metricType = null } = {}) {
  let filtered = inMemoryMetrics;
  if (metricType) {
    filtered = filtered.filter((item) => item.metricType === metricType);
  }
  return filtered.slice(0, limit);
}
