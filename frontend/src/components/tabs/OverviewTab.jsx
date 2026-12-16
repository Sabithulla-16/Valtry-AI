import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  MessageSquare, 
  Bot, 
  HardDrive, 
  ShieldCheck, 
  ArrowRight, 
  CheckCircle2, 
  Clock, 
  RefreshCw,
  Users
} from 'lucide-react';
import { api } from '../../api';

export default function OverviewTab({ onSwitchTab, waStatus, modelRouting, onShowToast }) {
  const [metrics, setMetrics] = useState({
    totalIncoming: 0,
    aiSuccess: 0,
    fallbacksUsed: 0,
    activeConversations: 0,
    approvedContacts: 0
  });
  const [recentLogs, setRecentLogs] = useState([]);
  const [summaryData, setSummaryData] = useState(null);
  const [loading, setLoading] = useState(false);

  const fetchOverviewData = async () => {
    try {
      setLoading(true);
      const [messagesRes, contactsRes] = await Promise.all([
        api('/data/messages?limit=500').catch(() => ({ data: [] })),
        api('/data/contacts').catch(() => ({ data: [] }))
      ]);

      const messages = Array.isArray(messagesRes.data) ? messagesRes.data : [];
      const contacts = Array.isArray(contactsRes.data) ? contactsRes.data : [];
      const approvedCount = contacts.filter((c) => c.state === 'approved').length;

      const incomingCount = messages.filter((m) => m.role === 'user').length;
      const aiCount = messages.filter((m) => m.role === 'assistant').length;
      const uniqueChats = new Set(messages.map((m) => m.chat_hash).filter(Boolean));

      setMetrics({
        totalIncoming: incomingCount,
        aiSuccess: aiCount,
        fallbacksUsed: 0,
        activeConversations: uniqueChats.size,
        approvedContacts: approvedCount
      });
    } catch (err) {
      console.warn('Overview Supabase read error:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchOverviewData();
  }, []);

  const isConnected = waStatus?.status === 'CONNECTED';
  const isConnecting = waStatus?.status === 'CONNECTING';

  return (
    <div className="space-y-6">
      
      {/* Welcome Banner */}
      <div className="clay-card p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>System Overview</h2>
          <p className="text-xs sm:text-sm text-secondary mt-1" style={{ color: 'var(--text-secondary)' }}>
            Real-time status of the Baileys WhatsApp client, Groq AI routing pipeline, and secure memory store.
          </p>
        </div>
        <button
          type="button"
          onClick={fetchOverviewData}
          disabled={loading}
          className="clay-btn-base btn-size-md clay-btn-secondary text-xs"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh Stats
        </button>
      </div>

      {/* Grid of Core Pillar Cards (Responsive: 1 col on mobile, 2 cols on tablet, 4 cols on desktop) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
        
        {/* Pillar 1: WhatsApp Status */}
        <div className="clay-card p-5 sm:p-6 flex flex-col justify-between group hover:border-accent/40 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--emerald-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
                  <MessageSquare className="w-5 h-5" style={{ color: 'var(--emerald)' }} />
                </div>
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>WhatsApp Client</h3>
              </div>
              <span className={`clay-badge ${isConnected ? 'clay-badge-emerald' : isConnecting ? 'clay-badge-amber' : 'clay-badge-neutral'}`}>
                {waStatus?.status || 'DISCONNECTED'}
              </span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Linked Phone</span>
                <span className="font-mono font-bold" style={{ color: 'var(--text-primary)' }}>{waStatus?.account?.phone || 'None'}</span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Account Name</span>
                <span className="font-semibold truncate max-w-[120px]" style={{ color: 'var(--text-primary)' }}>{waStatus?.account?.name || 'Unlinked'}</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Dry Run</span>
                <span className="font-bold" style={{ color: waStatus?.dryRun ? 'var(--amber)' : 'var(--emerald)' }}>
                  {waStatus?.dryRun ? 'Active (Simulated)' : 'Live Mode'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => onSwitchTab('whatsapp')}
              className="w-full flex items-center justify-between text-xs font-bold text-accent group-hover:text-accent-hover outline-none focus:outline-none focus:ring-0 select-none transition-colors"
              style={{ color: 'var(--accent)' }}
            >
              <span>Manage Connection</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform flex-shrink-0" />
            </button>
          </div>
        </div>

        {/* Pillar 2: AI Model Router */}
        <div className="clay-card p-5 sm:p-6 flex flex-col justify-between group hover:border-accent/40 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--accent-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
                  <Bot className="w-5 h-5" style={{ color: 'var(--accent)' }} />
                </div>
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>AI Pipeline</h3>
              </div>
              <span className="clay-badge clay-badge-indigo">Multi-Model</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Primary Model</span>
                <span className="font-mono font-bold truncate max-w-[130px]" style={{ color: 'var(--text-primary)' }}>
                  {summaryData?.ai?.primaryModel || summaryData?.ai?.primaryTextModel || modelRouting?.primaryModel || 'openai/gpt-oss-120b'}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Failover Cascade</span>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {(summaryData?.ai?.fallbackModels || modelRouting?.fallbackModels || []).length} Fallbacks
                </span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Vision Model</span>
                <span className="font-mono font-bold truncate max-w-[130px]" style={{ color: 'var(--text-primary)' }}>
                  {summaryData?.ai?.visionModel || modelRouting?.visionModel || 'qwen/qwen3.8-27b'}
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => onSwitchTab('ai')}
              className="w-full flex items-center justify-between text-xs font-bold text-accent group-hover:text-accent-hover outline-none focus:outline-none focus:ring-0 select-none transition-colors"
              style={{ color: 'var(--accent)' }}
            >
              <span>Configure Pipeline</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform flex-shrink-0" />
            </button>
          </div>
        </div>

        {/* Pillar 3: Contacts & Security Allowlist */}
        <div className="clay-card p-5 sm:p-6 flex flex-col justify-between group hover:border-accent/40 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--emerald-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
                  <Users className="w-5 h-5 text-emerald" style={{ color: 'var(--emerald)' }} />
                </div>
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Contacts & Access</h3>
              </div>
              <span className="clay-badge clay-badge-emerald">Allowlist</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Approved Senders</span>
                <span className="font-mono font-bold text-emerald" style={{ color: 'var(--emerald)' }}>
                  {summaryData?.contacts?.approved ?? metrics.approvedContacts} Active
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Security Mode</span>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>Zero-Trust Wall</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Pending Requests</span>
                <span className="font-bold" style={{ color: 'var(--accent)' }}>
                  {summaryData?.contacts?.pending ?? 0} Pending
                </span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => onSwitchTab('contacts')}
              className="w-full flex items-center justify-between text-xs font-bold text-accent group-hover:text-accent-hover outline-none focus:outline-none focus:ring-0 select-none transition-colors"
              style={{ color: 'var(--accent)' }}
            >
              <span>Manage Senders</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform flex-shrink-0" />
            </button>
          </div>
        </div>

        {/* Pillar 4: Encrypted Memory Vault */}
        <div className="clay-card p-5 sm:p-6 flex flex-col justify-between group hover:border-accent/40 transition-colors">
          <div>
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--bg-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
                  <HardDrive className="w-5 h-5" style={{ color: 'var(--text-primary)' }} />
                </div>
                <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Memory Vault</h3>
              </div>
              <span className="clay-badge clay-badge-emerald">AES-256</span>
            </div>

            <div className="space-y-2.5 text-xs">
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Active Threads</span>
                <span className="font-mono font-bold" style={{ color: 'var(--text-primary)' }}>
                  {summaryData?.conversations?.totalConversations ?? metrics.activeConversations}
                </span>
              </div>
              <div className="flex justify-between py-1.5 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>HMAC Identifiers</span>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>SHA-256</span>
              </div>
              <div className="flex justify-between py-1.5">
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Ephemeral Media</span>
                <span className="font-bold text-emerald" style={{ color: 'var(--emerald)' }}>Zero-Retention</span>
              </div>
            </div>
          </div>

          <div className="mt-5 pt-3 border-t border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => onSwitchTab('conversations')}
              className="w-full flex items-center justify-between text-xs font-bold text-accent group-hover:text-accent-hover outline-none focus:outline-none focus:ring-0 select-none transition-colors"
              style={{ color: 'var(--accent)' }}
            >
              <span>Inspect Memory Vault</span>
              <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform flex-shrink-0" />
            </button>
          </div>
        </div>

      </div>

      {/* Recent Activity Stream */}
      <div className="clay-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2.5">
            <Activity className="w-5 h-5 text-accent" style={{ color: 'var(--accent)' }} />
            <h3 className="text-sm sm:text-base font-bold" style={{ color: 'var(--text-primary)' }}>Recent Activity & Security Audit</h3>
          </div>
          <button
            type="button"
            onClick={() => onSwitchTab('telemetry')}
            className="text-xs font-bold text-accent group flex items-center gap-1.5 hover:text-accent-hover outline-none focus:outline-none focus:ring-0 select-none transition-colors"
            style={{ color: 'var(--accent)' }}
          >
            <span>System Audit Trail</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform flex-shrink-0" />
          </button>
        </div>

        {recentLogs.length === 0 ? (
          <p className="text-xs text-secondary py-6 text-center" style={{ color: 'var(--text-secondary)' }}>
            No recent activity recorded yet.
          </p>
        ) : (
          <div className="divide-y divide-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            {recentLogs.map((log, idx) => (
              <div key={idx} className="py-3 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="w-2 h-2 rounded-full bg-accent flex-shrink-0" style={{ backgroundColor: 'var(--accent)' }} />
                  <span className="font-mono font-semibold truncate" style={{ color: 'var(--text-primary)' }}>{log.action}</span>
                  {log.actor && (
                    <span className="text-secondary text-[11px]" style={{ color: 'var(--text-secondary)' }}>by {log.actor}</span>
                  )}
                </div>
                <div className="flex items-center gap-2 flex-shrink-0 text-secondary text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                  <Clock className="w-3.5 h-3.5" />
                  <span>{new Date(log.createdAt || log.created_at || Date.now()).toLocaleTimeString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
