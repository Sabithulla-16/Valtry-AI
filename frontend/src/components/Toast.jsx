import React from 'react';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';

export default function Toast({ toasts, onDismiss }) {
  if (!toasts || toasts.length === 0) return null;

  return (
    <div className="fixed bottom-5 right-5 z-50 flex flex-col gap-2 max-w-sm w-full pointer-events-none">
      {toasts.map((toast) => {
        const isSuccess = toast.type === 'success';
        const isError = toast.type === 'error';

        return (
          <div
            key={toast.id}
            className="pointer-events-auto flex items-start gap-3 p-3.5 rounded-xl border shadow-lg transition-all animate-slide-up"
            style={{
              backgroundColor: 'var(--bg-surface)',
              borderColor: isSuccess ? 'var(--emerald-border)' : isError ? 'var(--rose-border)' : 'var(--border-subtle)',
              boxShadow: 'var(--shadow-elevated)'
            }}
          >
            {isSuccess && <CheckCircle2 className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--emerald)' }} />}
            {isError && <AlertCircle className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--rose)' }} />}
            {!isSuccess && !isError && <Info className="w-5 h-5 flex-shrink-0" style={{ color: 'var(--accent)' }} />}

            <div className="flex-1 min-w-0">
              {toast.title && <p className="text-xs font-semibold leading-tight mb-0.5" style={{ color: 'var(--text-primary)' }}>{toast.title}</p>}
              <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>{toast.message}</p>
            </div>

            <button
              onClick={() => onDismiss(toast.id)}
              className="p-1 rounded text-secondary hover:text-primary transition-colors"
              style={{ color: 'var(--text-tertiary)' }}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
