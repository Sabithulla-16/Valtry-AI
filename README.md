# Valtry WhatsApp AI — Blind-Relay Personal AI Assistant

<p align="center">
  <img src="https://img.shields.io/badge/Architecture-Blind--Relay-9333EA?style=flat-square" alt="Blind Relay" />
  <img src="https://img.shields.io/badge/Server_Storage-Zero_Disk-000000?style=flat-square" alt="Zero Server Disk" />
  <img src="https://img.shields.io/badge/Client_Vault-WebCrypto_AES--GCM-blue?style=flat-square" alt="WebCrypto AES-GCM" />
  <img src="https://img.shields.io/badge/Anti--Ban-baileys--antiban_v4.10-25D366?style=flat-square" alt="baileys-antiban" />
  <img src="https://img.shields.io/badge/Inference-Groq_Cloud-F55036?style=flat-square" alt="Groq Cloud" />
  <img src="https://img.shields.io/badge/Single--User-Enforced-4F46E5?style=flat-square" alt="Single-User" />
  <img src="https://img.shields.io/badge/License-MIT-green.svg?style=flat-square" alt="License MIT" />
</p>

> **Private, zero-server-persistence personal WhatsApp assistant with client-side WebCrypto encryption, stateless Groq AI routing, and production-grade anti-ban safeguards.**

Valtry is a personal WhatsApp assistant refactored around a **blind-relay architecture**. The backend server is strictly a stateless relay and Groq inference proxy: it has no database, stores zero conversation history, writes no chat logs to disk, and retains reverse contact mappings solely in RAM. Conversation histories, contact whitelists, and cryptographic keys exist solely inside the user's browser-encrypted client vault.

---

## Table of Contents
1. [The Blind-Relay Architecture](#1-the-blind-relay-architecture)
2. [Server RAM-Only State & Re-Pairing by Design](#2-server-ram-only-state--re-pairing-by-design)
3. [Single-User Scope (Not Multi-Tenant)](#3-single-user-scope-not-multi-tenant)
4. [Burner-Number Policy & Reply-Only Guarantee](#4-burner-number-policy--reply-only-guarantee)
5. [Anti-Ban Protection & Active Modules](#5-anti-ban-protection--active-modules)
6. [Client Vault Key & Export/Import Recovery](#6-client-vault-key--exportimport-recovery)
7. [Deployment on Ephemeral Hosts (What is Lost & What is Not)](#7-deployment-on-ephemeral-hosts-what-is-lost--what-is-not)
8. [Socket.IO Event Contract Reference](#8-socketio-event-contract-reference)
9. [Configuration & Environment Variables](#9-configuration--environment-variables)
10. [Local Development & Testing](#10-local-development--testing)

---

## 1. The Blind-Relay Architecture

In a traditional bot, the server stores messages, user profiles, credentials, and full chat histories in a database. Valtry completely decouples transmission from persistence:

- **Server role**: Operates solely as an unprivileged transport conduit, Groq API streaming proxy, and WhatsApp QR emitter.
- **Client role**: Owns all conversation state. The web client (React 19 + Dexie IndexedDB + WebCrypto) decrypts message transcripts, constructs the AI prompt context window, encrypts inbound/outbound turns, and instructs the server when to transmit.
- **Data boundary**: Conversation history **never leaves the user's client device**. The server only ever observes the single prompt payload passed through during active inference and discards it immediately upon emitting the reply.

```mermaid
sequenceDiagram
    autonumber
    actor User as WhatsApp User
    participant WA as Baileys Socket (RAM only)
    participant FW as Zero-Trust Firewall (RAM)
    participant Server as Server Relay
    participant Client as Client Vault (Dexie / WebCrypto)
    participant Groq as Groq Cloud Inference

    User->>WA: Inbound WhatsApp message
    WA->>FW: Compute chatHash = HMAC_SHA256(JID)
    alt chatHash is whitelisted
        FW->>Client: emit 'message' { id, chatHash, from, body, ts }
        Client->>Client: Encrypt body (AES-GCM) -> store in Dexie 'messages'
        Client->>Client: Load last N decrypted messages (context window)
        Client->>Server: emit 'prompt' { correlationId, chatHash, messages }
        Server->>Groq: Stateless routeAI({ messages })
        Groq-->>Server: Return { text, model }
        Server->>Client: emit 'reply' { correlationId, text, model }
        Client->>Client: Encrypt reply (AES-GCM) -> store in Dexie 'messages'
        Client->>Server: emit 'send' { chatHash, body }
        Server->>WA: Simulate typing presence -> Send via Baileys
        WA-->>User: WhatsApp reply delivered
    else chatHash unapproved
        FW->>Client: emit 'pending' { id, from, body, ts } (AI never invoked)
    end
```

---

## 2. Server RAM-Only State & Re-Pairing by Design

The backend holds **zero persistent databases**:
- No SQLite, no PostgreSQL, no MongoDB, and no `security-keys.json`.
- The contact allowlist, blocklist, and the `chatHash -> JID` reverse translation map exist **strictly in server volatile RAM**.
- WhatsApp authentication credentials (`baileys` multi-file auth) reside in an ephemeral working path with sync history disabled (`syncFullHistory: false`, `markOnlineOnConnect: false`).

### Consequence: Re-Pairing by Design
Because the server holds no database or persistent disk keys:
- **A server restart completely wipes RAM state**.
- A restart requires re-pairing via WhatsApp QR code **by design**.
- When the authenticated web client reconnects, it automatically emits a `handshake` event containing its locally stored contact hashes. This atomically restores the server's in-RAM reverse map and zero-trust firewall without writing any identifier to server disk.

---

## 3. Single-User Scope (Not Multi-Tenant)

Valtry is architected strictly for **single-operator, single-user deployment**:
- It is designed for individual developers, researchers, and self-hosters running their own dedicated personal assistant.
- It does **NOT** support multi-tenancy, multi-user organization accounts, or shared database partitioning.
- Administrative authentication protects the console locally via single-operator credentials.

---

## 4. Burner-Number Policy & Reply-Only Guarantee

### Burner-Number Policy
Valtry connects to WhatsApp through reverse-engineered web protocols (Baileys). Meta continuously monitors and restricts accounts exhibiting automated behavior.
- **Mandatory Onboarding Gate**: Before any QR pairing code is displayed or rendered in the console, the operator must explicitly acknowledge the burner-number policy:
  > *"I understand this app connects via an unofficial WhatsApp client, that my number could be restricted or banned by WhatsApp at any time, and that I should only connect a number I am willing to lose."*
- **Non-Dismissible**: The acknowledgement cannot be bypassed or dismissed as a banner; it is persisted in the client's local Dexie database and hard-blocks the QR rendering until acknowledged.

### Reply-Only Guarantee
To eliminate automated spam and prevent proactive reachout bans:
- **Code-Level Guard**: [src/services/whatsapp-service.js](file:///c:/Antigravity%20Projects/Valtry-WhatsApp-AI/src/services/whatsapp-service.js) implements `enforceReplyOnlyGuard(chatHash, isSelfChat)`.
- **Zero Autonomous Initiation**: The AI is **never** invoked without an incoming message trigger from an approved contact. If an unapproved sender contacts the number, the message is routed to the client-side pending approval queue only. The server will never transmit an outbound AI message without a prior user trigger.

---

## 5. Anti-Ban Protection & Active Modules

Valtry integrates `baileys-antiban` (v4.10.0 pinned) directly into the socket lifecycle. The following modules are active and logged at startup:

1. **DeviceFingerprint**: Randomizes `appVersion`, `osVersion`, and `deviceModel` deterministically per session seed to prevent Meta clientPayload cluster fingerprinting.
2. **RateLimiter**: Adaptive token bucket rate limiting that throttles speed when network delivery degrades.
3. **WarmUp (7-Day Ramp-Up)**: Enforces progressive volume limits for new or reconnected numbers:
   - **Day 1**: 20 messages/day
   - **Day 2**: 36 messages/day
   - **Day 3**: 65 messages/day
   - **Day 7+**: Graduated normal capacity (~1500 messages/day)
4. **ReplyRatioGuard**: Enforces a minimum 10% reply ratio (`minRatio: 0.10`, `minMessagesBeforeEnforce: 5`) to block outbound blasting to non-responsive contacts.
5. **LegitimacySignalInjector**: Injects human-like imperfections:
   - 3% typo probability followed by automated correction messages
   - Randomized read gaps (reading without immediate replying)
   - Realistic mid-typing pauses for longer responses
6. **SessionHealthMonitor**: Monitors decrypt failure ratios; triggers alerts if $>3$ Bad MAC errors occur in a 60-second window.
7. **DeliveryTracker**: Tracks WhatsApp `status: 3` (double-tick delivery acknowledgment) and `status: 4` (read receipts). Triggers warnings if delivery drops below 60%.
8. **BanRecoveryOrchestrator**: Structured recovery state machine handling timelocks and rate-overlimit pauses.
9. **Auto-Pause Protection**: If session degradation or delivery rate collapse occurs, outbound messaging is automatically paused, emitting `error { code: "auto_paused", message }` and preventing aggressive reconnection loops.
10. **Typing Simulation**: Emits WhatsApp `composing` presence proportional to reply text length ($25\text{ ms/char}$, clamped $800\text{--}4000\text{ ms}$), emits `paused`, and then transmits.

---

## 6. Client Vault Key & Export/Import Recovery

### Key Derivation & Storage
- **Algorithm**: WebCrypto AES-256-GCM authenticated encryption with a fresh random 96-bit IV per message.
- **Key Location**: Generated on first client run with `extractable: false` for operational runtime use. Persisted in the browser's IndexedDB (`ValtryBlindRelayDB.keys`).
- **Zero Plaintext in LocalStorage**: The raw encryption key is never written to `localStorage`.
- **Threat Model**:
  > Client vault encryption protects message content at rest against casual inspection of the disk, local file system browsing, or accidental database dump leaks. It does *not* protect against an attacker with active code execution in the browser context (e.g., malicious browser extensions or full memory access to the browser process).

### Export/Import Recovery Path
Because the server stores zero conversation data and the browser vault is local:
- **Discoverable Actions**: The **Export Encrypted Backup** and **Import Backup** buttons are prominently featured in the `Conversations` and `Settings` tabs.
- **Backup Package**: `exportVault(passphrase)` bundles all contacts, encrypted message records, settings, and key wrapper into a JSON package encrypted with PBKDF2 (100,000 iterations, SHA-256) + AES-GCM.
- **Disaster Recovery**: Exporting a vault backup file and importing it into a fresh browser profile completely restores all contacts, history, and decryption keys.

---

## 7. Deployment on Ephemeral Hosts (What is Lost & What is Not)

Valtry is designed to run seamlessly on ephemeral, diskless platforms (e.g. Render, Railway, fly.io, Heroku, or stateless Docker containers):

| Component | After Container / Server Restart | Persistence Mechanism |
| :--- | :--- | :--- |
| **Conversation Messages** | **Preserved 100%** | Stored client-side in browser IndexedDB (AES-GCM encrypted). |
| **Approved / Blocked Contacts** | **Preserved 100%** | Stored client-side in browser IndexedDB; synced via `handshake`. |
| **Vault Encryption Key** | **Preserved 100%** | Stored client-side in browser IndexedDB (`db.keys`). |
| **Client UI Settings (Dry Run, Theme)** | **Preserved 100%** | Stored client-side in browser IndexedDB (`db.settings`). |
| **Server RAM Whitelist & Reverse Map** | **Wiped on server, restored on connect** | Client automatically emits `handshake` on reconnect to repopulate server RAM. |
| **WhatsApp Auth Session (Creds)** | **Wiped on ephemeral restart** | Requires re-scanning QR code upon restart by design. |

---

## 8. Socket.IO Event Contract Reference

All realtime communication adheres strictly to the Session 2 blind-relay contract:

### Server $\rightarrow$ Client Emitters
- `qr { qr }`: Base64/raw pairing QR code string.
- `status { connected, model, dryRun, uptime }`: Connection and runtime state.
- `message { id, chatHash, from, body, media?, ts }`: Inbound WhatsApp messages from whitelisted contacts.
- `pending { id, from, body, ts }`: Inbound access requests from unapproved contacts.
- `reply { correlationId, text, model }`: Response produced by stateless AI router.
- `sent { id }`: Confirmation of message transmission or dry-run simulation.
- `error { code, message }`: System error notifications (e.g., `code: "auto_paused"`).
- `health { disconnectRate, failedRate, deliveryRate, warmupDay }`: Periodic anti-ban telemetry.

### Client $\rightarrow$ Server Emitters
- `handshake { whitelistHashes, blockHashes, contacts, settings }`: Atomically populates server in-RAM whitelist and `chatHash -> JID` reverse map. Emitted on connect and reconnect.
- `approve { chatHash, jid }`: Whitelists a sender and adds reverse mapping in server RAM.
- `block { chatHash }`: Adds a sender hash to the server in-RAM blocklist.
- `send { chatHash, body }`: Instructs server to transmit outbound WhatsApp message (or simulate in dry-run).
- `prompt { correlationId, chatHash, messages, hasMedia }`: Stateless AI completion request; server executes `routeAI()` and emits `reply`.
- `command { type: "reset" | "status" | "model", payload? }`: Runtime status or model switches.

---

## 9. Configuration & Environment Variables

Copy `.env.example` to `.env` and configure:

```ini
# Groq Cloud API
GROQ_BASE_URL=https://api.groq.com/openai/v1
GROQ_API_KEY=your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-120b

# Blind Relay Pseudonymous Hashing
# HMAC-SHA256 key used to compute deterministic chatHash identifiers from WhatsApp JIDs.
# Senders are keyed by this hash in server RAM without storing raw JIDs to disk.
CHAT_HASH_KEY=your_secret_hash_key_here

# Local Server Configuration
HOST=127.0.0.1
PORT=3000

# WhatsApp Adapter
WHATSAPP_ENABLED=true
WHATSAPP_DRY_RUN=true
```

---

## 10. Local Development & Testing

### Installation
```bash
npm install
npm run build:ui
```

### Running Test Suite
Execute all verification suites (stateless AI router, socket contract, manual server restart, client WebCrypto vault, and anti-ban safeguards):
```bash
npm test
```

### Starting the Server
```bash
npm start
```
Open `http://127.0.0.1:3000` to complete initial administrator setup, review the burner-number policy, and begin pairing.
