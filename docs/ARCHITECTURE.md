# Valtry WhatsApp AI — Architecture Specification

## 1. System Overview

Valtry WhatsApp AI transforms a local Node.js WhatsApp bot into a modular, production-ready, API-accessible backend managed via Flutter applications (desktop, mobile, tablet).

```
Flutter Management Application (Mobile / Desktop)
       |
       | REST API (HTTPS / HTTP)
       | WebSocket (Socket.IO Authenticated)
       v
Node.js Express & Socket.IO Gateway
       |
       +-----------------------+-----------------------+
       |                       |                       |
       v                       v                       v
Authentication          API Middleware          Realtime Events
(Scrypt, Tokens)        (Rate-limit, Validate)  (Socket Rooms)
       |                       |                       |
       +-----------------------+-----------------------+
                               |
                               v
                     Application Services
  +--------------------+-------+-------------------+--------------------+
  |                    |                           |                    |
  v                    v                           v                    v
WhatsApp Service    Contact Service          Runtime Config     Model & AI Service
(Baileys Socket)   (HMAC, Encrypted DB)     (Persistent SQLite) (Groq Routing/Health)
  |                    |                           |                    |
  v                    v                           v                    v
WhatsApp Network    Approval Flow             State Snapshot     Groq Cloud API
```

---

## 2. Component Breakdown

### 2.1 API & Realtime Gateway
- **Express.js Server**: Serves REST endpoints under `/api/v1/` and Swagger UI at `/api/docs`.
- **Socket.IO**: Multiplexes bidirectional real-time events. Handshakes are authenticated using access tokens. Unauthorized sockets are rejected immediately.
- **Fail-Closed Security**: All cryptographic keys must be validated before the server binds to network ports.

### 2.2 Security & Cryptography Layer (`src/security/crypto-store.js`)
- **Conversation Memory**: Encrypted using AES-256-GCM (`valtry-encrypted-store`).
- **Database Payloads**: Contact metadata and provider credentials are encrypted at rest with domain-separated subkeys derived via HKDF-SHA256 from the master encryption key.
- **HMAC Identifiers**: Contact lookups use pseudonymous HMAC-SHA256 digests (`chat_<64 hex chars>`), preventing raw phone numbers or WhatsApp JIDs from becoming plaintext database search keys.
- **Password Hashing**: Scrypt password hashing with cryptographically secure random salts and constant-time equality comparisons (`timingSafeEqual`).

### 2.3 Contact Detection & Authorization (`src/services/contact-service.js`)
- Incoming private messages from unknown WhatsApp contacts are detected in real time.
- Unknown senders trigger a `PENDING` contact request and emit `contact.detected` and `contact.pending` WebSocket events.
- **Safety invariant**: Pending, rejected, or revoked contacts NEVER reach the Groq AI engine.
- Approving a contact takes immediate effect in the runtime authorization cache without restarting Baileys or Node.js.

### 2.4 WhatsApp Lifecycle (`src/services/whatsapp-service.js`)
- Encapsulates Baileys multi-file authentication state.
- Lifecycle actions: `connect`, `disconnect`, `logout`.
- Exposes temporary QR payloads over authenticated WebSocket (`whatsapp.qr`), eliminating the need to inspect manual PNG files on disk.
- Incoming-only processing: outgoing messages from the bot or owner device are unconditionally discarded.

### 2.5 Runtime Configuration Manager (`src/services/runtime-config-service.js`)
- Acts as the single source of truth for AI system prompts, primary models, fallback chains, vision models, timeouts, and WhatsApp behavior.
- Persisted in SQLite `runtime_settings`. Updates apply immediately to subsequent incoming turns without restarting Node.js.

### 2.6 Persistence & Database Schema (`src/database/database.js`)
- Built on Node.js 22 native synchronous SQLite engine with WAL mode and foreign key constraints enabled.
- Tables:
  - `admin_users`: Administrator credentials and scrypt password hashes.
  - `admin_sessions`: Bearer tokens (hashed), refresh tokens (hashed), and expiry timestamps.
  - `runtime_settings`: Key-value configuration categories.
  - `provider_credentials`: Authenticated encrypted provider secrets.
  - `contacts`: Pseudonymous contact records with encrypted metadata.
  - `contact_aliases`: Map of primary and alternate JID HMACs to canonical contact records.
  - `conversations_metadata`: Metadata index of conversation turns and timestamps.
  - `audit_logs`: Administrative action logs.
  - `activity_metrics`: System activity counters and performance telemetry.
  - `system_state`: Internal migration tracking flags.
