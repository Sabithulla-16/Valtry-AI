// Valtry WhatsApp AI Console - Client Application Logic

const state = {
  token: localStorage.getItem('valtry_access_token') || '',
  refreshToken: localStorage.getItem('valtry_refresh_token') || '',
  user: null,
  activeTab: 'overview',
  socket: null,
  waStatus: { connected: false, status: 'DISCONNECTED', dryRun: false, allowGroups: false },
  contacts: [],
  pendingContacts: [],
  contactsFilter: 'ALL',
  contactsSearch: '',
  conversations: [],
  selectedConversationId: null,
  availableModels: [],
  modelRouting: { text: [], image: [] },
  fallbackChain: [],
  runtimeConfig: null
};

// ==========================================
// Toast Notifications
// ==========================================
function showToast(message, type = 'info') {
  const container = document.getElementById('toastContainer');
  if (!container) return;

  const toast = document.createElement('div');
  const bg = type === 'error' ? 'bg-rose-600 text-white' : type === 'success' ? 'bg-emerald-600 text-white' : 'bg-slate-900 text-white';
  toast.className = `p-3 rounded-lg shadow-lg text-xs flex items-center justify-between gap-3 pointer-events-auto transition-opacity duration-300 ${bg}`;
  toast.innerHTML = `
    <span>${escapeHtml(message)}</span>
    <button onclick="this.parentElement.remove()" class="text-white/80 hover:text-white">&times;</button>
  `;
  container.appendChild(toast);

  setTimeout(() => {
    toast.style.opacity = '0';
    setTimeout(() => toast.remove(), 300);
  }, 4500);
}

function escapeHtml(str) {
  return String(str || '').replace(/[&<>'"]/g, 
    tag => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[tag] || tag)
  );
}

function setBtnLoading(btn, isLoading, loadingText = '') {
  if (!btn) return;
  if (isLoading) {
    if (!btn.dataset.origHtml) {
      btn.dataset.origHtml = btn.innerHTML;
    }
    btn.disabled = true;
    btn.classList.add('btn-loading');
    if (loadingText) btn.setAttribute('aria-label', loadingText);
  } else {
    btn.disabled = false;
    btn.classList.remove('btn-loading');
    if (btn.dataset.origHtml) {
      btn.innerHTML = btn.dataset.origHtml;
      delete btn.dataset.origHtml;
    }
    btn.removeAttribute('aria-label');
  }
}

// ==========================================
// API Client with Token Refresh
// ==========================================
async function api(path, options = {}) {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.token) {
    headers['Authorization'] = `Bearer ${state.token}`;
  }

  let response = await fetch(`/api/v1${path}`, { ...options, headers });

  // Handle Token Expiry & Automatic Rotation
  if (response.status === 401 && state.refreshToken) {
    try {
      const refreshRes = await fetch('/api/v1/auth/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ refreshToken: state.refreshToken })
      });
      const refreshData = await refreshRes.json();
      if (refreshData.success && refreshData.data?.accessToken) {
        setTokens(refreshData.data.accessToken, refreshData.data.refreshToken);
        headers['Authorization'] = `Bearer ${state.token}`;
        response = await fetch(`/api/v1${path}`, { ...options, headers });
      } else {
        clearAuth();
      }
    } catch {
      clearAuth();
    }
  }

  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(json.error?.message || json.message || `Request failed with ${response.status}`);
  }
  return json;
}

function setTokens(access, refresh) {
  state.token = access || '';
  state.refreshToken = refresh || '';
  if (access) localStorage.setItem('valtry_access_token', access);
  else localStorage.removeItem('valtry_access_token');
  if (refresh) localStorage.setItem('valtry_refresh_token', refresh);
  else localStorage.removeItem('valtry_refresh_token');
}

function clearAuth() {
  setTokens('', '');
  state.user = null;
  updateAuthUI();
}

// ==========================================
// Authentication Lifecycle
// ==========================================
async function initAuth() {
  try {
    const statusRes = await fetch('/api/v1/auth/setup-status', { method: 'POST' });
    const statusJson = await statusRes.json();
    const isSetupComplete = statusJson.data?.isSetupComplete;

    const banner = document.getElementById('firstRunBanner');
    if (!isSetupComplete) {
      if (banner) banner.classList.remove('hidden');
      showSetupModal();
      return;
    } else {
      if (banner) banner.classList.add('hidden');
    }

    if (state.token) {
      try {
        const meRes = await api('/auth/me');
        if (meRes.success && meRes.data) {
          state.user = meRes.data;
          updateAuthUI();
        }
      } catch {
        clearAuth();
      }
    } else {
      updateAuthUI();
    }
  } catch (err) {
    console.error('Setup status check failed:', err);
  }
}

function updateAuthUI() {
  const userMenu = document.getElementById('userMenuArea');
  const loginBtn = document.getElementById('loginBtn');
  const currentUsername = document.getElementById('currentUsername');
  const dropdownUsername = document.getElementById('dropdownUsername');

  if (state.user) {
    if (userMenu) userMenu.classList.remove('hidden');
    if (loginBtn) loginBtn.classList.add('hidden');
    if (currentUsername) currentUsername.textContent = state.user.username;
    if (dropdownUsername) dropdownUsername.textContent = state.user.username;
  } else {
    if (userMenu) userMenu.classList.add('hidden');
    if (loginBtn) loginBtn.classList.remove('hidden');
  }
}

function toggleUserDropdown() {
  const el = document.getElementById('userDropdown');
  if (el) el.classList.toggle('hidden');
}

window.addEventListener('click', (e) => {
  const menuArea = document.getElementById('userMenuArea');
  const dropdown = document.getElementById('userDropdown');
  if (dropdown && !dropdown.classList.contains('hidden') && !menuArea.contains(e.target)) {
    dropdown.classList.add('hidden');
  }
});

function showSetupModal() {
  document.getElementById('setupModal')?.classList.remove('hidden');
}

function showLoginModal() {
  document.getElementById('loginModal')?.classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id)?.classList.add('hidden');
}

async function handleInitialSetup(e) {
  e.preventDefault();
  const btn = document.getElementById('setupSubmitBtn');
  setBtnLoading(btn, true, 'Initializing...');
  const username = document.getElementById('setupUsername').value.trim();
  const password = document.getElementById('setupPassword').value;
  const setupSecret = document.getElementById('setupSecret').value.trim();
  const errorEl = document.getElementById('setupErrorMsg');
  if (errorEl) errorEl.classList.add('hidden');

  try {
    const res = await fetch('/api/v1/auth/setup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password, setupSecret })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Setup failed');

    setTokens(json.data.accessToken, json.data.refreshToken);
    state.user = json.data.user;
    closeModal('setupModal');
    document.getElementById('firstRunBanner')?.classList.add('hidden');
    showToast('Administrator account configured successfully!', 'success');
    updateAuthUI();
    initSocket();
    refreshAllData();
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('hidden');
    }
  } finally {
    setBtnLoading(btn, false);
  }
}

async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('loginSubmitBtn');
  setBtnLoading(btn, true, 'Signing In...');
  const username = document.getElementById('loginUsername').value.trim();
  const password = document.getElementById('loginPassword').value;
  const errorEl = document.getElementById('loginErrorMsg');
  if (errorEl) errorEl.classList.add('hidden');

  try {
    const res = await fetch('/api/v1/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username, password })
    });
    const json = await res.json();
    if (!res.ok) throw new Error(json.error?.message || 'Login failed');

    setTokens(json.data.accessToken, json.data.refreshToken);
    state.user = json.data.user;
    closeModal('loginModal');
    showToast(`Welcome back, ${state.user.username}!`, 'success');
    updateAuthUI();
    initSocket();
    refreshAllData();
  } catch (err) {
    if (errorEl) {
      errorEl.textContent = err.message;
      errorEl.classList.remove('hidden');
    }
  } finally {
    setBtnLoading(btn, false);
  }
}

function showChangePasswordModal() {
  document.getElementById('userDropdown')?.classList.add('hidden');
  document.getElementById('changePasswordModal')?.classList.remove('hidden');
}

async function handleChangePassword(e) {
  e.preventDefault();
  const currentPassword = document.getElementById('currentPasswordInput').value;
  const newPassword = document.getElementById('newPasswordInput').value;

  try {
    await api('/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ currentPassword, newPassword })
    });
    closeModal('changePasswordModal');
    showToast('Password changed successfully!', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function logout() {
  try {
    await api('/auth/logout', { method: 'POST' });
  } catch {}
  clearAuth();
  showToast('Signed out of Valtry Console', 'info');
}

// ==========================================
// WebSocket Real-Time Integration
// ==========================================
function initSocket() {
  if (state.socket) {
    state.socket.disconnect();
  }

  const socketOptions = {
    transports: ['websocket', 'polling'],
    auth: { token: state.token || '' }
  };

  state.socket = io('/', socketOptions);

  const socketDot = document.getElementById('socketDot');
  const socketText = document.getElementById('socketText');

  state.socket.on('connect', () => {
    if (socketDot) socketDot.className = 'w-2 h-2 rounded-full bg-emerald-500';
    if (socketText) socketText.textContent = 'Live Socket';
    logTelemetry('socket.connect', 'Connected to real-time event bus', 'success');
  });

  state.socket.on('disconnect', () => {
    if (socketDot) socketDot.className = 'w-2 h-2 rounded-full bg-rose-500';
    if (socketText) socketText.textContent = 'Disconnected';
    logTelemetry('socket.disconnect', 'Socket disconnected', 'warn');
  });

  state.socket.on('whatsapp.status', (data) => {
    state.waStatus = { ...state.waStatus, ...(data || {}) };
    updateWhatsAppUI();
    logTelemetry('whatsapp.status', `State changed: ${data.status}`, 'info');
  });

  state.socket.on('whatsapp.qr', (data) => {
    logTelemetry('whatsapp.qr', 'New pairing QR code generated', 'warn');
    renderQrCode(data, data?.expiresAt);
  });

  state.socket.on('whatsapp.connected', (data) => {
    logTelemetry('whatsapp.connected', `Connected as ${data.account?.name || data.account?.phone}`, 'success');
    showToast('WhatsApp client connected and authenticated!', 'success');
    fetchWhatsAppStatus();
  });

  state.socket.on('contact.detected', (data) => {
    logTelemetry('contact.detected', `Incoming contact detected: ${data.phoneNumberMasked || data.contactId}`, 'warn');
    showToast(`New incoming contact detected (${data.phoneNumberMasked || 'unknown'})`, 'info');
    fetchContacts();
  });

  state.socket.on('contact.pending', () => {
    fetchContacts();
  });

  state.socket.on('contact.approved', (data) => {
    logTelemetry('contact.approved', `Contact approved: ${data.contactId}`, 'success');
    fetchContacts();
  });

  state.socket.on('contact.rejected', (data) => {
    logTelemetry('contact.rejected', `Contact rejected: ${data.contactId}`, 'warn');
    fetchContacts();
  });

  state.socket.on('contact.revoked', (data) => {
    logTelemetry('contact.revoked', `Contact revoked: ${data.contactId}`, 'warn');
    fetchContacts();
  });

  state.socket.on('ai.request.started', (data) => {
    logTelemetry('ai.request.started', `Inference request started (${data.hasImage ? 'Vision' : 'Text'}) for ${data.chatRef}`, 'info');
  });

  state.socket.on('ai.request.completed', (data) => {
    logTelemetry('ai.request.completed', `Inference completed via ${data.modelUsed} in ${data.durationMs}ms`, 'success');
    if (state.activeTab === 'conversations') fetchConversationsList();
  });

  state.socket.on('ai.request.failed', (data) => {
    logTelemetry('ai.request.failed', `Inference failed: ${data.error}`, 'error');
  });

  state.socket.on('config.updated', (data) => {
    logTelemetry('config.updated', `Category '${data.category}' updated`, 'info');
  });
}

function logTelemetry(event, message, level = 'info') {
  const timestamp = new Date().toLocaleTimeString();
  const colorClass = level === 'success' ? 'log-success' : level === 'warn' ? 'log-warn' : level === 'error' ? 'log-error' : 'log-event';

  const entry = document.createElement('div');
  entry.innerHTML = `<span class="log-time">[${timestamp}]</span> <span class="${colorClass}">${escapeHtml(event)}</span>: ${escapeHtml(message)}`;

  const overviewFeed = document.getElementById('overviewTelemetryFeed');
  if (overviewFeed) {
    overviewFeed.appendChild(entry.cloneNode(true));
    overviewFeed.scrollTop = overviewFeed.scrollHeight;
  }

  const fullTerminal = document.getElementById('telemetryFullTerminal');
  if (fullTerminal) {
    fullTerminal.appendChild(entry);
    fullTerminal.scrollTop = fullTerminal.scrollHeight;
  }
}

function clearTelemetryFeed() {
  const overviewFeed = document.getElementById('overviewTelemetryFeed');
  if (overviewFeed) overviewFeed.innerHTML = '<div class="text-slate-600">// Feed cleared.</div>';
  const fullTerminal = document.getElementById('telemetryFullTerminal');
  if (fullTerminal) fullTerminal.innerHTML = '';
}

// ==========================================
// Tabs Navigation
// ==========================================
function switchTab(tabId) {
  state.activeTab = tabId;
  document.querySelectorAll('.tab-pane').forEach(el => el.classList.add('hidden'));
  const target = document.getElementById(`tab-${tabId}`);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-tab').forEach(btn => {
    const isActive = btn.getAttribute('data-tab') === tabId;
    if (isActive) {
      btn.classList.add('bg-blue-50', 'text-blue-700', 'font-semibold', 'active');
      btn.classList.remove('text-slate-600', 'hover:bg-slate-100');
    } else {
      btn.classList.remove('bg-blue-50', 'text-blue-700', 'font-semibold', 'active');
      btn.classList.add('text-slate-600', 'hover:bg-slate-100');
    }
  });

  if (tabId === 'whatsapp') fetchWhatsAppStatus();
  if (tabId === 'contacts') fetchContacts();
  if (tabId === 'ai') { fetchModelRouting(); fetchModelHealth(); }
  if (tabId === 'conversations') fetchConversationsList();
  if (tabId === 'telemetry') { fetchAuditLogs(); fetchSystemInfo(); }
  if (tabId === 'settings') fetchRuntimeConfig();
}

// ==========================================
// Module 1: WhatsApp Lifecycle
// ==========================================
async function fetchWhatsAppStatus() {
  try {
    const res = await api('/whatsapp/status');
    if (res.success && res.data) {
      state.waStatus = res.data;
      updateWhatsAppUI();
      if (!res.data.connected && (res.data.status === 'CONNECTING' || res.data.qrAvailable)) {
        fetchQrStatus();
      }
    }
  } catch (err) {
    console.warn('Could not fetch WhatsApp status:', err.message);
  }
}

async function fetchQrStatus() {
  try {
    const res = await api('/whatsapp/qr-status');
    if (res.data?.qr) {
      renderQrCode(res.data, res.data.expiresAt);
    }
  } catch {}
}

let qrCountdownInterval = null;

function renderQrCode(data, expiresAt) {
  const qrString = typeof data === 'object' ? data?.qr : data;
  const dataUrl = typeof data === 'object' ? data?.dataUrl : null;
  const exp = (typeof data === 'object' && data?.expiresAt) || expiresAt;

  const canvas = document.getElementById('qrCanvas');
  const img = document.getElementById('qrImage');
  const spinner = document.getElementById('qrSpinner');
  const activeBox = document.getElementById('qrActiveContainer');
  const connectedBox = document.getElementById('qrConnectedPlaceholder');
  const idleBox = document.getElementById('qrIdlePlaceholder');
  const expiresText = document.getElementById('qrExpiresText');
  const statusDot = document.getElementById('qrStatusDot');

  if (activeBox) activeBox.classList.remove('hidden');
  if (connectedBox) connectedBox.classList.add('hidden');
  if (idleBox) idleBox.classList.add('hidden');

  let rendered = false;

  // 1. Prefer pristine Base64 PNG data URL generated server-side
  if (dataUrl && img) {
    img.src = dataUrl;
    img.classList.remove('hidden');
    if (spinner) spinner.classList.add('hidden');
    if (canvas) canvas.classList.add('hidden');
    rendered = true;
  } else if (img && qrString) {
    // 2. Direct server-rendered PNG stream
    img.src = `/api/v1/whatsapp/qr-image?t=${Date.now()}`;
    img.onload = () => {
      img.classList.remove('hidden');
      if (spinner) spinner.classList.add('hidden');
      if (canvas) canvas.classList.add('hidden');
    };
    rendered = true;
  } else if (canvas && qrString && window.QRCode) {
    // 3. Fallback client-side canvas
    try {
      if (typeof QRCode.toCanvas === 'function') {
        QRCode.toCanvas(canvas, qrString, { width: 256, margin: 2 }, (err) => {
          if (!err) {
            canvas.classList.remove('hidden');
            if (spinner) spinner.classList.add('hidden');
            if (img) img.classList.add('hidden');
          }
        });
      } else {
        new QRCode(canvas, { text: qrString, width: 256, height: 256 });
        canvas.classList.remove('hidden');
        if (spinner) spinner.classList.add('hidden');
        if (img) img.classList.add('hidden');
      }
      rendered = true;
    } catch (err) {
      console.warn('Canvas QR render fallback:', err);
    }
  }

  // Handle countdown
  if (qrCountdownInterval) clearInterval(qrCountdownInterval);
  if (exp && expiresText) {
    const targetMs = new Date(exp).getTime();
    const updateCountdown = () => {
      const remainingSec = Math.max(0, Math.round((targetMs - Date.now()) / 1000));
      if (remainingSec > 0) {
        expiresText.textContent = `Expires in ${remainingSec}s • Scan with WhatsApp`;
        if (statusDot) {
          statusDot.className = 'w-2 h-2 rounded-full bg-emerald-500 animate-pulse';
        }
      } else {
        expiresText.textContent = 'QR code expired • Click Refresh to renew';
        if (statusDot) {
          statusDot.className = 'w-2 h-2 rounded-full bg-amber-500';
        }
        clearInterval(qrCountdownInterval);
      }
    };
    updateCountdown();
    qrCountdownInterval = setInterval(updateCountdown, 1000);
  }
}

function updateWhatsAppUI() {
  const { status, connected, account, dryRun, allowGroups } = state.waStatus;

  // Overview Badges
  const cardBadge = document.getElementById('cardWaStatusBadge');
  if (cardBadge) {
    cardBadge.textContent = status;
    cardBadge.className = `badge badge-${status.toLowerCase()}`;
  }

  const cardPhone = document.getElementById('cardWaPhone');
  if (cardPhone) cardPhone.textContent = account?.phone || (connected ? 'Linked' : 'Not linked');

  const cardMode = document.getElementById('cardWaMode');
  if (cardMode) cardMode.textContent = dryRun ? 'Dry Run' : 'Live';

  // Detail Section
  const detailBadge = document.getElementById('waDetailStatusBadge');
  if (detailBadge) {
    detailBadge.textContent = status;
    detailBadge.className = `badge badge-${status.toLowerCase()}`;
  }

  const detailPhone = document.getElementById('waDetailPhone');
  if (detailPhone) detailPhone.textContent = account?.phone || 'None';

  const detailName = document.getElementById('waDetailName');
  if (detailName) detailName.textContent = account?.name || 'None';

  const detailJid = document.getElementById('waDetailJid');
  if (detailJid) detailJid.textContent = account?.jid || 'None';

  // QR & Visual Placeholders
  const activeBox = document.getElementById('qrActiveContainer');
  const connectedBox = document.getElementById('qrConnectedPlaceholder');
  const idleBox = document.getElementById('qrIdlePlaceholder');

  if (connected) {
    if (activeBox) activeBox.classList.add('hidden');
    if (connectedBox) connectedBox.classList.remove('hidden');
    if (idleBox) idleBox.classList.add('hidden');
  } else if (status === 'CONNECTING') {
    if (activeBox) activeBox.classList.remove('hidden');
    if (connectedBox) connectedBox.classList.add('hidden');
    if (idleBox) idleBox.classList.add('hidden');
  } else {
    if (activeBox) activeBox.classList.add('hidden');
    if (connectedBox) connectedBox.classList.add('hidden');
    if (idleBox) idleBox.classList.remove('hidden');
  }

  // Quick Controls
  const quickConnectBtn = document.getElementById('quickConnectBtn');
  const quickDisconnectBtn = document.getElementById('quickDisconnectBtn');
  if (quickConnectBtn && quickDisconnectBtn) {
    if (connected) {
      quickConnectBtn.classList.add('hidden');
      quickDisconnectBtn.classList.remove('hidden');
    } else {
      quickConnectBtn.classList.remove('hidden');
      quickDisconnectBtn.classList.add('hidden');
    }
  }

  // Toggles
  const dryRunCheck = document.getElementById('overviewDryRunCheck');
  if (dryRunCheck) dryRunCheck.checked = Boolean(dryRun);

  const headerDryKnob = document.getElementById('headerDryRunKnob');
  const headerDryToggle = document.getElementById('headerDryRunToggle');
  if (headerDryKnob && headerDryToggle) {
    if (dryRun) {
      headerDryToggle.classList.replace('bg-slate-300', 'bg-blue-600');
      headerDryKnob.style.transform = 'translateX(16px)';
    } else {
      headerDryToggle.classList.replace('bg-blue-600', 'bg-slate-300');
      headerDryKnob.style.transform = 'translateX(0px)';
    }
  }

  const allowGroupsCheck = document.getElementById('overviewAllowGroupsCheck');
  if (allowGroupsCheck) allowGroupsCheck.checked = Boolean(allowGroups);
}

async function connectWhatsApp() {
  const btn = document.getElementById('waConnectBtn');
  const quickBtn = document.getElementById('quickConnectBtn');
  setBtnLoading(btn, true, 'Connecting...');
  setBtnLoading(quickBtn, true, 'Connecting...');
  try {
    showToast('Starting WhatsApp connection...', 'info');
    await api('/whatsapp/connect', { method: 'POST' });
    fetchWhatsAppStatus();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBtnLoading(btn, false);
    setBtnLoading(quickBtn, false);
  }
}

async function disconnectWhatsApp() {
  const btn = document.getElementById('waDisconnectBtn');
  const quickBtn = document.getElementById('quickDisconnectBtn');
  setBtnLoading(btn, true, 'Disconnecting...');
  setBtnLoading(quickBtn, true, 'Disconnecting...');
  try {
    showToast('Disconnecting WhatsApp...', 'info');
    await api('/whatsapp/disconnect', { method: 'POST' });
    fetchWhatsAppStatus();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBtnLoading(btn, false);
    setBtnLoading(quickBtn, false);
  }
}

async function confirmLogoutWhatsApp() {
  if (!confirm('Are you sure you want to unlink WhatsApp and purge all stored session credentials?')) return;
  const btn = document.getElementById('waLogoutBtn');
  setBtnLoading(btn, true, 'Unlinking...');
  try {
    await api('/whatsapp/logout', { method: 'POST' });
    showToast('WhatsApp device unlinked successfully.', 'info');
    fetchWhatsAppStatus();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

async function toggleDryRun() {
  const current = state.waStatus.dryRun;
  try {
    await api('/config/whatsapp', {
      method: 'PUT',
      body: JSON.stringify({ whatsappDryRun: !current })
    });
    state.waStatus.dryRun = !current;
    updateWhatsAppUI();
    showToast(`WhatsApp Dry-Run is now ${!current ? 'ENABLED (Safe)' : 'DISABLED (Live)'}`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleAllowGroups() {
  const current = state.waStatus.allowGroups;
  try {
    await api('/config/whatsapp', {
      method: 'PUT',
      body: JSON.stringify({ allowGroups: !current })
    });
    state.waStatus.allowGroups = !current;
    updateWhatsAppUI();
    showToast(`Group messages are now ${!current ? 'ALLOWED' : 'IGNORED'}`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function toggleAiEnabled() {
  const check = document.getElementById('overviewAiEnabledCheck');
  try {
    await api('/config/ai', {
      method: 'PUT',
      body: JSON.stringify({ aiResponseEnabled: check.checked })
    });
    showToast(`AI responses ${check.checked ? 'Enabled' : 'Disabled'}`, 'info');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================
// Module 2: Contact Access Control & Whitelist
// ==========================================
async function fetchContacts() {
  try {
    const statusParam = state.contactsFilter === 'ALL' ? '' : `status=${state.contactsFilter}`;
    const searchParam = state.contactsSearch ? `search=${encodeURIComponent(state.contactsSearch)}` : '';
    const query = [statusParam, searchParam].filter(Boolean).join('&');

    const [contactsRes, pendingRes, statsRes] = await Promise.all([
      api(`/contacts?${query}`),
      api('/contacts/pending'),
      api('/contacts/statistics')
    ]);

    state.contacts = contactsRes.data?.items || [];
    state.pendingContacts = pendingRes.data?.items || [];

    updateContactsUI(statsRes.data);
  } catch (err) {
    console.warn('Error loading contacts:', err.message);
  }
}

function updateContactsUI(stats) {
  // Stats Counters
  const countEl = document.getElementById('cardApprovedContactsCount');
  if (countEl && stats) countEl.textContent = stats.approved ?? 0;

  const pendingBadge = document.getElementById('pendingContactsBadge');
  const pendingPill = document.getElementById('cardPendingPill');
  const pendingAlert = document.getElementById('overviewPendingAlert');
  const pendingTriageSection = document.getElementById('pendingTriageSection');
  const pendingCountText = document.getElementById('overviewPendingCountText');

  const pendingCount = state.pendingContacts.length;

  if (pendingBadge) {
    pendingBadge.textContent = pendingCount;
    pendingBadge.classList.toggle('hidden', pendingCount === 0);
  }
  if (pendingPill) {
    pendingPill.textContent = `${pendingCount} pending`;
    pendingPill.classList.toggle('hidden', pendingCount === 0);
  }
  if (pendingAlert) {
    pendingAlert.classList.toggle('hidden', pendingCount === 0);
    if (pendingCountText) pendingCountText.textContent = `${pendingCount} unknown user${pendingCount > 1 ? 's' : ''}`;
  }
  if (pendingTriageSection) {
    pendingTriageSection.classList.toggle('hidden', pendingCount === 0);
  }

  // Render Triage Queue
  const triageList = document.getElementById('pendingTriageList');
  if (triageList) {
    if (pendingCount === 0) {
      triageList.innerHTML = '';
    } else {
      triageList.innerHTML = state.pendingContacts.map(c => `
        <div class="p-3 bg-white rounded-lg border border-amber-200 flex items-center justify-between">
          <div>
            <div class="font-semibold text-xs text-slate-900">${escapeHtml(c.pushName || 'Unknown Sender')}</div>
            <div class="text-[11px] font-mono text-slate-500">${escapeHtml(c.phoneNumber || c.contactId)}</div>
          </div>
          <div class="flex items-center gap-2">
            <button onclick="approveContact('${c.contactId}')" class="btn btn-success btn-sm">Approve</button>
            <button onclick="rejectContact('${c.contactId}')" class="btn btn-danger btn-sm">Reject</button>
          </div>
        </div>
      `).join('');
    }
  }

  // Render Main Table
  const tableBody = document.getElementById('contactsTableBody');
  if (tableBody) {
    if (state.contacts.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="6" class="px-5 py-8 text-center text-slate-400">No contacts found matching filter.</td></tr>`;
      return;
    }

    tableBody.innerHTML = state.contacts.map(c => `
      <tr class="hover:bg-slate-50/50 transition">
        <td class="px-5 py-3.5 font-medium text-slate-900">${escapeHtml(c.pushName || '—')}</td>
        <td class="px-5 py-3.5 font-mono text-slate-800">${escapeHtml(c.phoneNumber || '—')}</td>
        <td class="px-5 py-3.5"><span class="badge badge-${c.status.toLowerCase()}">${c.status}</span></td>
        <td class="px-5 py-3.5 font-mono text-slate-400 max-w-[140px] truncate" title="${c.contactId}">${c.contactId}</td>
        <td class="px-5 py-3.5 text-slate-500">${c.lastSeenAt ? new Date(c.lastSeenAt).toLocaleString() : 'Never'}</td>
        <td class="px-4 py-3 text-right space-x-1">
          ${c.status === 'PENDING' ? `
            <button onclick="approveContact('${c.contactId}')" class="btn btn-success btn-sm">Approve</button>
            <button onclick="rejectContact('${c.contactId}')" class="btn btn-danger btn-sm">Reject</button>
          ` : c.status === 'APPROVED' ? `
            <button onclick="revokeContact('${c.contactId}')" class="btn btn-secondary btn-sm text-amber-600">Revoke</button>
            <button onclick="deleteContact('${c.contactId}')" class="btn btn-secondary btn-sm text-rose-600">Delete</button>
          ` : `
            <button onclick="approveContact('${c.contactId}')" class="btn btn-secondary btn-sm text-emerald-600">Re-approve</button>
            <button onclick="deleteContact('${c.contactId}')" class="btn btn-secondary btn-sm text-rose-600">Delete</button>
          `}
        </td>
      </tr>
    `).join('');
  }
}

function filterContacts(status) {
  state.contactsFilter = status;
  document.querySelectorAll('.contact-filter-tab').forEach(b => {
    const isAct = b.getAttribute('data-status') === status;
    if (isAct) {
      b.className = 'contact-filter-tab px-3 py-1.5 rounded-lg font-semibold bg-blue-50 text-blue-700';
    } else {
      b.className = 'contact-filter-tab px-3 py-1.5 rounded-lg font-semibold text-slate-600 hover:bg-slate-100';
    }
  });
  fetchContacts();
}

let contactSearchTimer;
function searchContacts(val) {
  clearTimeout(contactSearchTimer);
  contactSearchTimer = setTimeout(() => {
    state.contactsSearch = val.trim();
    fetchContacts();
  }, 300);
}

async function approveContact(id) {
  try {
    await api(`/contacts/${id}/approve`, { method: 'POST' });
    showToast('Contact approved successfully!', 'success');
    fetchContacts();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function rejectContact(id) {
  try {
    await api(`/contacts/${id}/reject`, { method: 'POST' });
    showToast('Contact rejected.', 'info');
    fetchContacts();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function revokeContact(id) {
  try {
    await api(`/contacts/${id}/revoke`, { method: 'POST' });
    showToast('Contact authorization revoked.', 'info');
    fetchContacts();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteContact(id) {
  if (!confirm('Delete this contact record? (Their conversation memory will still be preserved).')) return;
  try {
    await api(`/contacts/${id}`, { method: 'DELETE' });
    showToast('Contact deleted.', 'info');
    fetchContacts();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function showManualAddContactModal() {
  document.getElementById('manualAddContactModal')?.classList.remove('hidden');
}

async function handleManualAddContact(e) {
  e.preventDefault();
  const btn = document.getElementById('addContactSubmitBtn');
  setBtnLoading(btn, true, 'Approving...');
  const identifier = document.getElementById('manualContactIdentifier').value.trim();
  const pushName = document.getElementById('manualContactPushName').value.trim();

  try {
    await api('/contacts/manual-add', {
      method: 'POST',
      body: JSON.stringify({ identifier, pushName })
    });
    closeModal('manualAddContactModal');
    showToast(`Added and approved contact: ${identifier}`, 'success');
    fetchContacts();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

// ==========================================
// Module 3: AI Provider & Model Router
// ==========================================
async function fetchModelRouting() {
  try {
    const res = await api('/ai/models');
    if (res.success && res.data) {
      if (Array.isArray(res.data)) {
        state.availableModels = res.data;
        const primary = res.data.find(m => m.isPrimaryText)?.id || 'openai/gpt-oss-120b';
        const fallbacks = res.data.filter(m => m.isFallback).map(m => m.id);
        const vision = res.data.find(m => m.isVision)?.id || 'qwen/qwen3.8-27b';
        state.modelRouting = { text: [primary, ...fallbacks], image: [vision] };
        state.fallbackChain = [...fallbacks];
      } else {
        state.availableModels = res.data.availableModels || [];
        state.modelRouting = res.data.active || {
          text: [res.data.primaryTextModel, ...(res.data.fallbackTextModels || [])].filter(Boolean),
          image: [res.data.visionModel].filter(Boolean)
        };
        state.fallbackChain = [...(res.data.fallbackTextModels || (state.modelRouting.text || []).slice(1))];
      }

      updateModelRoutingUI();
    }
  } catch (err) {
    console.warn('Error loading models:', err.message);
  }
}

function updateModelRoutingUI() {
  const primarySelect = document.getElementById('selectPrimaryModel');
  const visionSelect = document.getElementById('selectVisionModel');
  const primaryCardName = document.getElementById('cardPrimaryModelName');

  const primaryModel = state.modelRouting.text?.[0] || 'openai/gpt-oss-120b';
  const visionModel = state.modelRouting.image?.[0] || 'qwen/qwen3.8-27b';

  if (primaryCardName) primaryCardName.textContent = primaryModel;

  const modelsList = state.availableModels.length > 0
    ? state.availableModels
    : [
        { id: 'openai/gpt-oss-120b', name: 'OpenAI GPT-OSS 120B (Reasoning)', contextWindow: '128k' },
        { id: 'openai/gpt-oss-20b', name: 'OpenAI GPT-OSS 20B (Fast)', contextWindow: '128k' },
        { id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B (Vision & Text)', contextWindow: '128k', supportsVision: true },
        { id: 'allam-2-7b', name: 'Allam 2 7B', contextWindow: '4k' }
      ];

  if (primarySelect) {
    primarySelect.innerHTML = modelsList
      .filter(m => !m.visionOnly)
      .map(m => `<option value="${m.id}" ${m.id === primaryModel ? 'selected' : ''}>${m.name || m.id} (${m.contextWindow || '128k'})</option>`)
      .join('');
  }

  if (visionSelect) {
    const visionCandidates = modelsList.filter(m => m.supportsVision || m.isVision || m.id.includes('qwen') || m.id.includes('vision'));
    visionSelect.innerHTML = (visionCandidates.length > 0 ? visionCandidates : [{ id: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B (Vision)' }])
      .map(m => `<option value="${m.id}" ${m.id === visionModel ? 'selected' : ''}>${m.name || m.id}</option>`)
      .join('');
  }

  renderFallbackChain();
}

function renderFallbackChain() {
  const container = document.getElementById('fallbackModelsList');
  if (!container) return;

  if (state.fallbackChain.length === 0) {
    container.innerHTML = '<div class="text-xs text-slate-400 italic">No fallbacks configured (requests fail on primary outage).</div>';
    return;
  }

  container.innerHTML = state.fallbackChain.map((model, idx) => `
    <div class="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-mono text-slate-800">
      <span>${idx + 1}. ${escapeHtml(model)}</span>
      <button onclick="removeFallbackModel(${idx})" class="text-rose-600 hover:text-rose-700 font-bold p-1 leading-none">&times;</button>
    </div>
  `).join('');
}

function addFallbackModelPrompt() {
  const candidate = prompt('Enter Groq model ID to add to fallback chain:');
  if (candidate && candidate.trim()) {
    state.fallbackChain.push(candidate.trim());
    renderFallbackChain();
  }
}

function removeFallbackModel(idx) {
  state.fallbackChain.splice(idx, 1);
  renderFallbackChain();
}

async function saveModelRoutingConfig() {
  const btn = document.getElementById('saveRoutingBtn');
  setBtnLoading(btn, true, 'Saving...');
  const primary = document.getElementById('selectPrimaryModel')?.value;
  const vision = document.getElementById('selectVisionModel')?.value;

  const payload = {
    primaryTextModel: primary,
    fallbackTextModels: state.fallbackChain,
    visionModel: vision
  };

  try {
    await api('/ai/models', {
      method: 'PUT',
      body: JSON.stringify(payload)
    });
    showToast('Model preferences saved successfully!', 'success');
    fetchModelRouting();
    fetchModelHealth();
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

async function testGroqProvider() {
  const btn = document.getElementById('testProviderBtn');
  setBtnLoading(btn, true, 'Checking...');
  try {
    const res = await api('/ai/provider/test', { method: 'POST' });
    showToast(`API Key verified! Latency: ${res.data?.durationMs || 120}ms`, 'success');
  } catch (err) {
    showToast(`Verification failed: ${err.message}`, 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

async function fetchModelHealth() {
  try {
    const res = await api('/ai/models/health');
    const tableBody = document.getElementById('modelHealthTableBody');
    if (!tableBody) return;

    const data = res.data || {};
    const models = Object.entries(data);

    if (models.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="5" class="px-4 py-6 text-center text-slate-400">All models operating normally with zero recent errors.</td></tr>`;
      return;
    }

    tableBody.innerHTML = models.map(([id, info]) => `
      <tr class="hover:bg-slate-50/50 transition">
        <td class="px-4 py-3 font-semibold text-slate-900">${escapeHtml(id)}</td>
        <td class="px-4 py-3 text-slate-500">${info.role || 'Text'}</td>
        <td class="px-4 py-3">
          <span class="badge ${info.healthy ? 'badge-approved' : 'badge-rejected'}">${info.healthy ? 'HEALTHY' : 'DEGRADED'}</span>
        </td>
        <td class="px-4 py-3 text-slate-700">${info.failures || 0}</td>
        <td class="px-4 py-3 text-slate-500">${info.cooldownUntil ? new Date(info.cooldownUntil).toLocaleTimeString() : 'None'}</td>
      </tr>
    `).join('');
  } catch (err) {
    console.warn('Could not fetch model health:', err.message);
  }
}

async function runSandboxTest() {
  const promptInput = document.getElementById('sandboxPromptInput');
  const submitBtn = document.getElementById('sandboxSubmitBtn');
  const responseBox = document.getElementById('sandboxResponseBox');

  const text = promptInput?.value.trim();
  if (!text) return;

  setBtnLoading(submitBtn, true, 'Generating...');
  if (responseBox) {
    responseBox.classList.remove('hidden');
    responseBox.textContent = 'Generating answer with Groq...';
  }

  const targetModel = document.getElementById('selectPrimaryModel')?.value || 'openai/gpt-oss-120b';
  try {
    const res = await api('/ai/models/test', {
      method: 'POST',
      body: JSON.stringify({ modelId: targetModel, prompt: text })
    });
    if (responseBox) {
      responseBox.textContent = `Model: ${res.data?.modelId || targetModel} (${res.data?.durationMs || 0}ms)\n\n${res.data?.reply || 'No text returned'}`;
    }
  } catch (err) {
    if (responseBox) responseBox.textContent = `Error: ${err.message}`;
  } finally {
    setBtnLoading(submitBtn, false);
  }
}

// ==========================================
// Module 4: Conversations & Encrypted Memory
// ==========================================
async function fetchConversationsList() {
  try {
    const res = await api('/conversations');
    state.conversations = res.data?.items || [];

    const countCard = document.getElementById('cardConversationsCount');
    if (countCard) countCard.textContent = res.data?.total || state.conversations.length;

    renderConversationThreads();
  } catch (err) {
    console.warn('Error fetching conversations:', err.message);
  }
}

function renderConversationThreads() {
  const listEl = document.getElementById('conversationThreadList');
  if (!listEl) return;

  if (state.conversations.length === 0) {
    listEl.innerHTML = `<div class="p-6 text-center text-slate-400">No active conversations found.</div>`;
    return;
  }

  listEl.innerHTML = state.conversations.map(c => `
    <div onclick="selectConversation('${c.conversationId}')" class="p-3.5 cursor-pointer hover:bg-slate-50 transition border-l-2 ${c.conversationId === state.selectedConversationId ? 'bg-blue-50/80 border-blue-600' : 'border-transparent'}">
      <div class="flex items-center justify-between">
        <span class="font-semibold text-slate-900">${escapeHtml(c.pushName || c.phoneNumber || c.conversationId)}</span>
        <span class="text-[10px] text-slate-400 font-mono">${c.lastMessageAt ? new Date(c.lastMessageAt).toLocaleDateString() : ''}</span>
      </div>
      <div class="text-[11px] font-mono text-slate-500 truncate mt-0.5">${c.conversationId}</div>
      <div class="text-[10px] text-slate-400 mt-1">${c.messageCount || 0} messages stored</div>
    </div>
  `).join('');
}

let conversationSearchTimer;
function searchConversations(val) {
  clearTimeout(conversationSearchTimer);
  conversationSearchTimer = setTimeout(() => {
    const q = val.trim().toLowerCase();
    const listEl = document.getElementById('conversationThreadList');
    if (!listEl) return;

    const filtered = state.conversations.filter(c => 
      c.conversationId.toLowerCase().includes(q) ||
      (c.pushName && c.pushName.toLowerCase().includes(q)) ||
      (c.phoneNumber && c.phoneNumber.includes(q))
    );

    if (filtered.length === 0) {
      listEl.innerHTML = `<div class="p-4 text-center text-slate-400">No matching threads.</div>`;
      return;
    }

    listEl.innerHTML = filtered.map(c => `
      <div onclick="selectConversation('${c.conversationId}')" class="p-3.5 cursor-pointer hover:bg-slate-50 transition">
        <div class="font-semibold text-slate-900">${escapeHtml(c.pushName || c.phoneNumber || c.conversationId)}</div>
        <div class="text-[11px] font-mono text-slate-500 truncate">${c.conversationId}</div>
      </div>
    `).join('');
  }, 250);
}

async function selectConversation(id) {
  state.selectedConversationId = id;
  renderConversationThreads();

  const titleEl = document.getElementById('inspectorThreadTitle');
  const idEl = document.getElementById('inspectorThreadId');
  const actionsEl = document.getElementById('inspectorActions');
  const messagesArea = document.getElementById('inspectorMessagesArea');

  if (titleEl) titleEl.textContent = 'Conversation Inspector';
  if (idEl) idEl.textContent = id;
  if (actionsEl) actionsEl.classList.remove('hidden');

  if (messagesArea) messagesArea.innerHTML = '<div class="text-center text-slate-400 text-xs py-12">Decrypting conversation messages...</div>';

  try {
    const res = await api(`/conversations/${encodeURIComponent(id)}/messages`);
    const messages = res.data?.messages || [];

    if (messages.length === 0) {
      messagesArea.innerHTML = '<div class="text-center text-slate-400 text-xs py-12">This conversation has no stored messages (or was cleared).</div>';
      return;
    }

    messagesArea.innerHTML = messages.map(m => {
      const isUser = m.role === 'user';
      return `
        <div class="flex flex-col ${isUser ? 'items-end' : 'items-start'}">
          <div class="text-[10px] text-slate-400 mb-1 px-1">${isUser ? 'User' : 'Valtry Assistant'}</div>
          <div class="${isUser ? 'chat-bubble-user' : 'chat-bubble-assistant'} whitespace-pre-wrap">${escapeHtml(m.content)}</div>
        </div>
      `;
    }).join('');

    messagesArea.scrollTop = messagesArea.scrollHeight;
  } catch (err) {
    if (messagesArea) messagesArea.innerHTML = `<div class="p-4 text-center text-rose-500 text-xs">Error decrypting: ${err.message}</div>`;
  }
}

async function confirmResetConversation() {
  if (!state.selectedConversationId) return;
  if (!confirm(`Clear all conversation memory for ${state.selectedConversationId}?`)) return;

  try {
    await api(`/conversations/${encodeURIComponent(state.selectedConversationId)}/reset`, { method: 'POST' });
    showToast('Conversation memory cleared!', 'success');
    selectConversation(state.selectedConversationId);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function confirmDeleteConversation() {
  if (!state.selectedConversationId) return;
  if (!confirm(`Permanently delete conversation record for ${state.selectedConversationId}?`)) return;

  try {
    await api(`/conversations/${encodeURIComponent(state.selectedConversationId)}`, { method: 'DELETE' });
    showToast('Conversation deleted.', 'info');
    state.selectedConversationId = null;
    document.getElementById('inspectorActions')?.classList.add('hidden');
    document.getElementById('inspectorMessagesArea').innerHTML = '<div class="text-center text-slate-400 text-xs py-16">Select a thread on the left.</div>';
    fetchConversationsList();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================
// Module 5: Telemetry & Audit Logs
// ==========================================
async function fetchAuditLogs() {
  try {
    const res = await api('/dashboard/activity');
    const tableBody = document.getElementById('auditLogsTableBody');
    if (!tableBody) return;

    const items = res.data?.items || [];
    if (items.length === 0) {
      tableBody.innerHTML = `<tr><td colspan="4" class="px-3 py-4 text-center text-slate-400">No audit events recorded yet.</td></tr>`;
      return;
    }

    tableBody.innerHTML = items.map(log => `
      <tr class="hover:bg-slate-50/50 transition">
        <td class="px-4 py-2.5 text-slate-500">${new Date(log.created_at || Date.now()).toLocaleTimeString()}</td>
        <td class="px-4 py-2.5 font-semibold text-slate-900">${escapeHtml(log.actor || 'system')}</td>
        <td class="px-4 py-2.5 text-blue-600 font-medium">${escapeHtml(log.action || 'event')}</td>
        <td class="px-4 py-2.5 text-slate-400">${escapeHtml(log.ip_address || '127.0.0.1')}</td>
      </tr>
    `).join('');
  } catch (err) {
    console.warn('Error loading audit logs:', err.message);
  }
}

async function fetchSystemInfo() {
  try {
    const res = await api('/system/info');
    const info = res.data || {};

    const verEl = document.getElementById('sysInfoVersion');
    if (verEl) verEl.textContent = info.version || '0.2.0';

    const nodeEl = document.getElementById('sysInfoNode');
    if (nodeEl) nodeEl.textContent = info.nodeVersion || process?.version || 'Node.js 22+';

    const uptimeEl = document.getElementById('sysInfoUptime');
    if (uptimeEl) {
      const sec = info.uptimeSeconds || 0;
      uptimeEl.textContent = `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m ${Math.floor(sec % 60)}s`;
    }

    const memEl = document.getElementById('sysInfoMemory');
    if (memEl && info.memory) {
      memEl.textContent = `${(info.memory.heapUsed / 1024 / 1024).toFixed(1)} MB / ${(info.memory.heapTotal / 1024 / 1024).toFixed(1)} MB`;
    }
  } catch (err) {
    console.warn('Error loading system info:', err.message);
  }
}

// ==========================================
// Module 6: Settings & Runtime Config
// ==========================================
async function fetchRuntimeConfig() {
  try {
    const res = await api('/config');
    state.runtimeConfig = res.data || {};

    const ai = state.runtimeConfig.ai || {};
    const wa = state.runtimeConfig.whatsapp || {};
    const resp = state.runtimeConfig.response || {};

    const tempEl = document.getElementById('cfgAiTemperature');
    if (tempEl) tempEl.value = ai.temperature ?? 0.7;

    const tokensEl = document.getElementById('cfgAiMaxTokens');
    if (tokensEl) tokensEl.value = ai.maxTokens ?? 1024;

    const imgBytesEl = document.getElementById('cfgAiMaxImageBytes');
    if (imgBytesEl) imgBytesEl.value = ai.maxImageBytes ?? 5242880;

    const greetingEl = document.getElementById('cfgGreetingPrefix');
    if (greetingEl) greetingEl.value = resp.greetingPrefix ?? '';

    const discEl = document.getElementById('cfgDisclaimerSuffix');
    if (discEl) discEl.value = resp.disclaimerSuffix ?? '';

    const recEl = document.getElementById('cfgReconnectInterval');
    if (recEl) recEl.value = wa.reconnectIntervalMs ?? 5000;
  } catch (err) {
    console.warn('Error fetching runtime config:', err.message);
  }
}

async function saveAiSettings() {
  const btn = document.getElementById('saveAiBtn');
  setBtnLoading(btn, true, 'Saving...');
  const temperature = parseFloat(document.getElementById('cfgAiTemperature')?.value || '0.7');
  const maxTokens = parseInt(document.getElementById('cfgAiMaxTokens')?.value || '1024', 10);
  const maxImageBytes = parseInt(document.getElementById('cfgAiMaxImageBytes')?.value || '5242880', 10);

  try {
    await api('/config/ai', {
      method: 'PUT',
      body: JSON.stringify({ temperature, maxTokens, maxImageBytes })
    });
    showToast('AI Settings updated successfully.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

async function saveWhatsAppSettings() {
  const btn = document.getElementById('saveWaBtn');
  setBtnLoading(btn, true, 'Saving...');
  const greetingPrefix = document.getElementById('cfgGreetingPrefix')?.value || '';
  const disclaimerSuffix = document.getElementById('cfgDisclaimerSuffix')?.value || '';
  const reconnectIntervalMs = parseInt(document.getElementById('cfgReconnectInterval')?.value || '5000', 10);

  try {
    await Promise.all([
      api('/config/response', {
        method: 'PUT',
        body: JSON.stringify({ greetingPrefix, disclaimerSuffix })
      }),
      api('/config/whatsapp', {
        method: 'PUT',
        body: JSON.stringify({ reconnectIntervalMs })
      })
    ]);
    showToast('WhatsApp & Formatting settings updated.', 'success');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    setBtnLoading(btn, false);
  }
}

async function resetRuntimeConfig() {
  if (!confirm('Reset all runtime parameters to factory default configuration?')) return;
  try {
    await api('/config/reset', { method: 'POST' });
    showToast('Runtime configuration reset to defaults.', 'info');
    fetchRuntimeConfig();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ==========================================
// Initialization
// ==========================================
function refreshAllData() {
  fetchWhatsAppStatus();
  fetchContacts();
  fetchModelRouting();
  fetchConversationsList();
  fetchAuditLogs();
}

window.addEventListener('DOMContentLoaded', async () => {
  await initAuth();
  initSocket();
  refreshAllData();
});
