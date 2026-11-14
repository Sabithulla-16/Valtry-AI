import React from 'react';
import { 
  LayoutDashboard, 
  MessageSquare, 
  Users, 
  Bot, 
  HardDrive, 
  Activity, 
  Settings 
} from 'lucide-react';

export default function NavTabs({ activeTab, onSelectTab }) {
  const tabs = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'whatsapp', label: 'WhatsApp', icon: MessageSquare },
    { id: 'contacts', label: 'Contacts', icon: Users },
    { id: 'ai', label: 'AI Models & Prompts', icon: Bot },
    { id: 'conversations', label: 'Memory', icon: HardDrive },
    { id: 'telemetry', label: 'Telemetry', icon: Activity },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  return (
    <div className="w-full border-b border-subtle/60 py-2 sm:py-3 transition-colors duration-200" style={{ borderColor: 'var(--border-subtle)' }}>
      <div className="max-w-7xl mx-auto px-2 sm:px-6 lg:px-8">
        <div className="overflow-x-auto no-scrollbar scroll-smooth">
          <nav className="inline-flex space-x-1.5 sm:space-x-2 p-1.5 rounded-2xl bg-subtle/70 border border-subtle min-w-max" 
               style={{ 
                 backgroundColor: 'var(--bg-subtle)', 
                 borderColor: 'var(--border-subtle)',
                 boxShadow: 'var(--clay-shadow-inset)'
               }}
               aria-label="Navigation Tabs">
            {tabs.map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => onSelectTab(tab.id)}
                  className={`clay-btn-base h-9 sm:h-10 px-3 sm:px-4 flex items-center gap-2 text-xs sm:text-sm font-bold transition-all ${
                    isActive ? 'clay-btn-primary' : 'hover:bg-surface text-secondary hover:text-primary'
                  }`}
                  style={{
                    backgroundColor: isActive ? 'var(--accent)' : 'transparent',
                    color: isActive ? '#ffffff' : 'var(--text-secondary)',
                    boxShadow: isActive ? 'var(--clay-shadow-accent-btn)' : 'none'
                  }}
                >
                  <Icon className="w-4 h-4 flex-shrink-0" style={{ color: isActive ? '#ffffff' : 'var(--text-secondary)' }} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </nav>
        </div>
      </div>
    </div>
  );
}
