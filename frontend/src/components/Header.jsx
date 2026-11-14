import React, { useState, useRef, useEffect } from 'react';
import { 
  Zap, 
  ShieldCheck, 
  Sun, 
  Moon, 
  LogOut, 
  Key, 
  ChevronDown,
  Radio,
  User,
  Settings,
  ArrowRight
} from 'lucide-react';

export default function Header({ 
  socketConnected, 
  dryRun, 
  onToggleDryRun, 
  darkMode, 
  onToggleDarkMode, 
  adminUser, 
  onLogout,
  onChangePassword,
  onOpenSettings,
  onGoHome
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuOpen(false);
      }
    }
    if (menuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [menuOpen]);

  return (
    <header className="sticky top-0 z-40 w-full backdrop-blur-md border-b border-subtle transition-colors duration-200" 
            style={{ 
              backgroundColor: 'var(--bg-surface)', 
              borderColor: 'var(--border-subtle)',
              boxShadow: 'var(--md-elevation-1)'
            }}>
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
        
        {/* Brand & Identity */}
        <div 
          onClick={onGoHome}
          className="flex items-center gap-2.5 sm:gap-3 flex-shrink-0 cursor-pointer select-none group"
          title="Return to Overview Dashboard"
        >
          <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-2xl flex items-center justify-center text-white flex-shrink-0 group-hover:scale-105 transition-transform" 
               style={{ 
                 backgroundColor: 'var(--accent)', 
                 boxShadow: 'var(--clay-shadow-accent-btn)' 
               }}>
            <Zap className="w-5 h-5 fill-current" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 sm:gap-2">
              <span className="font-bold text-base sm:text-lg tracking-tight truncate group-hover:text-accent transition-colors" style={{ color: 'var(--text-primary)' }}>Valtry</span>
              <span className="hidden xs:inline font-bold text-base sm:text-lg tracking-tight" style={{ color: 'var(--text-primary)' }}>Console</span>
              <span className="text-[10px] font-mono font-bold px-2 py-0.5 rounded-full border border-subtle hidden sm:inline-block" 
                    style={{ 
                      backgroundColor: 'var(--bg-subtle)', 
                      color: 'var(--text-secondary)', 
                      borderColor: 'var(--border-subtle)'
                    }}>v0.2.0</span>
            </div>
            <p className="text-[11px] text-secondary hidden md:block" style={{ color: 'var(--text-secondary)' }}>Enterprise WhatsApp AI Assistant Bridge</p>
          </div>
        </div>

        {/* Top-Right Area: Live socket indicator & Consolidated Menu */}
        <div className="flex items-center gap-2 sm:gap-3 flex-shrink-0" ref={menuRef}>
          
          {/* Live Socket Dot Pill */}
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-semibold" style={{ 
            backgroundColor: socketConnected ? 'var(--emerald-subtle)' : 'var(--rose-subtle)',
            color: socketConnected ? 'var(--emerald)' : 'var(--rose)',
            borderColor: socketConnected ? 'var(--emerald-border)' : 'var(--rose-border)',
            boxShadow: 'var(--clay-shadow-button)'
          }}
          title={socketConnected ? 'WebSocket connection active' : 'WebSocket disconnected'}>
            <span className={`w-2 h-2 rounded-full flex-shrink-0 ${socketConnected ? 'bg-emerald animate-pulse-glow' : 'bg-rose'}`} 
                  style={{ backgroundColor: socketConnected ? 'var(--emerald)' : 'var(--rose)' }} />
            <span className="hidden sm:inline">{socketConnected ? 'Connected' : 'Offline'}</span>
          </div>

          {/* Consolidated Menu Trigger Button */}
          <div className="relative">
            <button
              type="button"
              onClick={() => setMenuOpen(!menuOpen)}
              className="clay-btn-base clay-btn-secondary h-9 sm:h-10 px-2.5 sm:px-3 text-xs flex items-center gap-2 transition-all"
              style={{
                boxShadow: menuOpen ? '0 0 0 2px var(--accent-ring)' : 'var(--clay-shadow-button)'
              }}
              aria-expanded={menuOpen}
              aria-label="User and settings menu"
            >
              <div className="w-6 h-6 rounded-full flex items-center justify-center text-white text-[11px] font-bold flex-shrink-0" 
                   style={{ backgroundColor: 'var(--accent)' }}>
                {adminUser?.username?.[0]?.toUpperCase() || 'A'}
              </div>
              <span className="font-semibold hidden sm:inline max-w-[100px] truncate" style={{ color: 'var(--text-primary)' }}>
                {adminUser?.username || 'Admin'}
              </span>
              <ChevronDown className={`w-3.5 h-3.5 text-secondary transition-transform duration-200 ${menuOpen ? 'rotate-180' : ''}`} style={{ color: 'var(--text-secondary)' }} />
            </button>

            {/* Consolidated Dropdown Menu Panel */}
            {menuOpen && (
              <div 
                className="absolute right-0 mt-2 w-72 sm:w-80 clay-card p-3 z-50 animate-scale-up border shadow-2xl"
                style={{ 
                  backgroundColor: 'var(--bg-surface)', 
                  borderColor: 'var(--border-strong)',
                  boxShadow: 'var(--md-elevation-3)'
                }}
              >
                {/* User Info Header */}
                <div className="flex items-center gap-3 p-2.5 rounded-xl border border-subtle mb-3" 
                     style={{ backgroundColor: 'var(--bg-subtle)', borderColor: 'var(--border-subtle)' }}>
                  <div className="w-9 h-9 rounded-xl flex items-center justify-center text-white text-sm font-bold flex-shrink-0" 
                       style={{ backgroundColor: 'var(--accent)' }}>
                    {adminUser?.username?.[0]?.toUpperCase() || 'A'}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold truncate" style={{ color: 'var(--text-primary)' }}>
                      {adminUser?.username || 'admin'}
                    </p>
                    <p className="text-[11px] text-secondary flex items-center gap-1" style={{ color: 'var(--text-secondary)' }}>
                      <User className="w-3 h-3" /> System Administrator
                    </p>
                  </div>
                </div>

                {/* System Controls Section */}
                <div className="space-y-1 mb-3">
                  <div className="px-2 py-1 text-[10px] font-bold uppercase tracking-wider text-secondary" style={{ color: 'var(--text-secondary)' }}>
                    Runtime Options
                  </div>

                  {/* Dry Run Simulation Toggle Option */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl hover:bg-subtle/60 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                           style={{ backgroundColor: dryRun ? 'var(--amber-subtle)' : 'var(--bg-subtle)' }}>
                        <ShieldCheck className="w-4 h-4" style={{ color: dryRun ? 'var(--amber)' : 'var(--text-secondary)' }} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>Dry Run Mode</p>
                        <p className="text-[10px] text-secondary truncate" style={{ color: 'var(--text-secondary)' }}>
                          {dryRun ? 'Simulating responses' : 'Live WhatsApp replies'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onToggleDryRun(!dryRun)}
                      className="clay-btn-base h-7 px-2.5 text-[11px] font-bold uppercase transition-all"
                      style={{
                        backgroundColor: dryRun ? 'var(--amber-subtle)' : 'var(--bg-subtle)',
                        color: dryRun ? 'var(--amber)' : 'var(--text-secondary)',
                        border: `1px solid ${dryRun ? 'var(--amber-border)' : 'var(--border-subtle)'}`
                      }}
                    >
                      {dryRun ? 'ON' : 'OFF'}
                    </button>
                  </div>

                  {/* Theme Switcher Option */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl hover:bg-subtle/60 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                           style={{ backgroundColor: 'var(--bg-subtle)' }}>
                        {darkMode ? (
                          <Moon className="w-4 h-4" style={{ color: 'var(--accent)' }} />
                        ) : (
                          <Sun className="w-4 h-4 text-amber" style={{ color: 'var(--amber)' }} />
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>Appearance</p>
                        <p className="text-[10px] text-secondary truncate" style={{ color: 'var(--text-secondary)' }}>
                          {darkMode ? 'Dark Theme' : 'Light Theme'}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={onToggleDarkMode}
                      className="clay-btn-base h-7 px-2.5 text-[11px] font-bold clay-btn-secondary transition-all"
                    >
                      {darkMode ? 'Light' : 'Dark'}
                    </button>
                  </div>

                  {/* Live WebSocket Status Row */}
                  <div className="flex items-center justify-between p-2.5 rounded-xl hover:bg-subtle/60 transition-colors">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
                           style={{ backgroundColor: socketConnected ? 'var(--emerald-subtle)' : 'var(--rose-subtle)' }}>
                        <Radio className="w-4 h-4" style={{ color: socketConnected ? 'var(--emerald)' : 'var(--rose)' }} />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-bold leading-tight" style={{ color: 'var(--text-primary)' }}>Socket Server</p>
                        <p className="text-[10px] text-secondary truncate" style={{ color: 'var(--text-secondary)' }}>
                          {socketConnected ? 'Synchronized live' : 'Reconnecting...'}
                        </p>
                      </div>
                    </div>
                    <span className="text-[11px] font-mono font-bold" style={{ color: socketConnected ? 'var(--emerald)' : 'var(--rose)' }}>
                      {socketConnected ? 'ONLINE' : 'OFFLINE'}
                    </span>
                  </div>
                </div>

                {/* Settings & Account Section */}
                <div className="border-t border-subtle pt-2 space-y-1" style={{ borderColor: 'var(--border-subtle)' }}>
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onOpenSettings(); }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 rounded-xl hover:bg-subtle transition-colors font-bold"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Settings className="w-3.5 h-3.5 text-accent" style={{ color: 'var(--accent)' }} />
                    <span>Settings & API Keys</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onChangePassword(); }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 rounded-xl hover:bg-subtle transition-colors font-medium"
                    style={{ color: 'var(--text-primary)' }}
                  >
                    <Key className="w-3.5 h-3.5 text-secondary" style={{ color: 'var(--text-secondary)' }} />
                    Change Admin Password
                  </button>
                  
                  <button
                    type="button"
                    onClick={() => { setMenuOpen(false); onLogout(); }}
                    className="w-full text-left px-3 py-2 text-xs flex items-center gap-2.5 rounded-xl hover:bg-rose-subtle/40 transition-colors font-bold text-rose"
                    style={{ color: 'var(--rose)' }}
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    Sign Out Console
                  </button>
                </div>
              </div>
            )}
          </div>

        </div>
      </div>
    </header>
  );
}
