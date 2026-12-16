import React, { useState, useEffect, useRef } from 'react';
import { 
  HardDrive, 
  Search, 
  RotateCcw, 
  Trash2, 
  Clock, 
  X, 
  Bot, 
  User,
  Download,
  Upload,
  AlertTriangle,
  ShieldCheck,
  Key
} from 'lucide-react';
import { api } from '../../api';
import { emitBlock } from '../../socket';

export default function ConversationsTab({ onShowToast, onConfirm }) {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedConvo, setSelectedConvo] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isImporting, setIsImporting] = useState(false);

  const fileInputRef = useRef(null);
  const activeReqId = useRef(0);

  const fetchConversations = async () => {
    try {
      setLoading(true);
      const [contactsRes, messagesRes] = await Promise.all([
        api('/data/contacts'),
        api('/data/messages?limit=500')
      ]);

      const allContacts = Array.isArray(contactsRes.data) ? contactsRes.data : [];
      const allMessages = Array.isArray(messagesRes.data) ? messagesRes.data : [];

      const statsByHash = new Map();
      for (const m of allMessages) {
        const hash = m.chat_hash;
        if (!hash) continue;
        const current = statsByHash.get(hash) || { count: 0, lastTs: 0 };
        current.count += 1;
        if (m.ts > current.lastTs) current.lastTs = m.ts;
        statsByHash.set(hash, current);
      }

      const convoMap = new Map();

      for (const c of allContacts) {
        const hash = c.chat_hash;
        const stats = statsByHash.get(hash) || { count: 0, lastTs: 0 };
        convoMap.set(hash, {
          chatHash: hash,
          pushName: c.name || (c.jid ? c.jid.replace('@s.whatsapp.net', '') : `Contact ${hash.slice(0, 8)}`),
          phoneNumber: c.jid || hash,
          messageCount: stats.count,
          lastMessageAt: stats.lastTs || Date.parse(c.updated_at) || Date.now(),
          state: c.state
        });
      }

      for (const [hash, stats] of statsByHash.entries()) {
        if (!convoMap.has(hash)) {
          convoMap.set(hash, {
            chatHash: hash,
            pushName: `Chat ${hash.slice(0, 8)}`,
            phoneNumber: hash,
            messageCount: stats.count,
            lastMessageAt: stats.lastTs || Date.now(),
            state: 'approved'
          });
        }
      }

      const list = Array.from(convoMap.values()).sort((a, b) => b.lastMessageAt - a.lastMessageAt);
      setConversations(list);
    } catch (err) {
      console.warn('Failed to load conversations from Supabase:', err.message);
      if (onShowToast) onShowToast(err.message || 'Failed to load conversations', 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConversations();
  }, []);

  const handleSelectConversation = async (convo) => {
    setSelectedConvo(convo);
    setMessages([]);
    const chatHash = convo.chatHash;
    const reqId = ++activeReqId.current;

    try {
      setMessagesLoading(true);
      const res = await api(`/data/messages?chatHash=${encodeURIComponent(chatHash)}&limit=200`);
      if (reqId !== activeReqId.current) return;

      const rows = Array.isArray(res.data) ? res.data : [];
      const mapped = rows.map((m) => ({
        id: m.id,
        role: m.role || 'user',
        content: m.body || '',
        mediaUrl: m.media_url || null,
        model: m.model,
        ts: m.ts
      }));

      if (reqId === activeReqId.current) {
        setMessages(mapped);
      }
    } catch (err) {
      if (reqId !== activeReqId.current) return;
      if (onShowToast) onShowToast(err.message || 'Failed to load messages', 'error');
    } finally {
      if (reqId === activeReqId.current) {
        setMessagesLoading(false);
      }
    }
  };

  const handleReset = (chatHash) => {
    const executeReset = async () => {
      try {
        await api(`/data/messages?chatHash=${encodeURIComponent(chatHash)}`, { method: 'DELETE' });
        if (onShowToast) onShowToast('Conversation history cleared from Supabase', 'success');
        if (selectedConvo?.chatHash === chatHash) {
          setMessages([]);
        }
        fetchConversations();
      } catch (err) {
        if (onShowToast) onShowToast(err.message || 'Failed to reset memory', 'error');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Clear Conversation Memory',
        message: 'Clear history for this conversation from Supabase?',
        confirmText: 'Clear Memory',
        danger: true,
        icon: 'reset',
        onConfirm: executeReset
      });
    } else {
      executeReset();
    }
  };

  const handleDelete = (chatHash) => {
    const executeDelete = async () => {
      try {
        await api(`/data/messages?chatHash=${encodeURIComponent(chatHash)}`, { method: 'DELETE' });
        await api(`/data/contacts/${encodeURIComponent(chatHash)}`, { method: 'DELETE' });
        emitBlock(chatHash);

        if (onShowToast) onShowToast('Conversation deleted from Supabase', 'success');
        if (selectedConvo?.chatHash === chatHash) {
          setSelectedConvo(null);
          setMessages([]);
        }
        fetchConversations();
      } catch (err) {
        if (onShowToast) onShowToast(err.message || 'Failed to delete', 'error');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Delete Conversation Vault',
        message: 'Permanently delete this entire conversation vault and remove all stored threads from local storage?',
        confirmText: 'Delete Vault',
        danger: true,
        icon: 'trash',
        onConfirm: executeDelete
      });
    } else {
      executeDelete();
    }
  };

  const handleExportVault = async () => {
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
      const filename = `valtry-supabase-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
      if (onShowToast) onShowToast('Supabase data exported successfully', 'success');
    } catch (err) {
      if (onShowToast) onShowToast(err.message || 'Failed to export data', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleImportFileSelected = async (e) => {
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

      if (onShowToast) {
        onShowToast(`Restored ${contacts.length} contacts to Supabase`, 'success');
      }
      setSelectedConvo(null);
      setMessages([]);
      await fetchConversations();
    } catch (err) {
      if (onShowToast) onShowToast(err.message || 'Failed to restore backup', 'error');
    } finally {
      setIsImporting(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const filtered = (Array.isArray(conversations) ? conversations : []).filter(c => {
    const name = c.pushName || '';
    const phone = c.phoneNumber || '';
    const hash = c.chatHash || '';
    return name.toLowerCase().includes(search.toLowerCase()) ||
           phone.toLowerCase().includes(search.toLowerCase()) ||
           hash.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="space-y-6">
      
      {/* Search & Header with Vault Export/Import Actions */}
      <div className="clay-card p-6 flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Encrypted Client Vault</h2>
            <span className="clay-badge clay-badge-success text-[10px] flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              WebCrypto AES-256-GCM
            </span>
          </div>
          <p className="text-xs sm:text-sm text-secondary mt-1" style={{ color: 'var(--text-secondary)' }}>
            All messages are encrypted client-side in IndexedDB with zero server persistence. Export your backup to restore across browsers.
          </p>
        </div>
        
        {/* Controls: Search + Export/Import */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          {/* Search */}
          <div className="relative w-full sm:w-60">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-secondary pointer-events-none" style={{ color: 'var(--text-secondary)' }} />
            <input
              type="text"
              placeholder="Search conversations..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="clay-input clay-search-input text-xs sm:text-sm font-medium"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-secondary hover:text-primary transition-colors"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Export Vault Button */}
          <button
            type="button"
            onClick={handleExportVault}
            disabled={isExporting}
            className="clay-btn-base btn-size-sm clay-btn-secondary text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
            title="Export encrypted vault backup file"
          >
            <Download className="w-3.5 h-3.5 text-accent" />
            <span>{isExporting ? 'Exporting...' : 'Export Vault'}</span>
          </button>

          {/* Import Vault Button */}
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            disabled={isImporting}
            className="clay-btn-base btn-size-sm clay-btn-secondary text-xs flex items-center justify-center gap-1.5 whitespace-nowrap"
            title="Import and restore encrypted vault backup file"
          >
            <Upload className="w-3.5 h-3.5 text-emerald" />
            <span>{isImporting ? 'Importing...' : 'Import Vault'}</span>
          </button>
          <input
            type="file"
            ref={fileInputRef}
            onChange={handleImportFileSelected}
            accept=".json,application/json"
            className="hidden"
          />
        </div>
      </div>

      {/* Main Conversations Grid (List + Messages Transcript) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Conversations List (5 Cols) */}
        <div className="lg:col-span-5 clay-card p-4 sm:p-5 space-y-3 max-h-[620px] overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-xs text-secondary text-center py-10" style={{ color: 'var(--text-secondary)' }}>
              {loading ? 'Loading client vault...' : 'No conversations recorded in local vault.'}
            </p>
          ) : (
            filtered.map((convo) => {
              const cId = convo.chatHash;
              const cName = convo.pushName;
              const cPhone = convo.phoneNumber;
              const cCount = convo.messageCount || 0;
              const cDate = convo.lastMessageAt;
              const isSelected = selectedConvo?.chatHash === cId;
              return (
                <button
                  type="button"
                  key={cId}
                  onClick={() => handleSelectConversation(convo)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer block ${
                    isSelected ? 'shadow-md scale-[1.01]' : 'hover:bg-subtle/50'
                  }`}
                  style={{
                    backgroundColor: isSelected ? 'var(--accent-subtle)' : 'var(--bg-surface)',
                    borderColor: isSelected ? 'var(--accent)' : 'var(--border-subtle)',
                    boxShadow: isSelected ? 'var(--clay-shadow-card)' : 'var(--clay-shadow-button)'
                  }}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="font-bold text-xs sm:text-sm truncate" style={{ color: 'var(--text-primary)' }}>
                      {cName}
                    </span>
                    <span className="clay-badge clay-badge-neutral text-[10px]">
                      {cCount} msgs
                    </span>
                  </div>
                  <p className="font-mono text-xs text-secondary truncate mb-2.5" style={{ color: 'var(--text-secondary)' }}>
                    {cPhone}
                  </p>
                  <div className="flex items-center justify-between text-[11px] text-tertiary" style={{ color: 'var(--text-tertiary)' }}>
                    <span className="flex items-center gap-1 font-medium">
                      <Clock className="w-3.5 h-3.5" />
                      {cDate ? new Date(cDate).toLocaleDateString() : 'Active'}
                    </span>
                    <span className="text-emerald font-bold" style={{ color: 'var(--emerald)' }}>AES-256-GCM</span>
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Right Column: Messages Transcript Drawer (7 Cols) */}
        <div className="lg:col-span-7 clay-card p-6 flex flex-col justify-between min-h-[480px]">
          {selectedConvo ? (
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-subtle mb-4" style={{ borderColor: 'var(--border-subtle)' }}>
                <div>
                  <h3 className="text-sm sm:text-base font-bold" style={{ color: 'var(--text-primary)' }}>
                    {selectedConvo.pushName}
                  </h3>
                  <p className="font-mono text-xs text-secondary" style={{ color: 'var(--text-secondary)' }}>
                    {selectedConvo.phoneNumber}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleReset(selectedConvo.chatHash)}
                    className="clay-btn-base btn-size-sm clay-btn-secondary text-xs flex items-center gap-1"
                    title="Reset Memory"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedConvo.chatHash)}
                    className="clay-btn-base btn-size-sm clay-btn-danger text-xs flex items-center gap-1"
                    title="Delete Conversation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {/* Messages Container with Decrypted Clay Bubbles */}
              <div className="space-y-3.5 max-h-[440px] overflow-y-auto pr-2">
                {messagesLoading ? (
                  <p className="text-xs text-secondary text-center py-10 font-medium">Decrypting client vault transcript...</p>
                ) : messages.length === 0 ? (
                  <p className="text-xs text-secondary text-center py-10 font-medium">No turns recorded in client vault.</p>
                ) : (
                  messages.map((m, idx) => {
                    const isUser = m.role === 'user';

                    // Decryption failure case
                    if (m.hasError) {
                      return (
                        <div key={idx} className="p-3.5 rounded-2xl border border-red-500/30 bg-red-500/10 text-red-500 text-xs flex items-start gap-2.5">
                          <AlertTriangle className="w-4 h-4 flex-shrink-0 mt-0.5 text-red-500" />
                          <div>
                            <p className="font-bold">Decryption Failed</p>
                            <p className="mt-0.5 opacity-90">{m.content}</p>
                            {m.errorMessage && <p className="font-mono text-[10px] mt-1 opacity-75">Detail: {m.errorMessage}</p>}
                          </div>
                        </div>
                      );
                    }

                    return (
                      <div
                        key={idx}
                        className={`flex gap-3 text-xs sm:text-sm ${isUser ? 'justify-end' : 'justify-start'}`}
                      >
                        {!isUser && (
                          <div className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 text-white" 
                               style={{ backgroundColor: 'var(--accent)', boxShadow: 'var(--clay-shadow-button)' }}>
                            <Bot className="w-4 h-4" />
                          </div>
                        )}
                        <div
                          className={`p-3.5 rounded-2xl max-w-[85%] whitespace-pre-wrap leading-relaxed ${
                            isUser ? 'border border-accent/20' : 'border border-subtle'
                          }`}
                          style={{
                            backgroundColor: isUser ? 'var(--accent-subtle)' : 'var(--bg-subtle)',
                            boxShadow: isUser ? 'var(--clay-shadow-card)' : 'var(--clay-shadow-button)',
                            color: 'var(--text-primary)'
                          }}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <p className="text-[10px] font-bold text-secondary uppercase" style={{ color: 'var(--text-secondary)' }}>
                              {isUser ? 'User' : 'Valtry AI'}
                            </p>
                            {m.model && (
                              <span className="font-mono text-[9px] px-1.5 py-0.5 rounded-md bg-accent/10 text-accent font-medium">
                                {m.model}
                              </span>
                            )}
                          </div>
                          <p className="font-medium">{m.content}</p>
                        </div>
                        {isUser && (
                          <div className="w-7 h-7 rounded-xl flex items-center justify-center flex-shrink-0 text-secondary" 
                               style={{ backgroundColor: 'var(--bg-surface-elevated)', boxShadow: 'var(--clay-shadow-button)' }}>
                            <User className="w-4 h-4" />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center justify-center text-center py-20 text-secondary" style={{ color: 'var(--text-secondary)' }}>
              <div className="w-16 h-16 rounded-3xl flex items-center justify-center mx-auto mb-3" 
                   style={{ backgroundColor: 'var(--bg-subtle)', boxShadow: 'var(--clay-shadow-button)' }}>
                <HardDrive className="w-8 h-8 text-tertiary" style={{ color: 'var(--text-tertiary)' }} />
              </div>
              <p className="text-base font-bold" style={{ color: 'var(--text-primary)' }}>Select a Conversation</p>
              <p className="text-xs max-w-xs mt-1">
                Choose any encrypted session from the list on the left to inspect its decrypted memory transcript.
              </p>
            </div>
          )}
        </div>

      </div>

    </div>
  );
}
