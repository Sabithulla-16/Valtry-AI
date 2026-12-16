import React, { useState, useEffect } from 'react';
import { 
  Activity, 
  Clock, 
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  AlertOctagon,
  Flame,
  CheckCircle2,
  TrendingUp,
  Zap,
  WifiOff
} from 'lucide-react';
import { api } from '../../api';

export default function TelemetryTab({ healthData = {}, autoPauseInfo = {}, onShowToast }) {
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);

  const warmupDay = healthData.warmupDay || 1;
  const deliveryRate = healthData.deliveryRate !== undefined ? healthData.deliveryRate : 1.0;
  const disconnectRate = healthData.disconnectRate !== undefined ? healthData.disconnectRate : 0;
  const failedRate = healthData.failedRate !== undefined ? healthData.failedRate : 0;
  const isPaused = Boolean(autoPauseInfo.isPaused);

  // Rate cap calculation matching 7-day warmup config (Day 1=20, growthFactor=1.8)
  const getRateCap = (day) => {
    if (day <= 1) return '20 msgs / day';
    if (day === 2) return '36 msgs / day';
    if (day === 3) return '65 msgs / day';
    if (day === 4) return '117 msgs / day';
    if (day === 5) return '210 msgs / day';
    if (day === 6) return '378 msgs / day';
    return '1500 msgs / day (Normal)';
  };

  const loadLocalActivity = async () => {
    try {
      setLoading(true);
      const res = await api('/data/messages?limit=30');
      const msgs = (Array.isArray(res.data) ? res.data : []).slice().reverse().map((m) => ({
        id: m.id,
        chatHash: m.chat_hash,
        role: m.role,
        model: m.model,
        ts: m.ts
      }));
      setMessages(msgs);
    } catch (err) {
      console.warn('Could not load activity events:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLocalActivity();
  }, []);

  return (
    <div className="space-y-6">
      
      {/* Prominent Auto-Paused Banner if Critical Health Condition Triggered */}
      {isPaused && (
        <div className="clay-card p-5 sm:p-6 border-2 border-red-500 bg-red-500/10 text-red-500 shadow-lg">
          <div className="flex items-start gap-4">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0 bg-red-500/20 text-red-500">
              <AlertOctagon className="w-6 h-6 animate-pulse" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-base sm:text-lg text-red-500">
                  OUTBOUND MESSAGING AUTO-PAUSED
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-red-500 text-white font-mono text-[10px] font-bold uppercase">
                  Protective Lock
                </span>
              </div>
              <p className="text-xs sm:text-sm mt-1 font-medium leading-relaxed opacity-95">
                {autoPauseInfo.message || 'Critical health degradation or double-tick delivery collapse detected.'}
              </p>
              <p className="text-[11px] mt-2 font-mono opacity-80">
                Anti-ban protection has suspended outbound message dispatch to prevent automated carrier/Meta account banning. Reconnection throttling is active.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Anti-Ban Health & Warm-Up Panel Fed by Health Socket Event */}
      <div className="clay-card p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <ShieldCheck className="w-5 h-5 text-emerald" style={{ color: 'var(--emerald)' }} />
            <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>
              Anti-Ban & Warm-Up Health Monitor
            </h3>
          </div>
          <span className={`clay-badge ${isPaused ? 'clay-badge-danger' : 'clay-badge-emerald'}`}>
            {isPaused ? 'AUTO-PAUSED' : 'Operational'}
          </span>
        </div>

        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {/* Warm-Up Day */}
          <div className="p-4 rounded-2xl border border-subtle bg-surface" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div className="flex items-center justify-between text-xs text-secondary mb-1">
              <span>Warm-Up Progress</span>
              <Flame className="w-3.5 h-3.5 text-amber" />
            </div>
            <p className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              Day {warmupDay} <span className="text-xs text-secondary font-normal">/ 7</span>
            </p>
            <p className="text-[11px] text-tertiary mt-1">
              {warmupDay >= 7 ? 'Full Capacity Graduated' : '7-Day Ramp-Up Active'}
            </p>
          </div>

          {/* Current Rate Cap */}
          <div className="p-4 rounded-2xl border border-subtle bg-surface" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div className="flex items-center justify-between text-xs text-secondary mb-1">
              <span>Current Rate Cap</span>
              <TrendingUp className="w-3.5 h-3.5 text-accent" />
            </div>
            <p className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--accent)' }}>
              {getRateCap(warmupDay).split(' ')[0]} <span className="text-xs font-normal">msgs/day</span>
            </p>
            <p className="text-[11px] text-tertiary mt-1">
              Adaptive pacing limit
            </p>
          </div>

          {/* Delivery Rate */}
          <div className="p-4 rounded-2xl border border-subtle bg-surface" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div className="flex items-center justify-between text-xs text-secondary mb-1">
              <span>Delivery Rate</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald" />
            </div>
            <p className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: deliveryRate < 0.6 ? 'var(--rose)' : 'var(--emerald)' }}>
              {(deliveryRate * 100).toFixed(1)}%
            </p>
            <p className="text-[11px] text-tertiary mt-1">
              Double-tick ACK ratio
            </p>
          </div>

          {/* Disconnect Rate */}
          <div className="p-4 rounded-2xl border border-subtle bg-surface" style={{ backgroundColor: 'var(--bg-subtle)' }}>
            <div className="flex items-center justify-between text-xs text-secondary mb-1">
              <span>Disconnect Rate</span>
              <WifiOff className="w-3.5 h-3.5 text-secondary" />
            </div>
            <p className="text-xl sm:text-2xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
              {disconnectRate} <span className="text-xs font-normal">/ hr</span>
            </p>
            <p className="text-[11px] text-tertiary mt-1">
              Socket drops this hour
            </p>
          </div>
        </div>
      </div>

      {/* Local Blind Relay Event Stream */}
      <div className="clay-card p-6">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Activity className="w-4 h-4 text-accent" />
            <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Local Relay Event Stream</h3>
          </div>
          <button
            type="button"
            onClick={loadLocalActivity}
            disabled={loading}
            className="clay-btn-base btn-size-sm clay-btn-secondary text-xs flex items-center gap-1"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>

        {messages.length === 0 ? (
          <p className="text-xs text-secondary text-center py-8">
            No local relay activity recorded yet. Inbound and outbound turns will display here.
          </p>
        ) : (
          <div className="divide-y divide-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            {messages.map((m) => (
              <div key={m.id} className="py-2.5 flex items-center justify-between text-xs">
                <div className="flex items-center gap-2.5">
                  <span className={`w-2 h-2 rounded-full ${m.role === 'user' ? 'bg-accent' : 'bg-emerald'}`} />
                  <span className="font-bold">{m.role === 'user' ? 'Inbound WhatsApp Message' : 'Outbound AI Response'}</span>
                  <span className="font-mono text-[10px] text-secondary">({m.chatHash?.slice(0, 8)}...)</span>
                </div>
                <div className="flex items-center gap-3 text-secondary text-[11px]">
                  {m.model && <span className="font-mono text-[10px] bg-subtle px-1.5 py-0.5 rounded">{m.model}</span>}
                  <span>{new Date(m.ts).toLocaleTimeString()}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  );
}
