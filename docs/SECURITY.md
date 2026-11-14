# Valtry WhatsApp AI — Security Architecture

## 1. Threat Model & Design Principles

Valtry WhatsApp AI connects to private WhatsApp messaging accounts and processes conversational text and images. Because this data contains personal and confidential communications, the system enforces the following security invariants:

1. **Zero Secret Leakage**:
   - Master encryption keys (`MEMORY_ENCRYPTION_KEY`, `MEMORY_ID_HMAC_KEY`) are never exposed via REST endpoints, WebSocket events, logs, or diagnostic traces.
   - Groq API keys and WhatsApp authentication tokens are never sent to the client application or printed in application logs.
   - First-time setup secrets are invalidated immediately after administrator creation.

2. **Incoming-Only Message Processing**:
   - Baileys `fromMe: true` events (messages sent by the owner or bot) are unconditionally discarded before reaching AI or memory layers.
   - Status broadcasts (`status@broadcast`), newsletter channels, and group chats (by default) are blocked.

3. **Contact Authorization & Isolation**:
   - Unknown senders are automatically registered as `PENDING`.
   - Incoming messages from `PENDING`, `REJECTED`, or `REVOKED` contacts are never forwarded to the AI provider.
   - Contact records use pseudonymous HMAC-SHA-256 identifiers (`chat_<64-hex>`) as primary search keys. Raw WhatsApp JIDs and phone numbers are encrypted at rest using AES-256-GCM.

4. **Cryptographic Key Separation**:
   - Different categories of sensitive data use distinct keys derived via HKDF-SHA256:
     - `valtry:derived:provider:groq:v1` for Groq API secrets.
     - `valtry:derived:contact-metadata:v1` for contact names, phone numbers, and raw JIDs.
     - `valtry-encrypted-store` for conversation memory history.
   - Ciphertexts use AES-256-GCM with 12-byte random IVs and authenticated additional data (AAD) to prevent ciphertext transplant attacks.

5. **Authentication & Session Security**:
   - Passwords are encrypted with `scrypt` (N=16384, r=8, p=1) using 16-byte random salts.
   - Access tokens and refresh tokens are cryptographically random bytes. Only SHA-256 hashes of tokens are stored in the database.
   - Refresh tokens are single-use; rotation revokes the previous token immediately to detect token theft.
   - Password changes immediately revoke all active sessions.

6. **Network & WebSockets**:
   - All management endpoints under `/api/v1/` require valid Bearer token authentication.
   - Socket.IO connections verify the access token during the handshake. Unauthenticated connections are dropped immediately.
   - Rate limiting protects authentication routes against brute-force attacks.
