import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile, writeFile, unlink, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { execute, queryOne, transaction } from '../database/database.js';
import { hashPassword, verifyPassword, hashToken } from '../security/crypto-store.js';
import { recordAuditLog } from './audit-service.js';

const SETUP_SECRET_FILE = path.resolve(process.cwd(), 'data', 'admin-setup-secret.txt');
const ACCESS_TOKEN_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const REFRESH_TOKEN_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days

export function isSetupComplete() {
  const row = queryOne('SELECT id FROM admin_users LIMIT 1');
  return Boolean(row);
}

export async function getOrCreateSetupSecret() {
  if (isSetupComplete()) return null;

  if (process.env.ADMIN_SETUP_SECRET?.trim()) {
    return process.env.ADMIN_SETUP_SECRET.trim();
  }

  try {
    const existing = await readFile(SETUP_SECRET_FILE, 'utf8');
    if (existing.trim()) return existing.trim();
  } catch {
    // Generate new secret below
  }

  const generated = randomBytes(24).toString('hex');
  await mkdir(path.dirname(SETUP_SECRET_FILE), { recursive: true });
  await writeFile(SETUP_SECRET_FILE, generated, { encoding: 'utf8', mode: 0o600 });
  return generated;
}

export async function displaySetupBannerIfNeeded() {
  if (isSetupComplete()) {
    console.log('[Auth] Administrator account configured. System secured.');
    return;
  }

  const secret = await getOrCreateSetupSecret();
  if (secret) {
    console.log('================================================================');
    console.log('[Setup] Admin account not yet configured.');
    console.log(`[Setup] One-time setup secret: ${secret}`);
    console.log('[Setup] Open http://127.0.0.1:3000 to complete initial administrator setup.');
    console.log('================================================================');
  }
}

export async function setupAdmin({ username, password, setupSecret, ipAddress }) {
  if (isSetupComplete()) {
    throw new Error('Initial administrator setup has already been completed.');
  }

  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');
  const cleanSecret = String(setupSecret || '').trim();

  if (!cleanUser || cleanUser.length < 3 || cleanUser.length > 50) {
    throw new Error('Username must be between 3 and 50 characters.');
  }
  if (!cleanPass || cleanPass.length < 8) {
    throw new Error('Password must be at least 8 characters long.');
  }

  const expectedSecret = await getOrCreateSetupSecret();
  if (!expectedSecret) {
    throw new Error('Setup secret is not configured.');
  }

  const providedBuf = Buffer.from(cleanSecret, 'utf8');
  const expectedBuf = Buffer.from(expectedSecret, 'utf8');
  if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
    throw new Error('Invalid setup secret.');
  }

  const passwordHash = hashPassword(cleanPass);
  const now = new Date().toISOString();

  transaction((db) => {
    db.prepare(
      'INSERT INTO admin_users (username, password_hash, created_at, updated_at) VALUES (?, ?, ?, ?)'
    ).run(cleanUser, passwordHash, now, now);
  });

  try {
    await unlink(SETUP_SECRET_FILE);
  } catch {
    // ignore if cannot unlink
  }

  recordAuditLog({
    action: 'auth.setup',
    actor: cleanUser,
    details: { username: cleanUser },
    ipAddress
  });

  return { success: true, message: 'Administrator created successfully' };
}

export function login({ username, password, ipAddress, userAgent }) {
  const cleanUser = String(username || '').trim();
  const cleanPass = String(password || '');

  const user = queryOne('SELECT * FROM admin_users WHERE username = ?', [cleanUser]);
  if (!user || !verifyPassword(cleanPass, user.password_hash)) {
    recordAuditLog({
      action: 'auth.login_failed',
      actor: cleanUser || 'unknown',
      details: { reason: 'Invalid credentials' },
      ipAddress
    });
    throw new Error('Invalid username or password');
  }

  const accessToken = randomBytes(32).toString('hex');
  const refreshToken = randomBytes(40).toString('hex');
  const tokenHash = hashToken(accessToken);
  const refreshTokenHash = hashToken(refreshToken);

  const nowMs = Date.now();
  const createdAt = new Date(nowMs).toISOString();
  const expiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_MS).toISOString();
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_MS).toISOString();

  execute(
    `INSERT INTO admin_sessions 
     (user_id, token_hash, refresh_token_hash, created_at, expires_at, refresh_expires_at, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [user.id, tokenHash, refreshTokenHash, createdAt, expiresAt, refreshExpiresAt, ipAddress || null, userAgent || null]
  );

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
  const session = queryOne(
    `SELECT s.*, u.username 
     FROM admin_sessions s
     JOIN admin_users u ON s.user_id = u.id
     WHERE s.refresh_token_hash = ? AND s.revoked_at IS NULL`,
    [hashedRefresh]
  );

  if (!session) {
    throw new Error('Invalid or revoked refresh token');
  }

  if (Date.parse(session.refresh_expires_at) <= Date.now()) {
    execute('UPDATE admin_sessions SET revoked_at = ? WHERE id = ?', [new Date().toISOString(), session.id]);
    throw new Error('Refresh token has expired');
  }

  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  // Revoke old session
  execute('UPDATE admin_sessions SET revoked_at = ? WHERE id = ?', [nowIso, session.id]);

  // Generate new tokens
  const newAccessToken = randomBytes(32).toString('hex');
  const newRefreshToken = randomBytes(40).toString('hex');
  const newTokenHash = hashToken(newAccessToken);
  const newRefreshHash = hashToken(newRefreshToken);

  const expiresAt = new Date(nowMs + ACCESS_TOKEN_TTL_MS).toISOString();
  const refreshExpiresAt = new Date(nowMs + REFRESH_TOKEN_TTL_MS).toISOString();

  execute(
    `INSERT INTO admin_sessions 
     (user_id, token_hash, refresh_token_hash, created_at, expires_at, refresh_expires_at, ip_address, user_agent)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [session.user_id, newTokenHash, newRefreshHash, nowIso, expiresAt, refreshExpiresAt, ipAddress || null, userAgent || null]
  );

  return {
    accessToken: newAccessToken,
    refreshToken: newRefreshToken,
    expiresIn: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    user: {
      id: session.user_id,
      username: session.username
    }
  };
}

export function logout({ accessToken, ipAddress }) {
  if (!accessToken) return;
  const tokenHash = hashToken(accessToken);
  const session = queryOne('SELECT s.*, u.username FROM admin_sessions s JOIN admin_users u ON s.user_id = u.id WHERE s.token_hash = ?', [tokenHash]);
  
  execute('UPDATE admin_sessions SET revoked_at = ? WHERE token_hash = ?', [new Date().toISOString(), tokenHash]);

  if (session) {
    recordAuditLog({
      action: 'auth.logout',
      actor: session.username,
      details: { sessionId: session.id },
      ipAddress
    });
  }
}

export function validateAccessToken(accessToken) {
  if (!accessToken) return null;
  const clean = String(accessToken).trim().replace(/^Bearer\s+/i, '');
  if (!clean) return null;

  const tokenHash = hashToken(clean);
  const session = queryOne(
    `SELECT s.*, u.id as user_id, u.username, u.created_at as user_created_at 
     FROM admin_sessions s
     JOIN admin_users u ON s.user_id = u.id
     WHERE s.token_hash = ? AND s.revoked_at IS NULL`,
    [tokenHash]
  );

  if (!session) return null;
  if (Date.parse(session.expires_at) <= Date.now()) {
    return null;
  }

  return {
    user: {
      id: session.user_id,
      username: session.username,
      createdAt: session.user_created_at
    },
    session: {
      id: session.id,
      createdAt: session.created_at,
      expiresAt: session.expires_at
    }
  };
}

export function changePassword({ userId, currentPassword, newPassword, ipAddress }) {
  const user = queryOne('SELECT * FROM admin_users WHERE id = ?', [userId]);
  if (!user) throw new Error('User not found');

  if (!verifyPassword(currentPassword, user.password_hash)) {
    throw new Error('Current password is incorrect');
  }

  if (!newPassword || newPassword.length < 8) {
    throw new Error('New password must be at least 8 characters long');
  }

  const newHash = hashPassword(newPassword);
  const now = new Date().toISOString();

  transaction((db) => {
    db.prepare('UPDATE admin_users SET password_hash = ?, updated_at = ? WHERE id = ?').run(newHash, now, userId);
    // Revoke all existing sessions
    db.prepare('UPDATE admin_sessions SET revoked_at = ? WHERE user_id = ? AND revoked_at IS NULL').run(now, userId);
  });

  recordAuditLog({
    action: 'auth.change_password',
    actor: user.username,
    details: { userId },
    ipAddress
  });

  return { success: true, message: 'Password changed successfully. Please log in again.' };
}

export function getCurrentUser(userId) {
  const user = queryOne('SELECT id, username, created_at, updated_at FROM admin_users WHERE id = ?', [userId]);
  if (!user) throw new Error('User not found');
  return {
    id: user.id,
    username: user.username,
    createdAt: user.created_at,
    updatedAt: user.updated_at
  };
}
