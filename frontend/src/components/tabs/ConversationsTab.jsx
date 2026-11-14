import React, { useState, useEffect, useRef } from 'react';
import { 
  HardDrive, 
  Search, 
  RotateCcw, 
  Trash2, 
  Clock, 
  X, 
  Bot, 
  User 
} from 'lucide-react';
import { api } from '../../api';

export default function ConversationsTab({ onShowToast, onConfirm }) {
  const [conversations, setConversations] = useState([]);
  const [loading, setLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [selectedConvo, setSelectedConvo] = useState(null);
  const [messages, setMessages] = useState([]);
  const [messagesLoading, setMessagesLoading] = useState(false);
  const activeReqId = useRef(0);

  const fetchConversations = async () => {
    try {
      setLoading(true);
      const res = await api('/conversations?limit=50');
      const raw = res.data?.items || res.data || [];
      setConversations(Array.isArray(raw) ? raw : []);
    } catch (err) {
      console.warn('Failed to load conversations:', err);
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
    const convoId = convo.conversationId || convo.conversation_id;
    const reqId = ++activeReqId.current;
    try {
      setMessagesLoading(true);
      const res = await api(`/conversations/${encodeURIComponent(convoId)}/messages`);
      if (reqId !== activeReqId.current) return;
      const rawMsgs = res.data?.messages || res.data || [];
      setMessages(Array.isArray(rawMsgs) ? rawMsgs : []);
    } catch (err) {
      if (reqId !== activeReqId.current) return;
      onShowToast(err.message || 'Failed to decrypt messages', 'error');
    } finally {
      if (reqId === activeReqId.current) {
        setMessagesLoading(false);
      }
    }
  };

  const handleReset = (id) => {
    const executeReset = async () => {
      try {
        await api(`/conversations/${encodeURIComponent(id)}/reset`, { method: 'POST' });
        onShowToast('Conversation memory cleared', 'success');
        if ((selectedConvo?.conversationId || selectedConvo?.conversation_id) === id) {
          setMessages([]);
        }
        fetchConversations();
      } catch (err) {
        onShowToast(err.message || 'Failed to reset memory', 'error');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Clear Conversation Memory',
        message: 'Clear encrypted memory for this conversation? Context will be cleared for this user.',
        confirmText: 'Clear Memory',
        danger: true,
        icon: 'reset',
        onConfirm: executeReset
      });
    } else {
      executeReset();
    }
  };

  const handleDelete = (id) => {
    const executeDelete = async () => {
      try {
        await api(`/conversations/${encodeURIComponent(id)}`, { method: 'DELETE' });
        onShowToast('Conversation deleted', 'success');
        if ((selectedConvo?.conversationId || selectedConvo?.conversation_id) === id) {
          setSelectedConvo(null);
          setMessages([]);
        }
        fetchConversations();
      } catch (err) {
        onShowToast(err.message || 'Failed to delete', 'error');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Delete Conversation Vault',
        message: 'Permanently delete this entire conversation vault and remove all stored threads?',
        confirmText: 'Delete Vault',
        danger: true,
        icon: 'trash',
        onConfirm: executeDelete
      });
    } else {
      executeDelete();
    }
  };

  const filtered = (Array.isArray(conversations) ? conversations : []).filter(c => {
    const name = c.pushName || c.contact_name || '';
    const phone = c.phoneNumber || c.contact_phone || '';
    const id = c.conversationId || c.conversation_id || '';
    return name.toLowerCase().includes(search.toLowerCase()) ||
           phone.toLowerCase().includes(search.toLowerCase()) ||
           id.toLowerCase().includes(search.toLowerCase());
  });

  return (
    <div className="space-y-6">
      
      {/* Search & Header */}
      <div className="clay-card p-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>Encrypted Memory Store</h2>
          <p className="text-xs sm:text-sm text-secondary mt-1" style={{ color: 'var(--text-secondary)' }}>
            All multi-turn conversations are encrypted at rest with AES-256-GCM and pseudonymous HMAC-SHA-256 identifiers.
          </p>
        </div>
        
        {/* Polished Inset Clay Search Bar */}
        <div className="relative w-full sm:w-72">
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
      </div>

      {/* Main Conversations Grid (List + Messages Transcript) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Conversations List (5 Cols) */}
        <div className="lg:col-span-5 clay-card p-4 sm:p-5 space-y-3 max-h-[620px] overflow-y-auto">
          {filtered.length === 0 ? (
            <p className="text-xs text-secondary text-center py-10" style={{ color: 'var(--text-secondary)' }}>
              {loading ? 'Loading memory store...' : 'No conversations recorded yet.'}
            </p>
          ) : (
            filtered.map((convo) => {
              const cId = convo.conversationId || convo.conversation_id;
              const cName = convo.pushName || convo.contact_name || 'Self / Direct Contact';
              const cPhone = convo.phoneNumber || convo.contact_phone || cId;
              const cCount = convo.messageCount || convo.message_count || 0;
              const cDate = convo.lastMessageAt || convo.last_message_at;
              const isSelected = (selectedConvo?.conversationId || selectedConvo?.conversation_id) === cId;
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
                    {selectedConvo.pushName || selectedConvo.contact_name || 'Direct Conversation'}
                  </h3>
                  <p className="font-mono text-xs text-secondary" style={{ color: 'var(--text-secondary)' }}>
                    {selectedConvo.phoneNumber || selectedConvo.contact_phone || selectedConvo.conversationId || selectedConvo.conversation_id}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleReset(selectedConvo.conversationId || selectedConvo.conversation_id)}
                    className="clay-btn-base btn-size-sm clay-btn-secondary text-xs flex items-center gap-1"
                    title="Reset Memory"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(selectedConvo.conversationId || selectedConvo.conversation_id)}
                    className="clay-btn-base btn-size-sm clay-btn-danger text-xs flex items-center gap-1"
                    title="Delete Conversation"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>

              {/* Messages Container with Clay Bubbles */}
              <div className="space-y-3.5 max-h-[440px] overflow-y-auto pr-2">
                {messagesLoading ? (
                  <p className="text-xs text-secondary text-center py-10 font-medium">Decrypting conversation transcript...</p>
                ) : messages.length === 0 ? (
                  <p className="text-xs text-secondary text-center py-10 font-medium">No turns recorded in memory vault.</p>
                ) : (
                  messages.map((m, idx) => {
                    const isUser = m.role === 'user';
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
                          <p className="text-[10px] font-bold text-secondary uppercase mb-1" style={{ color: 'var(--text-secondary)' }}>
                            {isUser ? 'User' : 'Valtry AI'}
                          </p>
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
