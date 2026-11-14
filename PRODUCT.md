# Product

<!-- impeccable:product-schema 1 -->

## Platform
web

## Stack
Modern Web Admin Dashboard: React / Vite + Tailwind CSS (SPA) connecting over HTTP REST and WebSocket (`socket.io-client`) to the local Express backend (`http://localhost:3000/api/v1`).

## Users
Primary User: System Administrators, AI Engineers, and Community Operators running Valtry WhatsApp AI.
Situation: Managing a local or hosted Baileys WhatsApp client powered by Groq Cloud inference, responsible for privacy, model routing health, and strict user access control.
Job: Monitor connection lifecycle, approve or revoke user access in real time, configure AI model failover and quotas, audit conversation history securely, and troubleshoot runtime events.

## Product Purpose
Valtry WhatsApp AI Admin Console provides a comprehensive, secure, and observable control plane for managing an unofficial WhatsApp bot bridge. Success means zero unauthorized access, reliable model uptime with fallback chains, instant QR re-authentication, full auditability, and clear operational visibility over conversation memory.

## Positioning
An enterprise-grade, privacy-first management console for high-performance open-source WhatsApp AI bots, featuring cryptographic memory guarantees (AES-256-GCM + HMAC-SHA-256 pseudonymization), granular multi-tier contact authorization, and real-time Groq model router failover.

## Operating Context
- Deployed as a web dashboard accessible via desktop/tablet browsers.
- Interacts with a stateful Node.js backend using SQLite WAL persistence, Baileys socket connection, and encrypted files on disk.
- Operates in environments ranging from local developer machines (`localhost:3000`) to internal network VPS servers.
- Continuous real-time updates pushed via WebSocket events (`whatsapp.status`, `whatsapp.qr`, `contact.detected`, `ai.request.*`, `config.updated`).

## Capabilities and Constraints
### Capabilities
1. **Authentication & Security Setup**:
   - One-time initial setup flow with `setupSecret` from server files/logs.
   - JWT authentication with access/refresh token rotation, rate-limited login, and password management.
2. **WhatsApp Lifecycle & Session Management**:
   - Live socket status indicator (CONNECTED, CONNECTING, DISCONNECTED).
   - Dynamic QR code generation, rendering, and countdown expiry for WhatsApp Web multi-device pairing.
   - One-click Connect, Disconnect, and Logout (session wipe).
   - Display of linked WhatsApp JID, phone number, and profile name.
   - Dry-run and Group messaging switches.
3. **Contact Access Control & Allowlist**:
   - Real-time detection alerts for incoming unknown senders (`PENDING`).
   - One-click Approve, Reject, Revoke, and Delete actions.
   - Manual contact addition by phone number or JID with pre-approval.
   - Privacy-preserving masked phone numbers and HMAC-hashed chat identifiers.
4. **AI Provider & Model Router Management**:
   - Groq API credentials management with masked display and live connection test.
   - Model catalog browsing, latency, quota, cooldown, and error tracking.
   - Active model selector: Primary Text Model, Fallback Models chain, and Vision Model.
   - On-demand single-turn model completion test.
5. **Conversations & Memory Explorer**:
   - Thread list with contact metadata, last active timestamp, and message counts.
   - Decrypted message viewer showing user/assistant exchanges and vision payload markers.
   - One-click conversation wipe / reset (`!reset`).
   - Global memory storage metrics and database statistics.
6. **Live Telemetry & Audit Logs**:
   - Real-time event stream (WebSocket events for socket states, incoming messages, AI durations).
   - Filterable security audit logs (logins, contact approvals, model changes, config updates).
   - Runtime configuration editor for AI, WhatsApp, and response formatting rules.

### Constraints
- Unofficial WhatsApp integration requires fast discovery and safe reconnect flows.
- PII must remain masked in non-administrative views; cryptographic HMAC hashes are used as identifiers.
- Dashboard must remain resilient when backend or WhatsApp socket is disconnected.

## Brand Commitments
- Name: Valtry WhatsApp AI Console
- Aesthetic Tone: Clean Minimalist Enterprise SaaS (balanced neutral theme, high legibility, structured cards, precise data density).
- Voice: Clear, technical, calm, and reassuring in error states.

## Evidence on Hand
- Complete OpenAPI v3 specification at `docs/openapi.yaml`.
- Detailed REST API documentation at `docs/API.md`.
- Architecture & Security specifications at `docs/ARCHITECTURE.md` and `docs/SECURITY.md`.
- Live WebSocket event documentation at `docs/WEBSOCKET_EVENTS.md`.
- Verified test suites for Auth, Contacts, Config, AI Router, and Socket Integration in `scripts/`.

## Product Principles
1. **Safety First, Fail Closed**: Default to non-approved contact rejection and dry-run safety until explicitly authorized.
2. **Real-Time Observability**: Always reflect the ground truth of the WhatsApp socket, AI inference latencies, and pending queues via live WebSocket feeds.
3. **Information Density with Restraint**: Clean enterprise layout with structured cards, unambiguous status badges, and zero decorative fluff.
4. **Instant Actionability**: Urgent workflows (QR code pairing, approving a pending customer, toggling emergency fallback) must be accessible within one click.

## Accessibility & Inclusion
- WCAG 2.1 AA compliance: minimum 4.5:1 text contrast on light/dark surfaces.
- Full keyboard navigability for modal dialogs, tables, and quick approval buttons.
- Clear status indicators combining color, icons, and text labels (never color alone).
