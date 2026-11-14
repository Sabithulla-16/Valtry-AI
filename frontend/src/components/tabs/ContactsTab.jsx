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

  const fetchContactsData = async () => {
    try {
      setLoading(true);
      const [listRes, pendingRes, statsRes] = await Promise.all([
        api(`/contacts?limit=50&status=${filter !== 'ALL' ? filter : ''}&search=${encodeURIComponent(search)}`),
        api('/contacts/pending').catch(() => ({ data: [] })),
        api('/contacts/statistics').catch(() => ({ data: {} }))
      ]);

      const rawContacts = listRes.data?.items || listRes.data || [];
      const contactList = Array.isArray(rawContacts) ? rawContacts : [];
      setContacts(contactList);

      const rawPending = pendingRes.data?.items || pendingRes.data || [];
      const pendingList = Array.isArray(rawPending) ? rawPending : [];
      setPending(pendingList);

      if (statsRes.data) {
        setStats({
          total: statsRes.data.total || 0,
          approved: statsRes.data.approved || 0,
          pending: statsRes.data.pending || 0,
          blocked: statsRes.data.blocked || 0
        });
      }
    } catch (err) {
      console.warn('Failed to fetch contacts:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchContactsData();
  }, [filter, search]);

  const handleApprove = async (id) => {
    try {
      await api(`/contacts/${id}/approve`, { method: 'POST' });
      onShowToast('Contact approved successfully', 'success');
      fetchContactsData();
    } catch (err) {
      onShowToast(err.message || 'Failed to approve', 'error');
    }
  };

  const handleReject = async (id) => {
    try {
      await api(`/contacts/${id}/reject`, { method: 'POST' });
      onShowToast('Contact blocked', 'success');
      fetchContactsData();
    } catch (err) {
      onShowToast(err.message || 'Failed to block', 'error');
    }
  };

  const handleDelete = (id) => {
    const executeDelete = async () => {
      try {
        await api(`/contacts/${id}`, { method: 'DELETE' });
        onShowToast('Contact deleted', 'success');
        fetchContactsData();
      } catch (err) {
        onShowToast(err.message || 'Failed to delete', 'error');
      }
    };

    if (onConfirm) {
      onConfirm({
        title: 'Delete Contact',
        message: 'Are you sure you want to delete this contact and remove all authorization records?',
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
    if (!manualPhone.trim()) return;
    try {
      await api('/contacts/manual-add', {
        method: 'POST',
        body: JSON.stringify({
          phoneNumber: manualPhone.trim(),
          name: manualName.trim() || undefined,
          status: 'APPROVED'
        })
      });
      onShowToast('Contact added & approved', 'success');
      setManualPhone('');
      setManualName('');
      setShowAddModal(false);
      fetchContactsData();
    } catch (err) {
      onShowToast(err.message || 'Failed to add contact', 'error');
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Header & Stats Banner (Responsive 2x2 on mobile, 4 in row on desktop) */}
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
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-amber" style={{ color: 'var(--amber)' }}>{pending.length || stats.pending}</p>
        </div>
        <div className="clay-card p-4 sm:p-5">
          <p className="text-xs font-semibold text-secondary" style={{ color: 'var(--text-secondary)' }}>Blocked</p>
          <p className="text-xl sm:text-2xl font-bold mt-1 tracking-tight text-rose" style={{ color: 'var(--rose)' }}>{stats.blocked}</p>
        </div>
      </div>

      {/* Pending Approval Callout */}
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
              const pId = p.contactId || p.contact_id || p.id;
              const pName = p.pushName || p.name || 'Unknown Contact';
              const pPhone = p.phoneNumber || p.phone || pId;
              return (
                <div key={pId} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
                  <div>
                    <span className="font-bold text-sm" style={{ color: 'var(--text-primary)' }}>{pName}</span>
                    <span className="font-mono text-secondary sm:ml-2 block sm:inline text-xs" style={{ color: 'var(--text-secondary)' }}>{pPhone}</span>
                  </div>
                  <div className="flex items-center gap-2 self-end sm:self-auto">
                    <button
                      type="button"
                      onClick={() => handleApprove(pId)}
                      className="clay-btn-base btn-size-sm clay-btn-primary text-xs"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => handleReject(pId)}
                      className="clay-btn-base btn-size-sm clay-btn-danger text-xs"
                    >
                      <XCircle className="w-3.5 h-3.5" />
                      Reject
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
        
        {/* Polished Search Bar & Dropdown Section */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 mb-6">
          
          {/* Refined Search Bar with guaranteed icon padding */}
          <div className="relative flex-1 max-w-md">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-secondary pointer-events-none" style={{ color: 'var(--text-secondary)' }} />
            <input
              type="text"
              placeholder="Search phone number, name, or HMAC ID..."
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

          {/* Polished Custom Dropdown Area & Add Contact Button */}
          <div className="flex items-center gap-3">
            <div className="relative min-w-[140px]">
              <select
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
                className="clay-select text-xs font-semibold"
              >
                <option value="ALL">All Contacts</option>
                <option value="APPROVED">Approved</option>
                <option value="PENDING">Pending</option>
                <option value="REJECTED">Blocked</option>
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
                <th className="py-3 px-4 font-bold">Phone Number</th>
                <th className="py-3 px-4 font-bold">Status</th>
                <th className="py-3 px-4 font-bold">First Detected</th>
                <th className="py-3 px-4 font-bold text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-subtle" style={{ borderColor: 'var(--border-subtle)' }}>
              {contacts.length === 0 ? (
                <tr>
                  <td colSpan="5" className="py-10 text-center text-secondary font-medium" style={{ color: 'var(--text-secondary)' }}>
                    {loading ? 'Loading contacts...' : 'No contacts matching criteria.'}
                  </td>
                </tr>
              ) : (
                contacts.map((c) => {
                  const isApp = c.status === 'APPROVED';
                  const isBlk = c.status === 'REJECTED' || c.status === 'BLOCKED';
                  const cId = c.contactId || c.contact_id || c.id;
                  const cName = c.pushName || c.name || 'Unnamed';
                  const cPhone = c.phoneNumber || c.phone || cId;
                  const cDate = c.firstDetectedAt || c.first_detected_at;
                  return (
                    <tr key={cId} className="hover:bg-subtle/50 transition-colors">
                      <td className="py-3.5 px-4 font-bold" style={{ color: 'var(--text-primary)' }}>
                        {cName}
                      </td>
                      <td className="py-3.5 px-4 font-mono font-medium text-secondary" style={{ color: 'var(--text-secondary)' }}>
                        {cPhone}
                      </td>
                      <td className="py-3.5 px-4">
                        <span className={`clay-badge ${isApp ? 'clay-badge-emerald' : isBlk ? 'clay-badge-rose' : 'clay-badge-amber'}`}>
                          {c.status}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-secondary text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                        {cDate ? new Date(cDate).toLocaleDateString() : '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-2">
                          {isApp && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleReject(cId)}
                                className="clay-btn-base h-8 px-3 text-xs font-bold transition-all"
                                style={{
                                  backgroundColor: 'var(--amber-subtle)',
                                  color: 'var(--amber)',
                                  border: '1px solid var(--amber-border)'
                                }}
                                title="Revoke access (Move to Blocked)"
                              >
                                <ShieldAlert className="w-3.5 h-3.5" />
                                <span>Revoke</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(cId)}
                                className="clay-btn-base h-8 px-2.5 text-xs font-bold clay-btn-secondary text-secondary hover:text-rose hover:border-rose-500/40 transition-all"
                                title="Delete Contact Record"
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
                                onClick={() => handleApprove(cId)}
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
                                onClick={() => handleDelete(cId)}
                                className="clay-btn-base h-8 px-2.5 text-xs font-bold clay-btn-secondary text-secondary hover:text-rose hover:border-rose-500/40 transition-all"
                                title="Delete Contact Record"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Delete</span>
                              </button>
                            </>
                          )}

                          {!isApp && !isBlk && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleApprove(cId)}
                                className="clay-btn-base h-8 px-3 text-xs font-bold transition-all"
                                style={{
                                  backgroundColor: 'var(--emerald-subtle)',
                                  color: 'var(--emerald)',
                                  border: '1px solid var(--emerald-border)'
                                }}
                                title="Accept and approve contact"
                              >
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                <span>Accept</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReject(cId)}
                                className="clay-btn-base h-8 px-3 text-xs font-bold transition-all"
                                style={{
                                  backgroundColor: 'var(--rose-subtle)',
                                  color: 'var(--rose)',
                                  border: '1px solid var(--rose-border)'
                                }}
                                title="Reject contact"
                              >
                                <XCircle className="w-3.5 h-3.5" />
                                <span>Reject</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(cId)}
                                className="clay-btn-base h-8 px-2.5 text-xs font-bold clay-btn-secondary text-secondary hover:text-rose transition-all"
                                title="Delete contact"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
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
              Pre-authorize a phone number so they can immediately converse with Valtry AI.
            </p>
            <form onSubmit={handleManualAdd} className="space-y-4">
              <div>
                <label className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>Phone Number (with Country Code)</label>
                <input
                  type="text"
                  placeholder="+1234567890 or 919876543210"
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
                  placeholder="e.g. Sarah Jenkins (VIP Support)"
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
