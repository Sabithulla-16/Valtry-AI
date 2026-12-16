import React, { useState, useEffect } from 'react';
import { 
  Users, 
  UserCheck, 
  UserX, 
  Search, 
  Plus, 
  Trash2, 
  ShieldAlert, 
  CheckCircle2, 
  XCircle, 
  X
} from 'lucide-react';
import { api } from '../../api';
import { emitApprove, emitBlock } from '../../socket';

export default function ContactsTab({ onShowToast, onConfirm }) {
  const [contacts, setContacts] = useState([]);
  const [pending, setPending] = useState([]);
  const [stats, setStats] = useState({ total: 0, approved: 0, pending: 0, blocked: 0 });
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('ALL');
  const [loading, setLoading] = useState(false);
  const [manualPhone, setManualPhone] = useState('');
  const [manualName, setManualName] = useState('');
  const [showAddModal, setShowAddModal] = useState(false);

  const loadFromSupabase = async () => {
    try {
      setLoading(true);
      const [contactsRes, pendingRes] = await Promise.all([
        api('/data/contacts'),
        api('/data/pending')
      ]);

      const allContacts = (Array.isArray(contactsRes.data) ? contactsRes.data : []).map((c) => ({
        chatHash: c.chat_hash,
        jid: c.jid || c.chat_hash,
        name: c.name || c.jid || c.chat_hash,
        state: c.state || 'pending',
        isSelfChat: Boolean(c.is_self_chat)
      }));

      const pendingList = (Array.isArray(pendingRes.data) ? pendingRes.data : []).map((p) => ({
        id: p.id,
        chatHash: p.chat_hash,
        from: p.from_label || p.chat_hash,
        body: p.body || '',
        ts: p.ts
      }));

      let filteredContacts = allContacts;
      if (filter !== 'ALL') {
        const stateKey = filter.toLowerCase();
        filteredContacts = allContacts.filter((c) => c.state === stateKey);
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        filteredContacts = filteredContacts.filter(
          (c) =>
            (c.jid && c.jid.toLowerCase().includes(q)) ||
            (c.chatHash && c.chatHash.toLowerCase().includes(q)) ||
            (c.name && c.name.toLowerCase().includes(q))
        );
      }

      setContacts(filteredContacts);
      setPending(pendingList);

      const approvedCount = allContacts.filter((c) => c.state === 'approved').length;
      const blockedCount = allContacts.filter((c) => c.state === 'blocked').length;

      setStats({
        total: allContacts.length,
        approved: approvedCount,
        pending: pendingList.length,
        blocked: blockedCount
      });
    } catch (err) {
      console.warn('[Supabase] Failed to load contacts/pending:', err.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadFromSupabase();
    const interval = setInterval(loadFromSupabase, 4000);
    return () => clearInterval(interval);
  }, [filter, search]);

  const handleApprove = async (item) => {
    try {
      const chatHash = item.chatHash || item.id;
      const jid = item.jid || item.from || chatHash;

      await api('/data/contacts', {
        method: 'POST',
        body: JSON.stringify({ chatHash, jid, name: item.name || item.from || '', state: 'approved' })
      });
      emitApprove(chatHash, jid);

      onShowToast('Contact approved and whitelisted', 'success');
      loadFromSupabase();
    } catch (err) {
      onShowToast(err.message || 'Failed to approve contact', 'error');
    }
  };

  const handleBlock = async (item) => {
    try {
      const chatHash = item.chatHash || item.id;
      const jid = item.jid || item.from || '';

      await api('/data/contacts', {
        method: 'POST',
        body: JSON.stringify({ chatHash, jid, name: item.name || item.from || '', state: 'blocked' })
      });
      emitBlock(chatHash);

      onShowToast('Contact blocked', 'success');
      loadFromSupabase();
    } catch (err) {
      onShowToast(err.message || 'Failed to block contact', 'error');
    }
  };

  const handleDelete = (item) => {
    const executeDelete = async () => {
      try {
        const chatHash = item.chatHash || item.id;
        await api(`/data/contacts/${encodeURIComponent(chatHash)}`, { method: 'DELETE' });
        emitBlock(chatHash);
        onShowToast('Contact removed from Supabase', 'success');
        loadFromSupabase();
      } catch (err) {
        onShowToast(err.message || 'Failed to delete contact', 'error');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Delete Contact',
        message: 'Are you sure you want to remove this contact from your account?',
        confirmText: 'Delete Contact',
        danger: true,
        icon: 'trash',
        onConfirm: executeDelete
      });
    } else {
      executeDelete();
    }
  };

  const handleManualAdd = async (e) => {
    e.preventDefault();
    const phone = manualPhone.trim().replace(/[^\d+]/g, '');
    if (!phone) return;

    try {
      const cleanJid = phone.includes('@') ? phone : `${phone.replace(/^\+/, '')}@s.whatsapp.net`;
      const res = await api('/data/contacts', {
        method: 'POST',
        body: JSON.stringify({
          jid: cleanJid,
          name: manualName.trim() || phone,
          state: 'approved'
        })
      });
      const chatHash = res.data?.chatHash || cleanJid;
      emitApprove(chatHash, cleanJid);

      onShowToast('Contact added & approved', 'success');
      setManualPhone('');
      setManualName('');
      setShowAddModal(false);
      loadFromSupabase();
    } catch (err) {
      onShowToast(err.message || 'Failed to add contact', 'error');
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Header & Stats Banner */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Total Contacts</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight" style={{ color: 'var(--text-primary)' }}>{stats.total}</p>
        </div>
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Approved & Active</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-emerald" style={{ color: 'var(--emerald)' }}>{stats.approved}</p>
        </div>
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Pending Review</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-amber" style={{ color: 'var(--amber)' }}>{stats.pending}</p>
        </div>
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Blocked</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-rose" style={{ color: 'var(--rose)' }}>{stats.blocked}</p>
        </div>
      </div>

      {/* Pending Approval Callout (Loaded from Dexie) */}
      {pending.length > 0 && (
        <div className="clay-card p-5 border-amber" style={{ borderColor: 'var(--amber-border)', backgroundColor: 'var(--amber-subtle)' }}>
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber" style={{ color: 'var(--amber)' }} />
              <h3 className="text-sm font-bold" style={{ color: 'var(--text-primary)' }}>Pending Access Requests ({pending.length})</h3>
            </div>
          </div>
          <div className="divide-y divide-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
            {pending.map((p) => {
              const pId = p.id;
              const pFrom = p.from || 'Unknown Sender';
              const pBody = p.body || '';
              return (
                <div key={pId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>{pFrom}</span>
                    <p className="text-secondary mt-1 text-xs" style={{ color: 'var(--text-secondary)' }}>&ldquo;{pBody}&rdquo;</p>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handleApprove(p)}
                      className="clay-btn-base btn-size-sm clay-btn-primary text-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleBlock(p)}
                      className="clay-btn-base btn-size-sm clay-btn-danger text-xs"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Block
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Contacts Table Card */}
      <div className="clay-card p-6">
        
        {/* Search Bar & Dropdown Section */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-6">
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-secondary pointer-events-none" style={{ color: 'var(--text-secondary)' }} />
            <input
              type="text"
              placeholder="Search phone number, name, or hash..."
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

          <div className="flex items-center gap-3">
            <div className="relative min-w-[140px]">
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="clay-select text-xs font-semibold"
              >
                <option value="ALL">All Contacts</option>
                <option value="APPROVED">Approved</option>
                <option value="BLOCKED">Blocked</option>
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowAddModal(true)}
              className="clay-btn-base btn-size-md clay-btn-primary text-xs flex-shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>Add Contact</span>
            </button>
          </div>
        </div>

        {/* Responsive Contacts Table */}
        <div className="overflow-x-auto rounded-xl border border-subtle" style={{ borderColor: 'var(--border-subtle)', boxShadow: 'var(--clay-shadow-inset)' }}>
          <table className="w-full text-left text-xs min-w-[600px]">
            <thead>
              <tr className="border-b border-subtle bg-subtle/50 text-secondary" style={{ borderColor: 'var(--border-subtle)', color: 'var(--text-secondary)' }}>
                <th className="py-3 px-4 font-bold">Contact / Name</th>
                <th className="py-3 px-4 font-bold">JID / Identifier</th>
                <th className="py-3 px-4 font-bold">State</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
              {contacts.length === 0 ? (
                <tr>
                  <td colSpan="4" className="py-10 text-center text-secondary font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {loading ? 'Loading contacts from local database...' : 'No contacts matching criteria.'}
                  </td>
                </tr>
              ) : (
                contacts.map((c) => {
                  const isApp = c.state === 'approved';
                  const isBlk = c.state === 'blocked';
                  const cId = c.chatHash;
                  const cName = c.name || 'Unnamed';
                  const cJid = c.jid || c.chatHash;
                  return (
                    <tr key={cId} className="hover:bg-subtle/50 transition-colors">
                      <td className="py-3.5 px-4 font-bold" style={{ color: 'var(--text-primary)' }}>
                        {cName}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-medium text-secondary" style={{ color: 'var(--text-secondary)' }}>
                        {cJid}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`clay-badge ${isApp ? 'clay-badge-emerald' : isBlk ? 'clay-badge-rose' : 'clay-badge-amber'}`}>
                          {c.state?.toUpperCase()}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {isApp && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleBlock(c)}
                                className="clay-btn-base h-8 px-3 text-xs font-bold transition-all"
                                style={{
                                  backgroundColor: 'var(--amber-subtle)',
                                  color: 'var(--amber)',
                                  border: '1px solid var(--amber-border)'
                                }}
                                title="Block contact"
                              >
                                <UserX className="w-3.5 h-3.5" />
                                <span>Block</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(c)}
                                className="clay-btn-base h-8 px-2.5 text-xs font-bold clay-btn-secondary text-secondary hover:text-rose transition-all"
                                title="Delete from local database"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Delete</span>
                              </button>
                            </>
                          )}

                          {isBlk && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApprove(c)}
                                className="clay-btn-base h-8 px-3 text-xs font-bold transition-all"
                                style={{
                                  backgroundColor: 'var(--emerald-subtle)',
                                  color: 'var(--emerald)',
                                  border: '1px solid var(--emerald-border)'
                                }}
                                title="Unblock contact"
                              >
                                <UserCheck className="w-3.5 h-3.5" />
                                <span>Unblock</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(c)}
                                className="clay-btn-base h-8 px-2.5 text-xs font-bold clay-btn-secondary text-secondary hover:text-rose transition-all"
                                title="Delete from local database"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Delete</span>
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Manual Add Contact Clay Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="clay-card-elevated max-w-md w-full p-6 sm:p-7 shadow-2xl animate-scale-up" style={{ backgroundColor: 'var(--bg-surface)' }}>
            <h3 className="text-lg font-bold mb-1" style={{ color: 'var(--text-primary)' }}>Add Authorized Contact</h3>
            <p className="text-xs text-secondary mb-5" style={{ color: 'var(--text-secondary)' }}>
              Pre-authorize a phone number in your local Dexie database and sync to server RAM.
            </p>
            <form onSubmit={handleManualAdd} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>Phone Number / JID</label>
                <input
                  type="text"
                  placeholder="+1234567890 or 1234567890@s.whatsapp.net"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
                  required
                  className="clay-input text-xs sm:text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>Contact Label / Name (Optional)</label>
                <input
                  type="text"
                  placeholder="e.g. Sarah Jenkins"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  className="clay-input text-xs sm:text-sm font-medium"
                />
              </div>
              <div className="flex items-center justify-end gap-3 pt-3">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="clay-btn-base btn-size-md clay-btn-secondary text-xs"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="clay-btn-base btn-size-md clay-btn-primary text-xs"
                >
                  Add & Pre-Approve
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
