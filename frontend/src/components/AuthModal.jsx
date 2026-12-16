import React, { useState, useEffect } from 'react';
import { Lock, X, User, Key, ArrowRight, Eye, EyeOff } from 'lucide-react';
import { api, setTokens } from '../api';

export default function AuthModal({ mode = 'login', isOpen, onClose, onAuthSuccess, onShowToast }) {
  const [currentMode, setCurrentMode] = useState(mode);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);

  useEffect(() => {
    setCurrentMode(mode);
    if (!isOpen) {
      setPassword('');
      setNewPassword('');
      setCurrentPassword('');
      setShowPassword(false);
      setShowNewPassword(false);
      setShowCurrentPassword(false);
    }
  }, [mode, isOpen]);

  const resetForm = () => {
    setPassword('');
    setNewPassword('');
    setCurrentPassword('');
    setShowPassword(false);
    setShowNewPassword(false);
    setShowCurrentPassword(false);
  };

  const handleClose = () => {
    resetForm();
    onClose();
  };

  if (!isOpen) return null;

  const handleLogin = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      const res = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      if (res.data?.accessToken) {
        setTokens(res.data.accessToken, res.data.refreshToken);
        onShowToast('Logged in successfully', 'success');
        resetForm();
        onAuthSuccess(res.data.user);
        onClose();
      }
    } catch (err) {
      onShowToast(err.message || 'Login failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleCreateAccount = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      const endpoint = currentMode === 'setup' ? '/auth/setup' : '/auth/register';
      const res = await api(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username, password })
      });
      if (res.data?.accessToken) {
        setTokens(res.data.accessToken, res.data.refreshToken);
        onShowToast('Account created successfully', 'success');
        resetForm();
        onAuthSuccess(res.data.user);
        onClose();
      }
    } catch (err) {
      if (currentMode === 'setup' && err.message && err.message.toLowerCase().includes('already been completed')) {
        // Fallback to independent user registration
        try {
          const regRes = await api('/auth/register', {
            method: 'POST',
            body: JSON.stringify({ username, password })
          });
          if (regRes.data?.accessToken) {
            setTokens(regRes.data.accessToken, regRes.data.refreshToken);
            onShowToast('Account created successfully', 'success');
            resetForm();
            onAuthSuccess(regRes.data.user);
            onClose();
            return;
          }
        } catch (regErr) {
          onShowToast(regErr.message || 'Registration failed', 'error');
          return;
        }
      }
      onShowToast(err.message || 'Account creation failed', 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    try {
      setLoading(true);
      await api('/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword, newPassword })
      });
      onShowToast('Password changed successfully', 'success');
      resetForm();
      onClose();
    } catch (err) {
      onShowToast(err.message || 'Failed to change password', 'error');
    } finally {
      setLoading(false);
    }
  };

  const isCreateMode = currentMode === 'setup' || currentMode === 'register';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto bg-black/75 backdrop-blur-md animate-fade-in">
      <div
        className="w-full max-w-md p-5 sm:p-8 my-auto relative rounded-3xl border border-slate-700/80 shadow-2xl animate-scale-up max-h-[90vh] overflow-y-auto"
        style={{
          backgroundColor: 'var(--bg-surface)',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.7), inset 0 1px 0 rgba(255, 255, 255, 0.1)'
        }}
      >
        {currentMode === 'change-password' && (
          <button
            type="button"
            onClick={handleClose}
            className="absolute top-4 right-4 p-2 rounded-xl text-secondary hover:text-primary hover:bg-subtle transition-colors"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        )}

        {/* Modal Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-3.5 bg-gradient-to-tr from-indigo-600 to-indigo-500 text-white shadow-lg shadow-indigo-600/30 border border-indigo-400/30">
            <Lock className="w-5 h-5" />
          </div>
          <h3 className="text-lg sm:text-xl font-bold tracking-tight" style={{ color: 'var(--text-primary)' }}>
            {isCreateMode
              ? 'Create Valtry Account'
              : currentMode === 'change-password'
                ? 'Change Password'
                : 'Sign In to Valtry'}
          </h3>
          <p className="text-xs text-secondary mt-1 max-w-xs mx-auto" style={{ color: 'var(--text-secondary)' }}>
            {isCreateMode
              ? 'Choose a username and password to create your independent console account'
              : currentMode === 'change-password'
                ? 'Update your account password securely'
                : 'Enter your credentials to access the Valtry Console'}
          </p>
        </div>

        {/* Create Account / Initial Setup Form (No setup key required) */}
        {isCreateMode && (
          <form onSubmit={handleCreateAccount} className="space-y-4">
            <div>
              <label htmlFor="setup-username" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                <input
                  id="setup-username"
                  type="text"
                  placeholder="Choose a username (min 3 chars)"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  minLength={3}
                  style={{ paddingLeft: '2.75rem', paddingRight: '1rem' }}
                  className="clay-input clay-input-has-left-icon text-xs sm:text-sm font-medium"
                />
              </div>
            </div>

            <div>
              <label htmlFor="setup-password" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                Password
              </label>
              <div className="relative">
                <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                <input
                  id="setup-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Password (at least 8 characters)"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={8}
                  style={{ paddingLeft: '2.75rem', paddingRight: '2.75rem' }}
                  className="clay-input clay-input-has-left-icon clay-input-has-right-icon text-xs sm:text-sm font-medium"
                />
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors focus:outline-none select-none rounded-md"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="clay-btn-base btn-size-lg clay-btn-primary w-full text-xs sm:text-sm font-bold mt-2 shadow-lg shadow-indigo-600/25"
            >
              {loading ? 'Creating Account...' : 'Create Account'}
            </button>

            <div className="pt-3 border-t border-subtle text-center mt-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => setCurrentMode('login')}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl transition-all duration-150 inline-flex items-center gap-1.5 hover:bg-indigo-500/10 group border border-transparent hover:border-indigo-500/25"
                style={{ color: 'var(--accent)' }}
              >
                <span className="group-hover:underline">Already have an account? Sign in</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-1" />
              </button>
            </div>
          </form>
        )}

        {/* Login Mode Form */}
        {currentMode === 'login' && (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label htmlFor="login-username" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                Username
              </label>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                <input
                  id="login-username"
                  type="text"
                  placeholder="Enter your username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  required
                  style={{ paddingLeft: '2.75rem', paddingRight: '1rem' }}
                  className="clay-input clay-input-has-left-icon text-xs sm:text-sm font-medium"
                />
              </div>
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                Password
              </label>
              <div className="relative">
                <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  style={{ paddingLeft: '2.75rem', paddingRight: '2.75rem' }}
                  className="clay-input clay-input-has-left-icon clay-input-has-right-icon text-xs sm:text-sm font-medium"
                />
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors focus:outline-none select-none rounded-md"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="clay-btn-base btn-size-lg clay-btn-primary w-full text-xs sm:text-sm font-bold mt-2 shadow-lg shadow-indigo-600/25"
            >
              {loading ? 'Signing In...' : 'Sign In'}
            </button>

            <div className="pt-3 border-t border-subtle text-center mt-4" style={{ borderColor: 'var(--border-subtle)' }}>
              <button
                type="button"
                onClick={() => setCurrentMode('register')}
                className="text-xs font-semibold px-3 py-1.5 rounded-xl transition-all duration-150 inline-flex items-center gap-1.5 hover:bg-indigo-500/10 group border border-transparent hover:border-indigo-500/25"
                style={{ color: 'var(--accent)' }}
              >
                <span className="group-hover:underline">New user? Create an account</span>
                <ArrowRight className="w-3.5 h-3.5 transition-transform duration-150 group-hover:translate-x-1" />
              </button>
            </div>
          </form>
        )}

        {/* Change Password Form */}
        {currentMode === 'change-password' && (
          <form onSubmit={handleChangePassword} className="space-y-4">
            <div>
              <label htmlFor="current-password" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                Current Password
              </label>
              <div className="relative">
                <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                <input
                  id="current-password"
                  type={showCurrentPassword ? 'text' : 'password'}
                  placeholder="Enter current password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  style={{ paddingLeft: '2.75rem', paddingRight: '2.75rem' }}
                  className="clay-input clay-input-has-left-icon clay-input-has-right-icon text-xs sm:text-sm font-medium"
                />
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onClick={() => setShowCurrentPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors focus:outline-none select-none rounded-md"
                  aria-label={showCurrentPassword ? 'Hide password' : 'Show password'}
                >
                  {showCurrentPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="new-password" className="block text-xs font-bold mb-1.5" style={{ color: 'var(--text-primary)' }}>
                New Password
              </label>
              <div className="relative">
                <Key className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
                <input
                  id="new-password"
                  type={showNewPassword ? 'text' : 'password'}
                  placeholder="New password (at least 8 characters)"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  required
                  minLength={8}
                  style={{ paddingLeft: '2.75rem', paddingRight: '2.75rem' }}
                  className="clay-input clay-input-has-left-icon clay-input-has-right-icon text-xs sm:text-sm font-medium"
                />
                <button
                  type="button"
                  onMouseDown={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onClick={() => setShowNewPassword((v) => !v)}
                  className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-slate-200 transition-colors focus:outline-none select-none rounded-md"
                  aria-label={showNewPassword ? 'Hide password' : 'Show password'}
                >
                  {showNewPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="clay-btn-base btn-size-lg clay-btn-primary w-full text-xs sm:text-sm font-bold mt-2 shadow-lg shadow-indigo-600/25"
            >
              {loading ? 'Updating Password...' : 'Update Password'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
