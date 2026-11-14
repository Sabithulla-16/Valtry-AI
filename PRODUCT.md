# Product Specification

<!-- impeccable:product-schema 1 -->

## Platform
Modern Web Single-Page Application (SPA) + Node.js Headless Background Service.

## Stack
- **Frontend Console:** React 19, Tailwind CSS v4, Lucide React icons, Vite 8, Socket.IO Client.
- **Backend Core:** Node.js (>= 22.12.0), Express 4 REST API, Socket.IO Server, native `node:sqlite` with Write-Ahead Logging (WAL).
- **Messaging Adapter:** Baileys 7 WebSocket client for WhatsApp Web protocol.
- **AI Inference:** Groq Cloud API (OpenAI-compatible) with multi-model cascade failover.
- **Cryptography:** Node.js `node:crypto` (AES-256-GCM, HMAC-SHA-256, constant-time `timingSafeEqual`).
- **Containerization:** Docker & Docker Compose with persistent volume bindings.

## Target Users
- **Primary User:** System Administrators, AI Engineers, and Developers running personal or small-team AI assistants over WhatsApp.
- **Situation:** Operating an unofficial Baileys WhatsApp bot bridge connected to high-speed LLM inference, requiring strict access control, zero plain-text data leaks, and high observability.
- **Job:** Monitor connection states, pair via QR code, approve/block contacts in real time, inspect encrypted memory snapshots, configure multi-model cascades, and access the console remotely via secure tunnels.

## Product Purpose
Valtry WhatsApp AI provides a private, zero-trust, observable control plane for personal WhatsApp AI automation. Success is defined by:
1. **Zero Unauthorized Access:** Unapproved senders are dropped at the network boundary.
2. **Reliable Inference:** Automatic tiered failover across primary and fallback models when rate limits occur.
3. **Data Security:** Conversation memories are sealed with AES-256-GCM and pseudonymous HMAC identifiers.
4. **Instant Actionability:** One-click contact approvals, QR code pairing, and live prompt testing.

## Capabilities & Constraints

### Capabilities
1. **Zero-Trust Contact Firewall:**
   - Incoming contacts default to `PENDING` status.
   - One-click Approve, Block, Revoke, and Delete operations.
   - Built-in administrative self-chat ("Message Yourself") bypass with immediate authorization.
   - Masked phone numbers and HMAC-SHA-256 pseudonymous identifiers (`chat_<64-hex>`).

2. **Multi-Model Intelligence Cascade:**
   - Primary Text Model: `openai/gpt-oss-120b` (or custom user model).
   - Automated Failover Cascade: `openai/gpt-oss-20b` &rarr; `qwen/qwen3.8-27b`.
   - Multimodal Vision Routing: Inbound photos are sized-checked, encoded as data URLs, and dispatched directly to `qwen/qwen3.8-27b` without disk persistence.
   - In-flight timeout guards, transient retry classification, and model cooldown tracking.

3. **WhatsApp Web Lifecycle Management:**
   - Real-time connection states (`CONNECTED`, `CONNECTING`, `DISCONNECTED`).
   - Dynamic QR code generation with countdown timer and automatic regeneration.
   - Monotonic `connectionGeneration` counters and QR freshness guards to prevent stale socket leaks.
   - Session logout with clean credential removal and atomic state reset.

4. **Cryptographic Memory Vault:**
   - Per-conversation thread history sealed with authenticated AES-256-GCM on disk.
   - 256-bit auto-generated keys in `data/security-keys.json` with strict `0600` permissions.
   - In-console decrypted conversation viewer and in-chat memory reset commands (`!reset`).

5. **Dark Claymorphic Control Console:**
   - Responsive multi-device layout (Desktop, Tablet, Mobile).
   - Tabs: Overview, WhatsApp Client, AI Models, Contacts & Access, Conversation Vault, Telemetry & Audits, Settings.
   - Real-time WebSocket event streaming (`whatsapp.status`, `whatsapp.qr`, `contact.detected`, `config.updated`).
   - Clean keyboard-accessible forms with focus rings, toast alerts, and confirmation dialogs.

6. **Deployment & Remote Access:**
   - Production Docker container and `docker-compose.yml` with persistent volume mounts.
   - Support for SSH tunneling, Tailscale Serve (private HTTPS mesh), Cloudflare Tunnels (Zero Trust login walls), and Caddy/Nginx reverse proxies.

### Constraints
- Unofficial Baileys protocol requires adherence to small-scale usage (5–10 approved contacts); not for production mass-messaging.
- Server binds to `127.0.0.1` locally; remote access must use secure tunnels or reverse proxies with HTTPS.

## Product Principles
1. **Safety First, Fail Closed:** All unknown incoming traffic is stopped until explicitly authorized.
2. **True Ground-Truth Observability:** Status indicators and telemetry streams reflect actual live socket and API states.
3. **Data Minimization:** Raw phone numbers and unencrypted message bodies are never written to logs or disk.
4. **Effortless Prototyping:** Dry-run mode allows complete prompt and vision testing before enabling live messaging.
