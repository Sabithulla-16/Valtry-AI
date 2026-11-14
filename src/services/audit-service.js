import { execute, queryAll, queryOne } from '../database/database.js';

export function recordAuditLog({ action, actor = 'admin', details = null, ipAddress = null }) {
  try {
    const detailsJson = details ? JSON.stringify(details) : null;
    execute(
      'INSERT INTO audit_logs (action, actor, details, ip_address, created_at) VALUES (?, ?, ?, ?, ?)',
      [action, actor, detailsJson, ipAddress, new Date().toISOString()]
    );
  } catch (error) {
    console.error('[Audit Log] Failed to record audit log:', error.message);
  }
}

export function recordMetric({ metricType, metadata = null }) {
  try {
    const metaJson = metadata ? JSON.stringify(metadata) : null;
    execute(
      'INSERT INTO activity_metrics (metric_type, metadata, created_at) VALUES (?, ?, ?)',
      [metricType, metaJson, new Date().toISOString()]
    );
  } catch (error) {
    console.error('[Metric] Failed to record metric:', error.message);
  }
}

export function getAuditLogs({ limit = 50, offset = 0, action = null } = {}) {
  let sql = 'SELECT * FROM audit_logs';
  const params = [];
  if (action) {
    sql += ' WHERE action = ?';
    params.push(action);
  }
  sql += ' ORDER BY id DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);
  
  const rows = queryAll(sql, params);
  const total = queryOne(
    `SELECT COUNT(*) as count FROM audit_logs${action ? ' WHERE action = ?' : ''}`,
    action ? [action] : []
  )?.count || 0;

  return {
    total,
    limit,
    offset,
    items: rows.map((r) => ({
      id: r.id,
      action: r.action,
      actor: r.actor,
      details: r.details ? JSON.parse(r.details) : null,
      ipAddress: r.ip_address,
      createdAt: r.created_at,
      created_at: r.created_at
    }))
  };
}

export function getMetricCounts({ since } = {}) {
  const sinceIso = since || new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
  const rows = queryAll(
    'SELECT metric_type, COUNT(*) as count FROM activity_metrics WHERE created_at >= ? GROUP BY metric_type',
    [sinceIso]
  );
  const counts = {};
  for (const r of rows) {
    counts[r.metric_type] = r.count;
  }
  return counts;
}
