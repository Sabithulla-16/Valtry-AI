import React, { useEffect } from 'react';
import { AlertTriangle, Trash2, Unlink, RotateCcw, X, ShieldAlert } from 'lucide-react';

export default function ConfirmModal({
  isOpen,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  danger = true,
  icon = 'alert',
  onConfirm,
  onClose
}) {
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const renderIcon = () => {
    switch (icon) {
      case 'trash':
        return <Trash2 className="w-6 h-6 text-rose-400" />;
      case 'unlink':
        return <Unlink className="w-6 h-6 text-rose-400" />;
      case 'reset':
        return <RotateCcw className="w-6 h-6 text-amber-400" />;
      case 'shield':
        return <ShieldAlert className="w-6 h-6 text-amber-400" />;
      default:
        return <AlertTriangle className="w-6 h-6 text-rose-400" />;
    }
  };

  const iconBg = danger 
    ? 'bg-rose-500/15 border-rose-500/30 text-rose-400' 
    : 'bg-amber-500/15 border-amber-500/30 text-amber-400';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/75 backdrop-blur-md animate-fade-in">
      <div 
        className="w-full max-w-md my-auto p-5 sm:p-7 relative rounded-3xl border border-slate-700/80 shadow-2xl animate-scale-up max-h-[90vh] overflow-y-auto" 
        style={{ 
          backgroundColor: 'var(--bg-surface)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.1)'
        }}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-xl text-secondary hover:text-primary hover:bg-subtle transition-colors"
          aria-label="Close dialog"
        >
          <X className="w-4 h-4" />
        </button>

        <div className="flex flex-col items-center text-center">
          <div className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-4 border ${iconBg}`}>
            {renderIcon()}
          </div>

          <h3 className="text-lg sm:text-xl font-bold tracking-tight mb-2" style={{ color: 'var(--text-primary)' }}>
            {title}
          </h3>

          <p className="text-xs sm:text-sm text-secondary mb-6 leading-relaxed max-w-sm break-words" style={{ color: 'var(--text-secondary)' }}>
            {message}
          </p>

          <div className="flex flex-col-reverse sm:grid sm:grid-cols-2 gap-2.5 sm:gap-3 w-full">
            <button
              type="button"
              onClick={onClose}
              className="clay-btn-base btn-size-md clay-btn-secondary w-full text-xs sm:text-sm font-semibold justify-center whitespace-normal text-center"
            >
              {cancelText}
            </button>
            <button
              type="button"
              onClick={() => {
                if (onConfirm) onConfirm();
                onClose();
              }}
              className={`clay-btn-base btn-size-md w-full text-xs sm:text-sm font-bold justify-center whitespace-normal text-center ${
                danger ? 'clay-btn-danger' : 'clay-btn-primary'
              }`}
            >
              {confirmText}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
