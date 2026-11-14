# Security Architecture & Policies

Valtry WhatsApp AI is engineered with a strict **Zero-Trust, Privacy-First, Fail-Closed** security posture. This document outlines the cryptographic specifications, boundary protections, key management practices, and operational hardening standards implemented across the system.

---

## 1. Cryptographic Specifications

### Authenticated Encryption at Rest (AES-256-GCM)
- Conversation history, metadata, and provider credentials are encrypted before persistence to disk (`data/valtry.db` and memory vaults).
- **Algorithm:** AES-256-GCM (Galois/Counter Mode).
- **Nonce/IV:** Fresh, cryptographically secure 96-bit random nonce (`randomBytes(12)`) generated per write operation. Nonces are never reused.
- **Integrity Tag:** 128-bit authentication tag appended to every payload. Decryption strictly validates authentication tags; any tampering or truncation throws an immediate authentication error.
- **Envelope Format:** Standardized versioned payload (`valtry-encrypted-store`, version 1).

### Pseudonymous Identifiers (HMAC-SHA-256)
- User phone numbers and WhatsApp JIDs (`1234567890@s.whatsapp.net`) are never stored as plain-text keys in memory stores or database tables.
- **Algorithm:** Keyed HMAC-SHA-256 with an independent 256-bit secret key (`MEMORY_ID_HMAC_KEY`).
- **Identifier Format:** `chat_<64-character lowercase hex digest>`.
- One-way pseudonymization prevents reverse-lookup if database or logs are inspected while retaining deterministic querying for active threads.

### Timing-Safe Comparisons
- All security-sensitive comparisons (API keys, authorization tokens, authentication secrets) are executed using `crypto.timingSafeEqual()` against equal-length buffers to eliminate side-channel timing attack vectors.

---

## 2. Key Management & Secrets Lifecycle

### Local Cryptographic Store (`data/security-keys.json`)
- On initial startup, Valtry automatically generates independent 256-bit keys for AES-256-GCM encryption and HMAC-SHA-256 indexing.
- Keys are written to `data/security-keys.json` with strict `0600` filesystem permissions.
- **Fail-Closed Guarantee:** If an existing key file is corrupted or unreadable, initialization aborts immediately. The system will **never** silently regenerate or overwrite existing key material, protecting previously encrypted conversation vaults from data loss.

### One-Time Administrator Setup Secret
- When deployed on a fresh instance, the server generates a cryptographically random 48-character setup secret displayed only in the server console/terminal logs.
- The administrator must provide this secret to initialize the root console credentials. Once initialized, the setup secret is permanently invalidated and sealed.

### Audit Log Sanitization
- Runtime configuration updates automatically redact sensitive keys. Any occurrences of `apiKey`, `groqApiKey`, `password`, or `secret` within audit log payloads are replaced with `***REDACTED***` prior to SQLite storage.

---

## 3. Network & Boundary Hardening

### Local Binding & Zero Public Exposure
- By default, Valtry binds strictly to `127.0.0.1:3000` (`HOST=127.0.0.1`).
- **Never bind directly to `0.0.0.0` or open port 3000 on external firewalls.**
- Remote access must use secure tunnels (Tailscale Serve, SSH tunnels, Cloudflare Tunnels with Access policies) or authenticated reverse proxies (Caddy, Nginx) terminating HTTPS.

### CORS & Origin Allowlisting
- Cross-Origin Resource Sharing (CORS) enforces strict origin checks.
- `Access-Control-Allow-Credentials: 'true'` is restricted exclusively to allowlisted origins.
- Responses set `Vary: Origin` to prevent CDN and browser cache pollution.

### Rate Limiting & DoS Protection
- Authentication endpoints (`/api/v1/auth/login`, `/api/v1/auth/setup`) enforce sliding-window rate limits (15 requests per 15 minutes) with IP tracking.
- REST endpoints and Socket.IO handshakes reject unauthenticated requests with HTTP 401/403 before processing business logic.

---

## 4. WhatsApp & Baileys Session Security

### Session Directory Protection
- Baileys multi-file session authentication tokens are stored in `data/whatsapp-auth/`.
- Session files are protected via `.gitignore` and `.dockerignore` to prevent accidental inclusion in source control or public Docker images.
- The `Logout` action executes full socket disconnection and completely removes `data/whatsapp-auth/` before emitting confirmation events.

### Stale Socket Invalidation
- All connection events, QR updates, and message upserts are tagged with monotonic `connectionGeneration` and `qrGeneration` counters.
- Dangling listeners from disconnected or closed sockets are automatically discarded, preventing state corruption during network reconnects.

---

## 5. External AI Provider Privacy

- Decrypted conversation context and downsampled image data URLs are transmitted over TLS 1.3 to Groq Cloud for inference.
- Local AES-256-GCM encryption secures data at rest on your host; review [Groq's Privacy Policy](https://groq.com/privacy-policy/) regarding cloud data processing.
- Inbound media (photos and screenshots) is held strictly in memory during visual analysis and is never stored unencrypted on disk.

---

## 6. Security Checklist for Production

- [ ] Ensure `.env` and `data/` remain strictly excluded from git commits.
- [ ] Maintain a secure, off-host backup of `data/security-keys.json`.
- [ ] Configure `ALLOWED_ORIGINS` in `.env` if accessing the console via a custom domain.
- [ ] Set a strong, unique administrator password (minimum 8 characters).
- [ ] Keep `ALLOW_GROUPS=false` unless explicitly operating an authorized group assistant.
- [ ] Use Tailscale Serve or Cloudflare Access when accessing the console remotely.
