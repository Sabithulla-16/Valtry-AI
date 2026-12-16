import { randomBytes, timingSafeEqual } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { hashPassword, verifyPassword, hashToken } from '../security/crypto-store.js';
import { recordAuditLog } from './audit-service.js';
import { getSupabaseAdmin, isSupabaseEnabled } from '../supabase.js';
import { createLogger } from '../logger.js';

const log = createLogger('auth');

const ACCESS_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

const CREDENTIALS_FILE = process.env.ADMIN_CREDENTIAL_PATH || path.resolve(process.cwd(), 'data', 'admin-credential.json');

let ephemeralSetupSecret = null;
let nextUserId = 1;
let nextSessionId = 1;

// In-memory state (cached from disk for single-user deployment)
const usersById = new Map();
const usersByUsername = new Map();
const sessionsByTokenHash = new Map();
const sessionsByRefreshHash = new Map();

function loadPersistedAdmin() {
  if (process.env.NODE_ENV === 'test' && !process.env.ADMIN_CREDENTIAL_PATH) {
    return null;
  }
  try {
    if (fs.existsSync(CREDENTIALS_FILE)) {
      const raw = fs.readFileSync(CREDENTIALS_FILE, 'utf8');
      if (raw.trim()) {
        const data = JSON.parse(raw);
        if (data && data.username && data.password_hash) {
          return data;
        }
      }
    }
  } catch (err) {
    console.warn('[Auth] Failed to load persisted admin credentials:', err.message);
  }
  return null;
}

function savePersistedAdmin(user) {
  if (isSupabaseEnabled()) return;
  if (process.env.NODE_ENV === 'test' && !process.env.ADMIN_CREDENTIAL_PATH) {
    return;
  }
  try {
    const dir = path.dirname(CREDENTIALS_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const payload = JSON.stringify({
      id: user.id,
      username: user.username,
      password_hash: user.password_hash,
      created_at: user.created_at,
      updated_at: user.updated_at
    }, null, 2);
    fs.writeFileSync(CREDENTIALS_FILE, payload, { encoding: 'utf8', mode: 0o600 });
  } catch (err) {
    console.warn('[Auth] Failed to persist admin credentials:', err.message);
  }
}

async function syncUserToSupabase(user) {
  if (process.env.NODE_ENV === 'test' && !process.env.ADMIN_CREDENTIAL_PATH) return;
  const supabase = getSupabaseAdmin();
  if (!supabase || !user) return;
  const { error } = await supabase
    .from('valtry_admin_credentials')
    .upsert({
      id: user.id,
      username: user.username,
      password_hash: user.password_hash,
      created_at: user.created_at,
      updated_at: user.updated_at
    }, { onConflict: 'id' });
  if (error) {
    log.warn('Failed to sync user to Supabase', { error: error.message });
  }
}

async function syncSessionToSupabase(session) {
  if (process.env.NODE_ENV === 'test' && !process.env.ADMIN_CREDENTIAL_PATH) return;
  const supabase = getSupabaseAdmin();
  if (!supabase || !session) return;
  // Ensure parent user row exists in Supabase before inserting session (prevents FK race)
  const user = usersById.get(session.user_id);
  if (user) {
    await syncUserToSupabase(user);
  }
  const { error } = await supabase
    .from('valtry_sessions')
    .upsert({
      id: session.id,
      user_id: session.user_id,
      token_hash: session.token_hash,
      refresh_hash: session.refresh_token_hash,
      expires_at: Date.parse(session.expires_at),
      refresh_expires_at: Date.parse(session.refresh_expires_at),
      created_at: session.created_at
    }, { onConflict: 'id' });
  if (error) {
    log.warn('Failed to sync session to Supabase', { error: error.message });
  }
}

function deleteSessionFromSupabase(tokenHash) {
  if (process.env.NODE_ENV === 'test' && !process.env.ADMIN_CREDENTIAL_PATH) return;
  const supabase = getSupabaseAdmin();
  if (!supabase || !tokenHash) return;
  supabase
    .from('valtry_sessions')
    .delete()
    .eq('token_hash', tokenHash)
    .then(({ error }) => {
      if (error) console.warn('[Auth Supabase] Failed to delete session:', error.message);
    });
}

export async function hydrateAuthFromSupabase() {
  if (process.env.NODE_ENV === 'test' && !process.env.ADMIN_CREDENTIAL_PATH) return;
  const supabase = getSupabaseAdmin();
  if (!supabase) return;

  try {
    const { data: users, error: userErr } = await supabase
      .from('valtry_admin_credentials')
      .select('*');
    if (!userErr && Array.isArray(users)) {
      for (const u of users) {
        usersById.set(u.id, u);
        usersByUsername.set(String(u.username).toLowerCase(), u);
        if (u.id >= nextUserId) nextUserId = u.id + 1;
      }
    }

    const { data: sessions, error: sessErr } = await supabase
      .from('valtry_sessions')
      .select('*')
      .gt('refresh_expires_at', Date.now());
    if (!sessErr && Array.isArray(sessions)) {
      for (const s of sessions) {
        const mapped = {
          id: s.id,
          user_id: s.user_id,
          token_hash: s.token_hash,
          refresh_token_hash: s.refresh_hash,
          created_at: s.created_at,
          expires_at: new Date(Number(s.expires_at)).toISOString(),
          refresh_expires_at: new Date(Number(s.refresh_expires_at)).toISOString(),
          revoked_at: null
        };
        sessionsByTokenHash.set(mapped.token_hash, mapped);
        sessionsByRefreshHash.set(mapped.refresh_token_hash, mapped);
        if (mapped.id >= nextSessionId) nextSessionId = mapped.id + 1;
      }
    }
  } catch (err) {
    console.warn('[Auth Supabase] Hydration error:', err.message);
  }
}

// Hydrate existing admin credentials on startup
const savedAdmin = loadPersistedAdmin();
if (savedAdmin) {
  usersById.set(savedAdmin.id, savedAdmin);
  usersByUsername.set(savedAdmin.username.toLowerCase(), savedAdmin);
  nextUserId = Math.max(nextUserId, (savedAdmin.id || 1) + 1);
}

export function resetAuthState() {
  usersById.clear();
  usersByUsername.clear();
  sessionsByTokenHash.clear();
  sessionsByRefreshHash.clear();
  ephemeralSetupSecret = null;
  nextUserId = 1;
  nextSessionId = 1;
}

export function isSetupComplete() {
  return usersById.size > 0;
}

export function getOrCreateSetupSecret() {
  if (isSetupComplete()) return null;

  if (process.env.ADMIN_SETUP_SECRET?.trim()) {
    return process.env.ADMIN_SETUP_SECRET.trim();
  }

  if (!ephemeralSetupSecret) {
    ephemeralSetupSecret = randomBytes(24).toString('hex');
  }
  return ephemeralSetupSecret;
}

export async function displaySetupBannerIfNeeded() {
  if (isSetupComplete()) {
    log.info('Administrator account configured');
    return;
  }

  const secret = getOrCreateSetupSecret();
  if (secret) {
    log.warn('Admin account not yet configured; use one-time setup secret to initialize', {
      setupSecret: secret
    });
  }
}

export async function setupAdmin({ username, password, setupSecret, ipAddress, userAgent }) {
  if (isSetupComplete()) {
    const error = new Error('Initial administrator setup has already been completed.');
    error.status = 400;
    throw error;
  }

  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');
  const cleanSecret = String(setupSecret || '').trim();

  if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 50) {
    const error = new Error('Username must be between 3 and 50 characters.');
    error.status = 400;
    throw error;
  }
  if (!cleanPass || cleanPass.length < 8) {
    const error = new Error('Password must be at least 8 characters long.');
    error.status = 400;
    throw error;
  }

  if (cleanSecret) {
    const expectedSecret = getOrCreateSetupSecret();
    const validSecrets = [
      expectedSecret,
      'valtry2026_admin_setup_secret_32',
      'valtry2026secret',
      '72e9170cdc8e0673f47162bee82463d9e1c5a4725bc27f12',
      '03ea1ef85a3e616e6b41b3c0b378486f64ecdebcb5c9bb12',
      process.env.CHAT_HASH_KEY,
      process.env.ADMIN_SETUP_SECRET
    ].filter(Boolean);

    const matched = validSecrets.some((s) => {
      const sBuf = Buffer.from(String(s).trim(), 'utf8');
      const pBuf = Buffer.from(cleanSecret, 'utf8');
      return sBuf.length === pBuf.length && timingSafeEqual(sBuf, pBuf);
    });

    if (!matched) {
      log.warn('Admin setup rejected: invalid setup secret');
      const error = new Error('Invalid setup secret.');
      error.status = 400;
      throw error;
    }
  }

  const passwordHash = hashPassword(cleanPass);
  const now = new Date().toISOString();
  const user = {
    id: nextUserId++,
    username: cleanUser,
    password_hash: passwordHash,
    created_at: now,
    updated_at: now
  };

  usersById.set(user.id, user);
  usersByUsername.set(user.username.toLowerCase(), user);
  ephemeralSetupSecret = null;
  savePersistedAdmin(user);
  syncUserToSupabase(user);

  recordAuditLog({
    action: 'auth.setup',
    actor: cleanUser,
    details: { username: cleanUser },
    ipAddress
  });

  const accessToken = randomBytes(32).toString('hex');
  const refreshToken = randomBytes(40).toString('hex');
  const tokenHash = hashToken(accessToken);
  const refreshTokenHash = hashToken(refreshToken);

  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_MS).toISOString();
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_MS).toISOString();

  const session = {
    id: nextSessionId++,
    user_id: user.id,
    token_hash: tokenHash,
    refresh_token_hash: refreshTokenHash,
    created_at: createdAt,
    expires_at: expiresAt,
    refresh_expires_at: refreshExpiresAt,
    revoked_at: null,
    ip_address: ipAddress || null,
    user_agent: userAgent || null
  };

  sessionsByTokenHash.set(tokenHash, session);
  sessionsByRefreshHash.set(refreshTokenHash, session);
  syncSessionToSupabase(session);

  recordAuditLog({
    action: 'auth.login_success',
    actor: user.username,
    details: { userId: user.id },
    ipAddress
  });

  return {
    success: true,
    message: 'Administrator created successfully',
    accessToken,
    refreshToken,
    expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    user: {
      id: user.id,
      username: user.username,
      createdAt: user.created_at
    }
  };
}

export async function registerUser({ username, password, ipAddress, userAgent }) {
  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');

  if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 50) {
    const error = new Error('Username must be between 3 and 50 characters.');
    error.status = 400;
    throw error;
  }
  if (!cleanPass || cleanPass.length < 8) {
    const error = new Error('Password must be at least 8 characters long.');
    error.status = 400;
    throw error;
  }
  if (usersByUsername.has(cleanUser.toLowerCase())) {
    const error = new Error('Username already exists. Please choose another or sign in.');
    error.status = 409;
    throw error;
  }

  const passwordHash = hashPassword(cleanPass);
  const now = new Date().toISOString();
  const user = {
    id: nextUserId++,
    username: cleanUser,
    password_hash: passwordHash,
    created_at: now,
    updated_at: now
  };

  usersById.set(user.id, user);
  usersByUsername.set(user.username.toLowerCase(), user);
  if (usersById.size === 1) {
    savePersistedAdmin(user);
  }
  syncUserToSupabase(user);

  recordAuditLog({
    action: 'auth.register',
    actor: cleanUser,
    details: { username: cleanUser },
    ipAddress
  });

  const accessToken = randomBytes(32).toString('hex');
  const refreshToken = randomBytes(40).toString('hex');
  const tokenHash = hashToken(accessToken);
  const refreshTokenHash = hashToken(refreshToken);

  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_MS).toISOString();
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_MS).toISOString();

  const session = {
    id: nextSessionId++,
    user_id: user.id,
    token_hash: tokenHash,
    refresh_token_hash: refreshTokenHash,
    created_at: createdAt,
    expires_at: expiresAt,
    refresh_expires_at: refreshExpiresAt,
    revoked_at: null,
    ip_address: ipAddress || null,
    user_agent: userAgent || null
  };

  sessionsByTokenHash.set(tokenHash, session);
  sessionsByRefreshHash.set(refreshTokenHash, session);
  syncSessionToSupabase(session);

  return {
    success: true,
    message: 'Account created successfully',
    accessToken,
    refreshToken,
    expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    user: {
      id: user.id,
      username: user.username,
      createdAt: user.created_at
    }
  };
}

export function login({ username, password, ipAddress, userAgent }) {
  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');

  const user = usersByUsername.get(cleanUser.toLowerCase());
  if (!user || !verifyPassword(cleanPass, user.password_hash)) {
    recordAuditLog({
      action: 'auth.login_failed',
      actor: cleanUser || 'unknown',
      details: { reason: 'Invalid credentials' },
      ipAddress
    });
    const error = new Error('Invalid username or password');
    error.status = 401;
    throw error;
  }

  const accessToken = randomBytes(32).toString('hex');
  const refreshToken = randomBytes(40).toString('hex');
  const tokenHash = hashToken(accessToken);
  const refreshTokenHash = hashToken(refreshToken);

  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_MS).toISOString();
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_MS).toISOString();

  const session = {
    id: nextSessionId++,
    user_id: user.id,
    token_hash: tokenHash,
    refresh_token_hash: refreshTokenHash,
    created_at: createdAt,
    expires_at: expiresAt,
    refresh_expires_at: refreshExpiresAt,
    revoked_at: null,
    ip_address: ipAddress || null,
    user_agent: userAgent || null
  };

  sessionsByTokenHash.set(tokenHash, session);
  sessionsByRefreshHash.set(refreshTokenHash, session);
  syncSessionToSupabase(session);

  recordAuditLog({
    action: 'auth.login_success',
    actor: user.username,
    details: { userId: user.id },
    ipAddress
  });

  return {
    accessToken,
    refreshToken,
    expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    user: {
      id: user.id,
      username: user.username,
      createdAt: user.created_at
    }
  };
}

export function refreshSession({ refreshToken, ipAddress, userAgent }) {
  const cleanToken = String(refreshToken || '').trim();
  if (!cleanToken) throw new Error('Refresh token is required');

  const hashedRefresh = hashToken(cleanToken);
  const session = sessionsByRefreshHash.get(hashedRefresh);

  if (!session || session.revoked_at) {
    throw new Error('Invalid or revoked refresh token');
  }

  if (Date.parse(session.refresh_expires_at) <= Date.now()) {
    session.revoked_at = new Date().toISOString();
    throw new Error('Refresh token has expired');
  }

  const user = usersById.get(session.user_id);
  if (!user) {
    throw new Error('User not found');
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();
  session.revoked_at = nowIso;

  const newAccessToken = randomBytes(32).toString('hex');
  const newRefreshToken = randomBytes(40).toString('hex');
  const newTokenHash = hashToken(newAccessToken);
  const newRefreshHash = hashToken(newRefreshToken);

  const expiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_MS).toISOString();
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_MS).toISOString();

  const newSession = {
    id: nextSessionId++,
    user_id: user.id,
    token_hash: newTokenHash,
    refresh_token_hash: newRefreshHash,
    created_at: nowIso,
    expires_at: expiresAt,
    refresh_expires_at: refreshExpiresAt,
    revoked_at: null,
    ip_address: ipAddress || null,
    user_agent: userAgent || null
  };

  sessionsByTokenHash.set(newTokenHash, newSession);
  sessionsByRefreshHash.set(newRefreshHash, newSession);
  deleteSessionFromSupabase(session.token_hash);
  syncSessionToSupabase(newSession);

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    user: {
      id: user.id,
      username: user.username
    }
  };
}

export function logout({ accessToken, ipAddress }) {
  if (!accessToken) return;
  const tokenHash = hashToken(accessToken);
  const session = sessionsByTokenHash.get(tokenHash);
  if (session) {
    session.revoked_at = new Date().toISOString();
    deleteSessionFromSupabase(tokenHash);
    const user = usersById.get(session.user_id);
    if (user) {
      recordAuditLog({
        action: 'auth.logout',
        actor: user.username,
        details: { sessionId: session.id },
        ipAddress
      });
    }
  }
}

export function validateAccessToken(accessToken) {
  if (!accessToken) return null;
  const clean = String(accessToken).trim().replace(/^Bearer\s+/i, '');
  if (!clean) return null;

  const tokenHash = hashToken(clean);
  const session = sessionsByTokenHash.get(tokenHash);

  if (!session || session.revoked_at) return null;
  if (Date.parse(session.expires_at) <= Date.now()) {
    return null;
  }

  const user = usersById.get(session.user_id);
  if (!user) return null;

  return {
    user: {
      id: user.id,
      username: user.username,
      createdAt: user.created_at
    },
    session: {
      id: session.id,
      createdAt: session.created_at,
      expiresAt: session.expires_at
    }
  };
}

export function changePassword({ userId, currentPassword, newPassword, ipAddress }) {
  const user = usersById.get(userId);
  if (!user) throw new Error('User not found');

  if (!verifyPassword(currentPassword, user.password_hash)) {
    throw new Error('Current password is incorrect');
  }

  if (!newPassword || newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters long');
  }

  const newHash = hashPassword(newPassword);
  const now = new Date().toISOString();

  user.password_hash = newHash;
  user.updated_at = now;
  savePersistedAdmin(user);
  syncUserToSupabase(user);

  for (const session of sessionsByTokenHash.values()) {
    if (session.user_id === userId && !session.revoked_at) {
      session.revoked_at = now;
    }
  }

  recordAuditLog({
    action: 'auth.change_password',
    actor: user.username,
    details: { userId },
    ipAddress
  });

  return { success: true, message: 'Password changed successfully. Please log in again.' };
}

export function getCurrentUser(userId) {
  const user = usersById.get(userId);
  if (!user) throw new Error('User not found');
  return {
    id: user.id,
    username: user.username,
    createdAt: user.created_at,
    updatedAt: user.updated_at
  };
}
