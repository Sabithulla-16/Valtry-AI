import React, { useState, useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import Header from './components/Header';
import Toast from './components/Toast';
import AuthModal from './components/AuthModal';
import ConfirmModal from './components/ConfirmModal';

import OverviewTab from './components/tabs/OverviewTab';
import WhatsAppTab from './components/tabs/WhatsAppTab';
import ContactsTab from './components/tabs/ContactsTab';
import AiModelsTab from './components/tabs/AiModelsTab';
import ConversationsTab from './components/tabs/ConversationsTab';
import TelemetryTab from './components/tabs/TelemetryTab';
import SettingsTab from './components/tabs/SettingsTab';

import { api, getAccessToken, clearTokens } from './api';
import { getSocket, subscribeSocketEvent } from './socket';

const SECTION_BADGES = {
  overview: { short: 'Overview', full: 'Overview Dashboard' },
  whatsapp: { short: 'WhatsApp', full: 'WhatsApp Client' },
  contacts: { short: 'Contacts', full: 'Contacts & Access' },
  ai: { short: 'AI Models', full: 'AI Models & Prompts' },
  conversations: { short: 'Memory', full: 'Encrypted Memory Vault' },
  telemetry: { short: 'Telemetry', full: 'Telemetry & Event Log' },
  settings: { short: 'Settings', full: 'Settings & Security' }
};

export default function App() {
  const [darkMode, setDarkMode] = useState(() => {
    const saved = localStorage.getItem('valtry_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  const [activeTab, setActiveTab] = useState('overview');
  const [socketConnected, setSocketConnected] = useState(false);
  const [waStatus, setWaStatus] = useState(null);
  const [qrData, setQrData] = useState(null);
  const [dryRun, setDryRun] = useState(false);
  const [modelRouting, setModelRouting] = useState({
    primaryModel: 'openai/gpt-oss-120b',
    fallbackModels: ['openai/gpt-oss-20b'],
    visionModel: 'qwen/qwen3.8-27b'
  });

  const [adminUser, setAdminUser] = useState(null);
  const [authModal, setAuthModal] = useState({ isOpen: false, mode: 'login' });
  const [toasts, setToasts] = useState([]);

  // Apply dark mode class to html element
  useEffect(() => {
    if (darkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('valtry_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('valtry_theme', 'light');
    }
  }, [darkMode]);

  const showToast = (message, type = 'info', title = null) => {
    const id = Date.now() + Math.random().toString(36).substring(2, 6);
    setToasts((prev) => [...prev, { id, message, type, title }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4000);
  };

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Global In-App Confirmation Dialog (Replaces native browser window.confirm)
  const [confirmDialog, setConfirmDialog] = useState({
    isOpen: false,
    title: '',
    message: '',
    confirmText: 'Confirm',
    cancelText: 'Cancel',
    danger: true,
    icon: 'alert',
    onConfirm: () => {}
  });

  const showConfirm = ({
    title = 'Confirm Action',
    message = 'Are you sure you want to proceed?',
    confirmText = 'Confirm',
    cancelText = 'Cancel',
    danger = true,
    icon = 'alert',
    onConfirm = () => {}
  }) => {
    setConfirmDialog({
      isOpen: true,
      title,
      message,
      confirmText,
      cancelText,
      danger,
      icon,
      onConfirm
    });
  };

  // Check Auth Setup Status & Active Session
  useEffect(() => {
    const checkAuthStatus = async () => {
      try {
        const setupRes = await fetch('/api/v1/auth/setup-status', { method: 'POST' }).then(r => r.json());
        const isComplete = Boolean(setupRes.data?.isSetupComplete || setupRes.data?.configured);
        if (!isComplete) {
          setAuthModal({ isOpen: true, mode: 'setup' });
          return;
        }

        if (getAccessToken()) {
          try {
            const meRes = await api('/auth/me');
            if (meRes.data?.user) {
              setAdminUser(meRes.data.user);
            }
          } catch {
            setAuthModal({ isOpen: true, mode: 'login' });
          }
        } else {
          setAuthModal({ isOpen: true, mode: 'login' });
        }
      } catch (err) {
        console.warn('Auth check error:', err);
      }
    };
    checkAuthStatus();
  }, []);

  // Fetch initial WhatsApp status & AI model routing
  const refreshWhatsAppStatus = async () => {
    try {
      const res = await api('/whatsapp/status');
      if (res.data) {
        setWaStatus(res.data);
        setDryRun(Boolean(res.data.dryRun));
      }
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    refreshWhatsAppStatus();
    
    // Fetch models routing
    api('/ai/models').then(res => {
      if (res.data) {
        setModelRouting({
          primaryModel: res.data.active?.primaryModel || res.data.primaryTextModel || res.data.primaryModel || 'openai/gpt-oss-120b',
          fallbackModels: res.data.active?.fallbackModels || res.data.fallbackTextModels || res.data.fallbackModels || [],
          visionModel: res.data.active?.visionModel || res.data.visionModel || 'qwen/qwen3.8-27b'
        });
      }
    }).catch(() => {});
  }, []);

  // Setup Socket.IO Subscriptions
  useEffect(() => {
    const socket = getSocket();

    const onConnect = () => setSocketConnected(true);
    const onDisconnect = () => setSocketConnected(false);

    socket.on('connect', onConnect);
    socket.on('disconnect', onDisconnect);
    setSocketConnected(socket.connected);

    const unsubStatus = subscribeSocketEvent('whatsapp.status', (data) => {
      setWaStatus(data);
      if (data?.dryRun !== undefined) setDryRun(Boolean(data.dryRun));
    });

    const unsubQr = subscribeSocketEvent('whatsapp.qr', (data) => {
      setQrData(data);
    });

    const unsubConnected = subscribeSocketEvent('whatsapp.connected', (data) => {
      setQrData(null);
      refreshWhatsAppStatus();
      showToast('WhatsApp connected successfully!', 'success');
    });

    const unsubConfig = subscribeSocketEvent('config.updated', (data) => {
      if (data?.whatsapp?.whatsappDryRun !== undefined) {
        setDryRun(Boolean(data.whatsapp.whatsappDryRun));
      }
    });

    return () => {
      socket.off('connect', onConnect);
      socket.off('disconnect', onDisconnect);
      unsubStatus();
      unsubQr();
      unsubConnected();
      unsubConfig();
    };
  }, []);

  const handleToggleDryRun = async (newVal) => {
    try {
      await api('/config/whatsapp', {
        method: 'PATCH',
        body: JSON.stringify({ whatsappDryRun: newVal })
      });
      setDryRun(newVal);
      showToast(`Dry Run mode set to ${newVal ? 'ON (Simulated)' : 'OFF (Live Replies)'}`, 'info');
    } catch (err) {
      showToast(err.message || 'Failed to toggle dry run', 'error');
    }
  };

  const handleLogout = async () => {
    try {
      await api('/auth/logout', { method: 'POST' }).catch(() => {});
    } finally {
      clearTokens();
      setAdminUser(null);
      setAuthModal({ isOpen: true, mode: 'login' });
      showToast('Signed out of Valtry Console', 'info');
    }
  };

  return (
    <div className="min-h-screen flex flex-col transition-colors duration-200" style={{ backgroundColor: 'var(--bg-canvas)' }}>
      {/* Top Header */}
      <Header
        socketConnected={socketConnected}
        dryRun={dryRun}
        onToggleDryRun={handleToggleDryRun}
        darkMode={darkMode}
        onToggleDarkMode={() => setDarkMode(!darkMode)}
        adminUser={adminUser}
        onLogout={handleLogout}
        onChangePassword={() => setAuthModal({ isOpen: true, mode: 'change-password' })}
        onOpenSettings={() => setActiveTab('settings')}
        onGoHome={() => setActiveTab('overview')}
      />

      {/* Main Content Surface */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        
        {/* Sleek Subpage Navigation Bar - Guaranteed single-line on both mobile and desktop */}
        {activeTab !== 'overview' && (
          <div className="mb-6 flex flex-row items-center justify-between gap-2 pb-4 border-b border-subtle" 
               style={{ borderColor: 'var(--border-subtle)' }}>
            <button
              type="button"
              onClick={() => setActiveTab('overview')}
              className="clay-btn-base clay-btn-secondary h-8 sm:h-9 px-2.5 sm:px-3.5 text-xs font-bold inline-flex items-center gap-1.5 transition-all flex-shrink-0"
              title="Return to Overview Dashboard"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Back to Overview</span>
              <span className="sm:hidden">Overview</span>
            </button>

            <div className="flex items-center gap-1.5 min-w-0 flex-shrink-0">
              <span className="text-xs font-semibold text-secondary hidden sm:inline" style={{ color: 'var(--text-secondary)' }}>Section:</span>
              <span className="clay-badge clay-badge-indigo uppercase font-mono text-[11px] sm:text-xs font-bold px-2.5 sm:px-3 py-1 whitespace-nowrap">
                <span className="sm:hidden">{SECTION_BADGES[activeTab]?.short || activeTab}</span>
                <span className="hidden sm:inline">{SECTION_BADGES[activeTab]?.full || activeTab}</span>
              </span>
            </div>
          </div>
        )}

        {activeTab === 'overview' && (
          <OverviewTab
            onSwitchTab={setActiveTab}
            waStatus={waStatus}
            modelRouting={modelRouting}
            onShowToast={showToast}
          />
        )}
        {activeTab === 'whatsapp' && (
          <WhatsAppTab
            waStatus={waStatus}
            qrData={qrData}
            onRefreshStatus={refreshWhatsAppStatus}
            onShowToast={showToast}
            onConfirm={showConfirm}
          />
        )}
        {activeTab === 'contacts' && (
          <ContactsTab onShowToast={showToast} onConfirm={showConfirm} />
        )}
        {activeTab === 'ai' && (
          <AiModelsTab
            modelRouting={modelRouting}
            onUpdateRouting={setModelRouting}
            onShowToast={showToast}
          />
        )}
        {activeTab === 'conversations' && (
          <ConversationsTab onShowToast={showToast} onConfirm={showConfirm} />
        )}
        {activeTab === 'telemetry' && (
          <TelemetryTab onShowToast={showToast} />
        )}
        {activeTab === 'settings' && (
          <SettingsTab onShowToast={showToast} onConfirm={showConfirm} />
        )}
      </main>

      {/* Global Notifications */}
      <Toast toasts={toasts} onDismiss={dismissToast} />

      {/* In-App Confirmation Modal */}
      <ConfirmModal
        isOpen={confirmDialog.isOpen}
        title={confirmDialog.title}
        message={confirmDialog.message}
        confirmText={confirmDialog.confirmText}
        cancelText={confirmDialog.cancelText}
        danger={confirmDialog.danger}
        icon={confirmDialog.icon}
        onConfirm={confirmDialog.onConfirm}
        onClose={() => setConfirmDialog(prev => ({ ...prev, isOpen: false }))}
      />

      {/* Auth Modal (Login / Setup / Password Change) */}
      <AuthModal
        mode={authModal.mode}
        isOpen={authModal.isOpen}
        onClose={() => setAuthModal({ isOpen: false, mode: 'login' })}
        onAuthSuccess={(user) => {
          setAdminUser(user);
          setAuthModal({ isOpen: false, mode: 'login' });
          refreshWhatsAppStatus();
        }}
        onShowToast={showToast}
      />
    </div>
  );
}
