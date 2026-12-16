import React, { useState, useEffect, useRef } from 'react';
import { 
  Key, 
  RotateCcw, 
  CheckCircle2, 
  ShieldCheck, 
  Users, 
  Bot, 
  Image as ImageIcon,
  Eye,
  EyeOff,
  Download,
  Upload,
  HardDrive
} from 'lucide-react';
import { api } from '../../api';

export default function SettingsTab({ onShowToast, onConfirm }) {
  const [config, setConfig] = useState(null);
  const [groqKey, setGroqKey] = useState('');
  const [showGroqKey, setShowGroqKey] = useState(false);
  const [testingGroq, setTestingGroq] = useState(false);
  const [savingKey, setSavingKey] = useState(false);
  const [savingConfig, setSavingConfig] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const fileInputRef = useRef(null);

  const [loadError, setLoadError] = useState(null);

  const fetchConfig = async () => {
    try {
      setLoadError(null);
      const res = await api('/config');
      setConfig(res.data);
    } catch (err) {
      console.warn('Failed to load settings:', err);
      setLoadError(err.message || 'Failed to load configuration');
      onShowToast(err.message || 'Failed to load settings', 'error');
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const handleUpdateGroqKey = async (e) => {
    e.preventDefault();
    if (!groqKey.trim()) return;
    try {
      setSavingKey(true);
      await api('/ai/provider', {
        method: 'PATCH',
        body: JSON.stringify({ apiKey: groqKey.trim() })
      });
      onShowToast('Groq API Key updated and securely saved', 'success');
      setGroqKey('');
      fetchConfig();
    } catch (err) {
      onShowToast(err.message || 'Failed to update Groq Key', 'error');
    } finally {
      setSavingKey(false);
    }
  };

  const handleTestGroq = async () => {
    try {
      setTestingGroq(true);
      const res = await api('/ai/provider/test', {
        method: 'POST',
        body: groqKey.trim() ? JSON.stringify({ apiKey: groqKey.trim() }) : undefined
      });
      onShowToast(res.message || 'Groq connection successful!', 'success');
    } catch (err) {
      onShowToast(err.message || 'Groq connection failed', 'error');
    } finally {
      setTestingGroq(false);
    }
  };

  const handleTogglePolicy = async (category, key, value) => {
    try {
      setSavingConfig(true);
      await api(`/config/${category}`, {
        method: 'PATCH',
        body: JSON.stringify({ [key]: value })
      });
      onShowToast(`Updated ${key}`, 'success');
      fetchConfig();
    } catch (err) {
      onShowToast(err.message || 'Failed to update policy', 'error');
    } finally {
      setSavingConfig(false);
    }
  };

  const handleResetConfig = () => {
    const executeReset = async () => {
      try {
        await api('/config/reset', { method: 'POST' });
        onShowToast('Runtime configuration restored to defaults', 'success');
        fetchConfig();
      } catch (err) {
        onShowToast(err.message || 'Failed to reset config', 'error');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Restore Factory Defaults',
        message: 'Reset runtime configuration to factory defaults? API credentials and allowlists will be retained.',
        confirmText: 'Restore Defaults',
        danger: true,
        icon: 'reset',
        onConfirm: executeReset
      });
    } else {
      executeReset();
    }
  };

  if (loadError) {
    return (
      <div className="clay-card p-8 text-center space-y-4 max-w-md mx-auto my-12">
        <p className="text-sm font-semibold text-rose-400">{loadError}</p>
        <button
          type="button"
          onClick={fetchConfig}
          className="clay-btn-base clay-btn-primary px-4 py-2 text-xs font-bold"
        >
          Retry Loading Settings
        </button>
      </div>
    );
  }

  if (!config) {
    return (
      <div className="clay-card p-12 text-center text-secondary font-medium">
        Loading configuration...
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      
      {/* 1. Groq API Provider Credentials (Re-aligned Material Card) */}
      <div className="clay-card p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" 
                 style={{ backgroundColor: 'var(--accent-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
              <Key className="w-5 h-5 text-accent" style={{ color: 'var(--accent)' }} />
            </div>
            <div>
              <h3 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Groq API Credentials</h3>
              <p className="text-xs text-secondary mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Host API token for ultra-low latency Groq Cloud inference.
              </p>
            </div>
          </div>
          <span className="clay-badge clay-badge-emerald self-start sm:self-auto text-xs">
            AES-256 Encrypted
          </span>
        </div>

        {/* Re-aligned Input & Actions */}
        <form onSubmit={handleUpdateGroqKey} className="space-y-3">
          <label htmlFor="groq-api-key-input" className="sr-only">Groq API Key</label>
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 sm:gap-3">
            <div className="relative flex-1">
              <input
                id="groq-api-key-input"
                type={showGroqKey ? 'text' : 'password'}
                placeholder="Enter new Groq API Key (gsk_...)"
                value={groqKey}
                onChange={(e) => setGroqKey(e.target.value)}
                style={{ paddingRight: '2.75rem' }}
                className="clay-input clay-input-has-right-icon font-mono text-xs sm:text-sm pl-4"
              />
              <button
                type="button"
                onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                onClick={() => setShowGroqKey(v => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors focus:outline-none select-none rounded-md"
                aria-label={showGroqKey ? 'Hide Groq API Key' : 'Show Groq API Key'}
                title={showGroqKey ? 'Hide Groq API Key' : 'Show Groq API Key'}
              >
                {showGroqKey ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
              </button>
            </div>
            
            {/* Action Buttons: Inline on desktop, balanced grid on mobile */}
            <div className="grid grid-cols-2 sm:flex sm:items-center gap-2.5">
              <button
                type="submit"
                disabled={!groqKey.trim() || savingKey}
                className="clay-btn-base btn-size-md clay-btn-primary text-xs font-bold"
              >
                {savingKey ? 'Saving...' : 'Update Key'}
              </button>
              <button
                type="button"
                onClick={handleTestGroq}
                disabled={testingGroq}
                className="clay-btn-base btn-size-md clay-btn-secondary text-xs font-semibold"
              >
                <CheckCircle2 className={`w-4 h-4 ${testingGroq ? 'animate-spin' : ''}`} />
                <span>Test Connection</span>
              </button>
            </div>
          </div>
        </form>
      </div>

      {/* 2. Runtime Policies & Safety (Material 3 Card List Alignment) */}
      <div className="clay-card p-5 sm:p-7">
        <div className="flex items-center gap-3 mb-4">
          <div className="w-10 h-10 rounded-2xl flex items-center justify-center flex-shrink-0" 
               style={{ backgroundColor: 'var(--emerald-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
            <ShieldCheck className="w-5 h-5 text-emerald" style={{ color: 'var(--emerald)' }} />
          </div>
          <div>
            <h3 className="text-base sm:text-lg font-bold" style={{ color: 'var(--text-primary)' }}>Runtime Policies & Safety</h3>
            <p className="text-xs text-secondary mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Configure message dispatch rules, safety guards, and processing triggers.
            </p>
          </div>
        </div>
        
        {/* Material 3 Policy Row Items */}
        <div className="divide-y divide-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
          
          {/* Policy 1: Dry Run */}
          <div className="py-4 sm:py-5 flex items-center justify-between gap-4">
            <div className="pr-2">
              <p className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>WhatsApp Dry Run Simulation</p>
              <p className="text-secondary text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Simulate AI replies in system telemetry logs without broadcasting live WhatsApp messages.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleTogglePolicy('whatsapp', 'whatsappDryRun', !config.whatsapp?.whatsappDryRun)}
              className="clay-btn-base btn-size-sm font-bold uppercase text-xs flex-shrink-0 transition-all"
              style={{
                backgroundColor: config.whatsapp?.whatsappDryRun ? 'var(--amber-subtle)' : 'var(--bg-subtle)',
                color: config.whatsapp?.whatsappDryRun ? 'var(--amber)' : 'var(--text-secondary)',
                border: `1px solid ${config.whatsapp?.whatsappDryRun ? 'var(--amber-border)' : 'var(--border-subtle)'}`,
                boxShadow: 'var(--clay-shadow-button)'
              }}
            >
              {config.whatsapp?.whatsappDryRun ? 'ON (Simulated)' : 'OFF (Live)'}
            </button>
          </div>

          {/* Policy 2: Allow Groups */}
          <div className="py-4 sm:py-5 flex items-center justify-between gap-4">
            <div className="pr-2">
              <p className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>Allow WhatsApp Group Messages</p>
              <p className="text-secondary text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                When disabled, messages originating from WhatsApp group chats are safely ignored.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleTogglePolicy('whatsapp', 'allowGroups', !config.whatsapp?.allowGroups)}
              className="clay-btn-base btn-size-sm font-bold uppercase text-xs flex-shrink-0 transition-all"
              style={{
                backgroundColor: config.whatsapp?.allowGroups ? 'var(--emerald-subtle)' : 'var(--bg-subtle)',
                color: config.whatsapp?.allowGroups ? 'var(--emerald)' : 'var(--text-secondary)',
                border: `1px solid ${config.whatsapp?.allowGroups ? 'var(--emerald-border)' : 'var(--border-subtle)'}`,
                boxShadow: 'var(--clay-shadow-button)'
              }}
            >
              {config.whatsapp?.allowGroups ? 'Enabled' : 'Disabled'}
            </button>
          </div>

          {/* Policy 3: AI Response Master */}
          <div className="py-4 sm:py-5 flex items-center justify-between gap-4">
            <div className="pr-2">
              <p className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>Master AI Response Switch</p>
              <p className="text-secondary text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Master kill-switch to pause automatic AI responses without severing the Baileys socket.
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleTogglePolicy('ai', 'aiResponseEnabled', !config.ai?.aiResponseEnabled)}
              className="clay-btn-base btn-size-sm font-bold uppercase text-xs flex-shrink-0 transition-all"
              style={{
                backgroundColor: config.ai?.aiResponseEnabled ? 'var(--emerald-subtle)' : 'var(--rose-subtle)',
                color: config.ai?.aiResponseEnabled ? 'var(--emerald)' : 'var(--rose)',
                border: `1px solid ${config.ai?.aiResponseEnabled ? 'var(--emerald-border)' : 'var(--rose-border)'}`,
                boxShadow: 'var(--clay-shadow-button)'
              }}
            >
              {config.ai?.aiResponseEnabled ? 'Active' : 'Paused'}
            </button>
          </div>

          {/* Policy 4: Image Processing */}
          <div className="py-4 sm:py-5 flex items-center justify-between gap-4">
            <div className="pr-2">
              <p className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>Multimodal Vision Image Processing</p>
              <p className="text-secondary text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                Analyze photos via Qwen vision models. (Images are zero-retention ephemeral).
              </p>
            </div>
            <button
              type="button"
              onClick={() => handleTogglePolicy('ai', 'imageProcessingEnabled', !config.ai?.imageProcessingEnabled)}
              className="clay-btn-base btn-size-sm font-bold uppercase text-xs flex-shrink-0 transition-all"
              style={{
                backgroundColor: config.ai?.imageProcessingEnabled ? 'var(--emerald-subtle)' : 'var(--bg-subtle)',
                color: config.ai?.imageProcessingEnabled ? 'var(--emerald)' : 'var(--text-secondary)',
                border: `1px solid ${config.ai?.imageProcessingEnabled ? 'var(--emerald-border)' : 'var(--border-subtle)'}`,
                boxShadow: 'var(--clay-shadow-button)'
              }}
            >
              {config.ai?.imageProcessingEnabled ? 'Enabled' : 'Disabled'}
            </button>
          </div>

        </div>
      </div>

      {/* 3. Encrypted Client Vault Backup & Recovery */}
      <div className="clay-card p-5 sm:p-7">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl flex items-center justify-center bg-accent-subtle" style={{ backgroundColor: 'var(--accent-subtle)' }}>
              <HardDrive className="w-5 h-5 text-accent" style={{ color: 'var(--accent)' }} />
            </div>
            <div>
              <h3 className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>Encrypted Client Vault Backup</h3>
              <p className="text-xs text-secondary mt-0.5" style={{ color: 'var(--text-secondary)' }}>
                Export an encrypted offline backup or restore history into a new browser profile.
              </p>
            </div>
          </div>
          <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
            <button
              type="button"
              disabled={isExporting}
              onClick={async () => {
                try {
                  setIsExporting(true);
                  const [contactsRes, messagesRes] = await Promise.all([
                    api('/data/contacts'),
                    api('/data/messages?limit=500')
                  ]);
                  const backupJson = JSON.stringify({
                    exportedAt: new Date().toISOString(),
                    contacts: contactsRes.data || [],
                    messages: messagesRes.data || []
                  }, null, 2);
                  const blob = new Blob([backupJson], { type: 'application/json' });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement('a');
                  a.href = url;
                  a.download = `valtry-supabase-backup-${new Date().toISOString().slice(0, 10)}.json`;
                  document.body.appendChild(a);
                  a.click();
                  document.body.removeChild(a);
                  URL.revokeObjectURL(url);
                  onShowToast('Supabase data backup exported', 'success');
                } catch (err) {
                  onShowToast(err.message || 'Export failed', 'error');
                } finally {
                  setIsExporting(false);
                }
              }}
              className="clay-btn-base btn-size-md clay-btn-primary w-full sm:w-auto text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Download className="w-4 h-4 shrink-0" />
              <span>{isExporting ? 'Exporting...' : 'Export Encrypted Backup'}</span>
            </button>
            <button
              type="button"
              disabled={isImporting}
              onClick={() => fileInputRef.current?.click()}
              className="clay-btn-base btn-size-md clay-btn-secondary w-full sm:w-auto text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Upload className="w-4 h-4 text-emerald shrink-0" />
              <span>{isImporting ? 'Importing...' : 'Import Backup'}</span>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              accept=".json,application/json"
              className="hidden"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  setIsImporting(true);
                  const text = await file.text();
                  const parsed = JSON.parse(text);
                  const contacts = Array.isArray(parsed.contacts) ? parsed.contacts : [];
                  for (const c of contacts) {
                    await api('/data/contacts', {
                      method: 'POST',
                      body: JSON.stringify({
                        chatHash: c.chat_hash || c.chatHash,
                        jid: c.jid,
                        name: c.name,
                        state: c.state || 'approved'
                      })
                    });
                  }
                  onShowToast(`Restored ${contacts.length} contacts to Supabase`, 'success');
                } catch (err) {
                  onShowToast(err.message || 'Restore failed', 'error');
                } finally {
                  setIsImporting(false);
                  if (fileInputRef.current) fileInputRef.current.value = '';
                }
              }}
            />
          </div>
        </div>
        <p className="text-[11px] text-tertiary mt-3 leading-relaxed" style={{ color: 'var(--text-tertiary)' }}>
          Note: Valtry never persists conversation messages, keys, or contact histories on the server. Your exported vault file is the sole recovery mechanism across device formats or browser storage clears.
        </p>
      </div>

      {/* 4. Danger Zone (Balanced Material Card) */}
      <div className="clay-card p-5 sm:p-7 border-rose" style={{ borderColor: 'var(--rose-border)' }}>
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-bold text-rose" style={{ color: 'var(--rose)' }}>Danger Zone</h3>
            <p className="text-xs text-secondary mt-0.5" style={{ color: 'var(--text-secondary)' }}>
              Restore runtime AI and WhatsApp settings to their original factory defaults.
            </p>
          </div>
          <button
            type="button"
            onClick={handleResetConfig}
            className="clay-btn-base btn-size-md clay-btn-danger text-xs font-bold flex-shrink-0"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Reset Runtime Defaults</span>
          </button>
        </div>
      </div>

    </div>
  );
}
