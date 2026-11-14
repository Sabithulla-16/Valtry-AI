export const version = 1;
export const name = '001-initial-schema';

export function up(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS admin_users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS admin_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES admin_users(id) ON DELETE CASCADE,
      token_hash TEXT UNIQUE NOT NULL,
      refresh_token_hash TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL,
      expires_at TEXT NOT NULL,
      refresh_expires_at TEXT NOT NULL,
      revoked_at TEXT,
      ip_address TEXT,
      user_agent TEXT
    );
    CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON admin_sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_sessions_refresh_token_hash ON admin_sessions(refresh_token_hash);

    CREATE TABLE IF NOT EXISTS runtime_settings (
      category TEXT NOT NULL,
      key TEXT NOT NULL,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (category, key)
    );

    CREATE TABLE IF NOT EXISTS provider_credentials (
      provider TEXT PRIMARY KEY,
      encrypted_data TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS contacts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id TEXT UNIQUE NOT NULL,
      status TEXT NOT NULL,
      encrypted_metadata TEXT,
      first_detected_at TEXT NOT NULL,
      last_seen_at TEXT NOT NULL,
      approved_at TEXT,
      rejected_at TEXT,
      revoked_at TEXT,
      source TEXT NOT NULL DEFAULT 'auto'
    );
    CREATE INDEX IF NOT EXISTS idx_contacts_status ON contacts(status);

    CREATE TABLE IF NOT EXISTS contact_aliases (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      contact_id TEXT NOT NULL REFERENCES contacts(contact_id) ON DELETE CASCADE,
      alias_chat_id TEXT UNIQUE NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_aliases_chat_id ON contact_aliases(alias_chat_id);

    CREATE TABLE IF NOT EXISTS conversations_metadata (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT UNIQUE NOT NULL,
      storage_id TEXT UNIQUE NOT NULL,
      contact_id TEXT,
      message_count INTEGER NOT NULL DEFAULT 0,
      last_message_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_conv_storage_id ON conversations_metadata(storage_id);
    CREATE INDEX IF NOT EXISTS idx_conv_contact_id ON conversations_metadata(contact_id);

    CREATE TABLE IF NOT EXISTS audit_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      action TEXT NOT NULL,
      actor TEXT NOT NULL,
      details TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_audit_created_at ON audit_logs(created_at);

    CREATE TABLE IF NOT EXISTS activity_metrics (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      metric_type TEXT NOT NULL,
      metadata TEXT,
      created_at TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_metrics_type ON activity_metrics(metric_type);
    CREATE INDEX IF NOT EXISTS idx_metrics_created_at ON activity_metrics(created_at);

    CREATE TABLE IF NOT EXISTS system_state (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );
  `);
}

export function down(db) {
  db.exec(`
    DROP TABLE IF EXISTS system_state;
    DROP TABLE IF EXISTS activity_metrics;
    DROP TABLE IF EXISTS audit_logs;
    DROP TABLE IF EXISTS conversations_metadata;
    DROP TABLE IF EXISTS contact_aliases;
    DROP TABLE IF EXISTS contacts;
    DROP TABLE IF EXISTS provider_credentials;
    DROP TABLE IF EXISTS runtime_settings;
    DROP TABLE IF EXISTS admin_sessions;
    DROP TABLE IF EXISTS admin_users;
  `);
}
