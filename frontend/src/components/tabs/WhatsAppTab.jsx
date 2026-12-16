import React, { useState, useEffect } from 'react';
import { 
  MessageSquare, 
  QrCode, 
  Power, 
  PowerOff, 
  Trash2, 
  ShieldCheck, 
  CheckCircle2, 
  RefreshCw,
  AlertTriangle,
  Flame
} from 'lucide-react';
import { api } from '../../api';
import { getSetting, setSetting } from '../../db';

export default function WhatsAppTab({ waStatus, qrData, onRefreshStatus, onShowToast, onConfirm }) {
  const [actionLoading, setActionLoading] = useState('');
  const [burnerAcknowledged, setBurnerAcknowledged] = useState(false);
  const [ackChecked, setAckChecked] = useState(false);

  useEffect(() => {
    let mounted = true;
    const checkAck = async () => {
      try {
        const acknowledged = await getSetting('burner_number_acknowledged', false);
        if (mounted) setBurnerAcknowledged(Boolean(acknowledged));
      } catch (err) {
        console.warn('Could not read burner acknowledgment setting:', err);
      }
    };
    checkAck();
    return () => { mounted = false; };
  }, []);

  const handleAcknowledge = async () => {
    if (!ackChecked) return;
    try {
      await setSetting('burner_number_acknowledged', true);
      setBurnerAcknowledged(true);
      onShowToast('Burner-number policy acknowledged. QR pairing unlocked.', 'info');
    } catch (err) {
      onShowToast(err.message || 'Failed to save acknowledgment', 'error');
    }
  };

  const handleConnect = async () => {
    try {
      setActionLoading('connect');
      await api('/whatsapp/connect', { method: 'POST' });
      onShowToast('WhatsApp connection initiated', 'success');
      setTimeout(onRefreshStatus, 1500);
    } catch (err) {
      onShowToast(err.message || 'Failed to connect', 'error');
    } finally {
      setActionLoading('');
    }
  };

  const handleDisconnect = async () => {
    try {
      setActionLoading('disconnect');
      await api('/whatsapp/disconnect', { method: 'POST' });
      onShowToast('WhatsApp socket disconnected', 'success');
      setTimeout(onRefreshStatus, 1000);
    } catch (err) {
      onShowToast(err.message || 'Failed to disconnect', 'error');
    } finally {
      setActionLoading('');
    }
  };

  const handleLogout = () => {
    const executeLogout = async () => {
      try {
        setActionLoading('logout');
        await api('/whatsapp/logout', { method: 'POST' });
        onShowToast('Session unlinked and credentials cleared', 'success');
        setTimeout(onRefreshStatus, 1500);
      } catch (err) {
        onShowToast(err.message || 'Failed to unlink session', 'error');
      } finally {
        setActionLoading('');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Unlink WhatsApp Session',
        message: 'Are you sure you want to unlink WhatsApp and delete session credentials? You will need to scan a new QR code to reconnect.',
        confirmText: 'Unlink & Reset',
        danger: true,
        icon: 'unlink',
        onConfirm: executeLogout
      });
    } else {
      executeLogout();
    }
  };

  const isConnected = waStatus?.status === 'CONNECTED';
  const isConnecting = waStatus?.status === 'CONNECTING';

  return (
    <div className="space-y-6">
      
      {/* Top Status & Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Connection Details Card (7 Cols) */}
        <div className="lg:col-span-7 clay-card p-6 sm:p-7 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between mb-5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl flex items-center justify-center" style={{ backgroundColor: 'var(--emerald-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
                  <MessageSquare className="w-5 h-5 text-emerald" style={{ color: 'var(--emerald)' }} />
                </div>
                <h3 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Connection Details</h3>
              </div>
              <span className={`clay-badge ${isConnected ? 'clay-badge-emerald' : isConnecting ? 'clay-badge-amber' : 'clay-badge-neutral'}`}>
                {waStatus?.status || 'DISCONNECTED'}
              </span>
            </div>

            <div className="space-y-3 text-xs sm:text-sm">
              <div className="flex justify-between py-2 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Status</span>
                <span className="font-semibold" style={{ color: isConnected ? 'var(--emerald)' : 'var(--text-primary)' }}>
                  {isConnected ? 'Active & Authenticated' : isConnecting ? 'Connecting / Awaiting QR' : 'Disconnected'}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Connected At</span>
                <span className="font-mono text-xs" style={{ color: 'var(--text-primary)' }}>
                  {waStatus?.connectedAt ? new Date(waStatus.connectedAt).toLocaleString() : 'Not connected yet'}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Linked Phone</span>
                <span className="font-mono font-bold" style={{ color: 'var(--text-primary)' }}>
                  {waStatus?.account?.phone || 'None'}
                </span>
              </div>
              <div className="flex justify-between py-2 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Device / Account</span>
                <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
                  {waStatus?.account?.name || 'Valtry Assistant'}
                </span>
              </div>
              <div className="flex justify-between py-2">
                <span className="text-secondary" style={{ color: 'var(--text-secondary)' }}>Account JID</span>
                <span className="font-mono text-xs text-secondary truncate max-w-[200px]" style={{ color: 'var(--text-secondary)' }}>
                  {waStatus?.account?.jid || 'None'}
                </span>
              </div>
            </div>
          </div>

          {/* Action Buttons with Standardized Heights & Tactile Hover */}
          <div className="mt-6 pt-5 border-t border-subtle grid grid-cols-1 sm:grid-cols-3 gap-3" style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={handleConnect}
              disabled={actionLoading === 'connect' || isConnected}
              className="clay-btn-base btn-size-md clay-btn-primary text-xs"
            >
              <Power className={`w-4 h-4 ${actionLoading === 'connect' ? 'animate-spin' : ''}`} />
              Connect Socket
            </button>
            <button
              type="button"
              onClick={handleDisconnect}
              disabled={actionLoading === 'disconnect' || !isConnected}
              className="clay-btn-base btn-size-md clay-btn-secondary text-xs"
            >
              <PowerOff className={`w-4 h-4 ${actionLoading === 'disconnect' ? 'animate-spin' : ''}`} />
              Disconnect
            </button>
            <button
              type="button"
              onClick={handleLogout}
              disabled={actionLoading === 'logout'}
              className="clay-btn-base btn-size-md clay-btn-danger text-xs"
            >
              <Trash2 className="w-4 h-4" />
              Unlink & Reset
            </button>
          </div>
        </div>

        {/* QR Pairing Panel (5 Cols) */}
        <div className="lg:col-span-5 clay-card p-6 sm:p-7 flex flex-col items-center justify-center text-center min-h-[360px]">
          {isConnected ? (
            <div className="space-y-4">
              <div className="w-20 h-20 rounded-3xl flex items-center justify-center mx-auto" 
                   style={{ 
                     backgroundColor: 'var(--emerald-subtle)', 
                     boxShadow: 'var(--clay-shadow-button)' 
                   }}>
                <CheckCircle2 className="w-10 h-10" style={{ color: 'var(--emerald)' }} />
              </div>
              <div>
                <h4 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Device Authenticated</h4>
                <p className="text-xs text-secondary max-w-xs mx-auto mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Your phone is actively linked. You can message yourself or authorized contacts to test Valtry AI.
                </p>
              </div>
              <div className="inline-block px-4 py-1.5 rounded-full border border-subtle text-xs font-mono font-bold" 
                   style={{ 
                     backgroundColor: 'var(--bg-subtle)', 
                     borderColor: 'var(--border-subtle)',
                     boxShadow: 'var(--clay-shadow-inset)'
                   }}>
                {waStatus?.account?.phone || 'Linked & Online'}
              </div>
            </div>
          ) : !burnerAcknowledged ? (
            <div className="space-y-4 py-3 text-left">
              <div className="flex items-center gap-2.5 pb-2 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
                <div className="w-9 h-9 rounded-xl flex items-center justify-center flex-shrink-0 bg-amber-500/10 text-amber">
                  <Flame className="w-5 h-5 text-amber" />
                </div>
                <div>
                  <h4 className="text-sm font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
                    Burner Number Policy & Risk Notice
                  </h4>
                  <p className="text-[11px] text-secondary" style={{ color: 'var(--text-secondary)' }}>
                    Mandatory acknowledgment required before pairing QR is unlocked
                  </p>
                </div>
              </div>

              <p className="text-xs text-secondary leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Valtry operates as a self-hosted blind relay connecting through an unofficial WhatsApp protocol implementation (Baileys). Meta continuously monitors and restricts numbers exhibiting automated patterns.
              </p>

              {/* Exact user requirement statement checkbox */}
              <label className="flex items-start gap-3 p-3.5 rounded-xl border border-amber/30 bg-amber-500/10 cursor-pointer">
                <input
                  type="checkbox"
                  checked={ackChecked}
                  onChange={(e) => setAckChecked(e.target.checked)}
                  className="mt-0.5 w-4 h-4 rounded text-accent cursor-pointer flex-shrink-0"
                />
                <span className="text-xs font-semibold leading-relaxed" style={{ color: 'var(--text-primary)' }}>
                  I understand this app connects via an unofficial WhatsApp client, that my number could be restricted or banned by WhatsApp at any time, and that I should only connect a number I am willing to lose.
                </span>
              </label>

              <button
                type="button"
                disabled={!ackChecked}
                onClick={handleAcknowledge}
                className="clay-btn-base btn-size-md clay-btn-primary text-xs w-full disabled:opacity-40 disabled:cursor-not-allowed font-bold"
              >
                Acknowledge & Unlock QR Pairing
              </button>
            </div>
          ) : qrData?.dataUrl ? (
            <div className="space-y-4">
              <h4 className="text-sm sm:text-base font-bold" style={{ color: 'var(--text-primary)' }}>Pair with WhatsApp</h4>
              <p className="text-xs text-secondary max-w-xs mx-auto" style={{ color: 'var(--text-secondary)' }}>
                Open WhatsApp on phone &rarr; Settings &rarr; Linked Devices &rarr; Link a Device:
              </p>
              <div className="p-3.5 bg-white rounded-2xl inline-block" style={{ boxShadow: 'var(--clay-shadow-card)' }}>
                <img src={qrData.dataUrl} alt="WhatsApp QR Code" className="w-56 h-56 object-contain rounded-xl" />
              </div>
              <p className="text-[11px] text-secondary flex items-center justify-center gap-1.5 font-medium">
                <span className="w-2 h-2 rounded-full bg-amber animate-pulse" style={{ backgroundColor: 'var(--amber)' }} />
                Awaiting scan... QR code refreshes automatically.
              </p>
            </div>
          ) : (
            <div className="space-y-4 py-8">
              <div className="w-16 h-16 rounded-3xl flex items-center justify-center mx-auto" 
                   style={{ 
                     backgroundColor: 'var(--bg-subtle)', 
                     boxShadow: 'var(--clay-shadow-button)' 
                   }}>
                <QrCode className="w-8 h-8 text-secondary" style={{ color: 'var(--text-secondary)' }} />
              </div>
              <div>
                <h4 className="text-sm sm:text-base font-bold" style={{ color: 'var(--text-primary)' }}>No QR Code Pending</h4>
                <p className="text-xs text-secondary max-w-xs mx-auto mt-1" style={{ color: 'var(--text-secondary)' }}>
                  Click &ldquo;Connect Socket&rdquo; to generate a new QR pairing code if your device is unlinked.
                </p>
              </div>
              <button
                type="button"
                onClick={handleConnect}
                disabled={actionLoading === 'connect'}
                className="clay-btn-base btn-size-md clay-btn-primary text-xs"
              >
                Start Pairing
              </button>
            </div>
          )}
        </div>

      </div>

      {/* Safety Protocol Banner */}
      <div className="clay-card p-6 border-l-4" style={{ borderLeftColor: 'var(--accent)' }}>
        <div className="flex items-start gap-3.5">
          <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" 
               style={{ backgroundColor: 'var(--accent-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
            <ShieldCheck className="w-5 h-5 text-accent" style={{ color: 'var(--accent)' }} />
          </div>
          <div className="text-xs space-y-1.5">
            <h4 className="font-bold text-sm sm:text-base" style={{ color: 'var(--text-primary)' }}>Multi-Device Safety & Self-Chat Admin Commands</h4>
            <p className="text-secondary leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Valtry runs via Baileys multi-device protocol. In your linked phone&apos;s &ldquo;Message yourself&rdquo; chat, you can send diagnostic commands at any time:
            </p>
            <div className="flex flex-wrap gap-2 pt-1 font-mono text-xs">
              <span className="px-3 py-1 rounded-xl border border-subtle bg-subtle" style={{ boxShadow: 'var(--clay-shadow-inset)' }}>!status</span>
              <span className="px-3 py-1 rounded-xl border border-subtle bg-subtle" style={{ boxShadow: 'var(--clay-shadow-inset)' }}>!models</span>
              <span className="px-3 py-1 rounded-xl border border-subtle bg-subtle" style={{ boxShadow: 'var(--clay-shadow-inset)' }}>!reset</span>
              <span className="px-3 py-1 rounded-xl border border-subtle bg-subtle" style={{ boxShadow: 'var(--clay-shadow-inset)' }}>!help</span>
            </div>
          </div>
        </div>
      </div>

    </div>
  );
}
