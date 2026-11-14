import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  Clock, 
  RefreshCw
} from 'lucide-react';
import { api } from '../../api';

export default function TelemetryTab({ onShowToast }) {
  const [logs, setLogs] = useState([]);
  const [loading, setLoading] = useState(false);
  const [filterAction, setFilterAction] = useState('ALL');
  const [systemMetrics, setSystemMetrics] = useState({
    incoming: 0,
    successes: 0,
    failures: 0,
    fallbacks: 0
  });

  const fetchTelemetry = async () => {
    try {
      setLoading(true);
      const [activityRes, infoRes] = await Promise.all([
        api('/dashboard/activity?limit=100').catch(() => ({ data: [] })),
        api('/system/info').catch(() => ({ data: {} }))
      ]);

      const raw = activityRes.data?.items || activityRes.data || [];
      setLogs(Array.isArray(raw) ? raw : []);

      if (infoRes.data?.metrics) {
        setSystemMetrics({
          incoming: infoRes.data.metrics.incomingMessages || 0,
          successes: infoRes.data.metrics.aiSuccesses || 0,
          failures: infoRes.data.metrics.aiFailures || 0,
          fallbacks: infoRes.data.metrics.fallbacksUsed || 0
        });
      }
    } catch (err) {
      console.warn('Failed to fetch telemetry:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchTelemetry();
  }, []);

  const filteredLogs = (Array.isArray(logs) ? logs : []).filter(l => {
    if (filterAction === 'ALL') return true;
    return (l.action || '').toLowerCase().split(/[^a-z0-9]+/).includes(filterAction.toLowerCase());
  });

  return (
    <div className="space-y-6">
      
      {/* Metrics Banner (Responsive 2x2 on mobile, 4 in row on desktop) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Incoming Messages</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight" style={{ color: 'var(--text-primary)' }}>{systemMetrics.incoming}</p>
        </div>
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>AI Successes</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-emerald" style={{ color: 'var(--emerald)' }}>{systemMetrics.successes}</p>
        </div>
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Fallback Cascades</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-amber" style={{ color: 'var(--amber)' }}>{systemMetrics.fallbacks}</p>
        </div>
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Failed Completions</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-rose" style={{ color: 'var(--rose)' }}>{systemMetrics.failures}</p>
        </div>
      </div>

      {/* Audit Log Table Card */}
      <div className="clay-card p-6">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-6">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-accent" style={{ color: 'var(--accent)' }} />
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>Audit Trail & Event Log</h3>
          </div>

          <div className="flex items-center gap-3">
            {/* Custom Styled Dropdown Area */}
            <div className="relative min-w-[150px]">
              <select
                value={filterAction}
                onChange={(e) => setFilterAction(e.target.value)}
                className="clay-select text-xs font-semibold"
              >
                <option value="ALL">All Actions</option>
                <option value="whatsapp">WhatsApp Events</option>
                <option value="ai">AI Pipeline</option>
                <option value="contact">Contacts</option>
                <option value="config">Config Updates</option>
                <option value="auth">Auth & Security</option>
              </select>
            </div>

            <button
              type="button"
              onClick={fetchTelemetry}
              disabled={loading}
              className="clay-btn-base btn-size-md clay-btn-secondary text-xs flex-shrink-0"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>
        </div>

        {/* Responsive Audit Table Container */}
        <div className="overflow-x-auto rounded-xl border border-subtle" style={{ borderColor: 'var(--border-subtle)', boxShadow: 'var(--clay-shadow-inset)' }}>
          <table className="w-full text-left text-xs min-w-[620px]">
            <thead>
              <tr className="border-b border-subtle bg-subtle/50 text-secondary" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                <th className="py-3 px-4 font-bold">Action</th>
                <th className="py-3 px-4 font-bold">Actor / Role</th>
                <th className="py-3 px-4 font-bold">Details</th>
                <th className="py-3 px-4 font-bold text-right">Timestamp</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
              {filteredLogs.length === 0 ? (
                <tr>
                  <td colSpan="4" className="py-10 text-center text-secondary font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {loading ? 'Loading audit trail...' : 'No audit events found.'}
                  </td>
                </tr>
              ) : (
                filteredLogs.map((log, idx) => (
                  <tr key={idx} className="hover:bg-subtle/50 transition-colors">
                    <td className="py-3.5 px-4 font-mono font-bold" style={{ color: 'var(--text-primary)' }}>
                      {log.action}
                    </td>
                    <td className="py-3.5 px-4 font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>
                      {log.actor || 'system'}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-secondary truncate max-w-xs" style={{ color: 'var(--text-secondary)' }}>
                      {log.details ? JSON.stringify(log.details) : '—'}
                    </td>
                    <td className="py-3.5 px-4 text-right text-secondary text-[11px] font-mono whitespace-nowrap" style={{ color: 'var(--text-secondary)' }}>
                      {(log.createdAt || log.created_at) ? new Date(log.createdAt || log.created_at).toLocaleString(undefined, {
                        year: 'numeric',
                        month: 'short',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit'
                      }) : '—'}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
}
