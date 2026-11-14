# Valtry WhatsApp AI

<p align="center">
  <img src="https://img.shields.io/badge/Node.js-%3E%3D22.12.0-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-v4-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white" alt="Tailwind CSS v4" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite 8" />
  <img src="https://img.shields.io/badge/SQLite-WAL_Mode-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
  <img src="https://img.shields.io/badge/Socket.IO-Realtime-010101?style=flat-square&logo=socketdotio&logoColor=white" alt="Socket.IO" />
  <img src="https://img.shields.io/badge/WhatsApp-Baileys-25D366?style=flat-square&logo=whatsapp&logoColor=white" alt="WhatsApp Baileys" />
  <img src="https://img.shields.io/badge/AI_Inference-Groq_Cloud-F55036?style=flat-square&logo=fastapi&logoColor=white" alt="Groq Cloud" />
  <img src="https://img.shields.io/badge/Security-AES--256--GCM-blue?style=flat-square" alt="AES-256-GCM" />
  <img src="https://img.shields.io/badge/License-MIT-green.svg?style=flat-square" alt="License MIT" />
</p>

> **Private, Zero-Trust Personal AI Assistant for WhatsApp with Multi-Model Cascading and Claymorphic Web Console.**

Valtry WhatsApp AI connects your personal WhatsApp account to ultra-fast Groq Cloud inference (Llama, GPT-OSS, and Qwen Vision models) through an isolated, zero-trust local proxy. It features memory encryption at rest, real-time WebSocket telemetry, interactive OpenAPI documentation, and a reactive dark claymorphic control console.

---

## Architecture & Core Capabilities

- **Zero-Trust Contact Firewall**: Senders default to `PENDING` approval. Only explicitly approved contacts or the linked administrator can interact with the AI assistant. Incoming spam and unauthorized broadcast events are dropped at the network boundary.
- **Multi-Model Intelligence Cascade**: Automatic tiered failover routing across Groq inference models (`openai/gpt-oss-120b` &rarr; `openai/gpt-oss-20b` &rarr; `qwen/qwen3.8-27b`). Handles rate limits (HTTP 429), model outages, and reasoning tokens automatically.
- **Multimodal Vision Pipeline**: Inbound photos and screenshots are safely downsampled, size-bounded, and routed directly to visual reasoning models with zero on-disk media retention.
- **Cryptographic Memory Vault**: Chat histories and metadata are sealed using authenticated AES-256-GCM encryption on disk (encrypted at rest) and indexed by HMAC-SHA-256 pseudonymous identifiers (`chat_<64-hex>`). No plain-text phone numbers, JIDs, or conversation transcripts are ever persisted unencrypted.
- **Modern Dark Claymorphic Console**: Single-page application built with React 19, Tailwind CSS v4, Lucide icons, and Socket.IO. Provides live QR pairing, real-time contact whitelisting, pipeline telemetry, and conversation decryption controls.
- **Embedded SQLite Persistence**: State, audit logs, and runtime configurations are managed via Node.js native SQLite with Write-Ahead Logging (WAL) and automated migrations.

---

## System Architecture

```mermaid
flowchart TB
    subgraph WhatsApp["WhatsApp Network"]
        WA_App["WhatsApp Mobile App / Contacts"]
    end

    subgraph Valtry_Host["Valtry Host Environment (127.0.0.1:3000)"]
        subgraph Gateway["Ingestion & Zero-Trust Layer"]
            Baileys["Baileys Socket Client<br/>(WebSocket Engine)"]
            Firewall{"Zero-Trust Firewall<br/>• Self-Chat Check<br/>• Allowlist Filter<br/>• Group Isolation"}
        end

        subgraph Core["Core Application & Realtime"]
            API["Express API Server<br/>• Swagger Docs (/api/docs)<br/>• Session Auth & HMAC Validation"]
            SocketServer["Socket.IO Server<br/>(Telemetry & State Sync)"]
            Router["Multi-Model Router<br/>• Cascade Failover<br/>• Image Processing Pipeline"]
        end

        subgraph Storage["Encrypted Storage & State"]
            CryptoStore["Cryptographic Store<br/>• AES-256-GCM Encryption<br/>• HMAC-SHA-256 Identifiers<br/>• data/security-keys.json"]
            SQLite["Node:SQLite Database<br/>• WAL Mode<br/>• Migrations & Audits<br/>• data/valtry.db"]
        end

        subgraph Frontend["Claymorphic Control Console"]
            UI["React 19 + Tailwind v4 SPA<br/>• Live QR Scanner<br/>• Contact Approval Wall<br/>• AI Cascade Telemetry<br/>• Memory Vault Decryptor"]
        end
    end

    subgraph Cloud["External AI Inference"]
        Groq["Groq Cloud API<br/>• GPT-OSS 120B (Primary)<br/>• GPT-OSS 20B (Fallback)<br/>• Qwen 27B (Vision)"]
    end

    WA_App <-->|Encrypted WS| Baileys
    Baileys --> Firewall
    Firewall -->|Approved| Router
    Firewall -->|Pending / Blocked| SQLite
    Router <-->|HTTPS REST| Groq
    Router <--> CryptoStore
    CryptoStore <--> SQLite
    API <--> SQLite
    SocketServer <--> UI
    API <--> UI
```

---

## Message Processing Flow

```mermaid
flowchart TD
    Start["Incoming WhatsApp Message"] --> FromMe{"Sent by Bot itself?"}
    FromMe -->|Yes| Drop["Drop Message (Loop Prevention)"]
    FromMe -->|No| CheckBroadcast{"Broadcast or Status?"}
    CheckBroadcast -->|Yes| Drop
    CheckBroadcast -->|No| CheckGroup{"Is Group Chat?"}
    CheckGroup -->|Yes & Groups Disabled| Drop
    CheckGroup -->|No / Allowed| CheckSelf{"Administrator Self-Chat?"}
    
    CheckSelf -->|Yes| ProcessMsg["Process Message Immediately"]
    CheckSelf -->|No| CheckAllowlist{"Contact Status in DB?"}
    
    CheckAllowlist -->|BLOCKED| Drop
    CheckAllowlist -->|NEW / PENDING| HoldPending["Record as PENDING in Console<br/>Notify Administrator"]
    CheckAllowlist -->|APPROVED| Freshness{"Message Fresh?<br/>(Within 2m window)"}
    
    Freshness -->|No| Drop
    Freshness -->|Yes| ProcessMsg

    ProcessMsg --> CommandCheck{"Starts with '!' Command?"}
    CommandCheck -->|Yes: !reset / !status / !models / !help| ExecCommand["Execute In-Chat Command<br/>& Send Notice"]
    CommandCheck -->|No: Chat Prompt| MediaCheck{"Contains Image / Photo?"}

    MediaCheck -->|Yes| ProcessImage["Download & Bounds-Check Image<br/>Convert to Base64 Data URL"]
    ProcessImage --> VisionRoute["Dispatch to Vision Model<br/>(qwen/qwen3.8-27b)"]
    MediaCheck -->|No| PrimaryRoute["Dispatch to Primary Model<br/>(openai/gpt-oss-120b)"]

    PrimaryRoute --> RateLimitCheck{"Rate Limited (429) or Outage?"}
    RateLimitCheck -->|Yes| FallbackRoute["Cascade to Secondary Fallback<br/>(openai/gpt-oss-20b)"]
    RateLimitCheck -->|No| ReplyReady["AI Reply Generated"]
    FallbackRoute --> ReplyReady
    VisionRoute --> ReplyReady

    ReplyReady --> EncryptMemory["Encrypt Turn with AES-256-GCM<br/>Store in data/valtry.db"]
    EncryptMemory --> DryRunCheck{"WHATSAPP_DRY_RUN Enabled?"}
    DryRunCheck -->|True| Simulate["Log Reply in Console<br/>& Forward to Self-Chat Only"]
    DryRunCheck -->|False| SendLive["Send Live WhatsApp Reply<br/>to Approved Contact"]
```

---

## Prerequisites

- **Node.js**: `v22.12.0` or higher (utilizes native `node:sqlite` and aligns with Vite 8 requirements).
- **Package Manager**: `npm` (v10+).
- **Groq Cloud API Key**: Free or paid API key from [Groq Console](https://console.groq.com/keys).
- **Dedicated WhatsApp Account**: A secondary or test phone number is strongly recommended.

---

## Quick Start & Installation

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/your-username/valtry-whatsapp-ai.git
cd valtry-whatsapp-ai
npm install
```

### 2. Configure Environment

Copy the example environment configuration:

```bash
cp .env.example .env
```

Edit `.env` with your preferred editor and provide your Groq API credentials:

```env
# Groq Cloud API
GROQ_BASE_URL=https://api.groq.com/openai/v1
GROQ_API_KEY=gsk_your_actual_groq_api_key_here

# Primary AI Model & Parameters
GROQ_MODEL=openai/gpt-oss-120b
GROQ_TIMEOUT_MS=60000

# Server Binding
HOST=127.0.0.1
PORT=3000

# WhatsApp Integration
WHATSAPP_ENABLED=true
WHATSAPP_DRY_RUN=true
ALLOW_GROUPS=false
```

> **Tip:** Keep `WHATSAPP_DRY_RUN=true` during initial setup. In dry-run mode, the AI generates responses in the console and administrative self-chat without sending live WhatsApp messages to other contacts.

See the [Configuration Reference](#configuration-reference) for every available variable.

### 3. Build the Dashboard UI

Compile the Vite + Tailwind CSS frontend bundle into the `public/` directory:

```bash
npm run build:ui
```

### 4. Start the Application

```bash
npm start
```

On first startup, Valtry will:
1. Automatically initialize the cryptographic store with master encryption keys (`data/security-keys.json`).
2. Run database migrations and configure SQLite WAL mode (`data/valtry.db`).
3. Generate a secure **One-Time Administrator Setup Secret** and display it in the terminal log:

```text
============================================================
[Auth] INITIAL SETUP REQUIRED
[Auth] One-Time Setup Secret:
       a1b2c3d4e5f6... (48 characters)
[Auth] Open http://127.0.0.1:3000 to configure admin credentials.
============================================================
```

---

## First-Time Console Setup

1. Open your browser and navigate to `http://127.0.0.1:3000`.
2. Click **"First time setup? Configure with setup secret"**.
3. Paste the **48-character Setup Secret** from your terminal logs.
4. Set your administrator username and password (minimum 8 characters).
5. Click **Complete Setup** to initialize and securely seal the admin account.

---

## WhatsApp Device Pairing

1. Navigate to the **WhatsApp Client** tab in the Valtry Console.
2. Click **Initialize & Connect**.
3. Open WhatsApp on your mobile phone:
   - Go to **Settings > Linked Devices > Link a Device**.
   - Point your phone's camera at the QR code displayed in the console.
4. Once authenticated, the status badge will switch to **CONNECTED** and display your linked account info.

---

## Managing Contacts & Access

Valtry enforces a strict Zero-Trust incoming message policy:

1. When a contact messages your WhatsApp number for the first time, their message is blocked and they are placed in **PENDING** status.
2. Open the **Contacts & Access** tab in the console.
3. Review pending requests and click **Approve** to allow them to receive AI assistance, or **Block** to permanently drop messages from that sender.
4. **Self-Chat Access:** Messages sent from the administrator's linked number to itself ("Message Yourself") are automatically authenticated and allow you to test prompts, inspect model routing, or clear memory via `!reset`.

---

## Going Live (Disabling Dry Run)

By default `WHATSAPP_DRY_RUN=true`.

- **Dry run does:** connect to WhatsApp, receive messages, run the AI pipeline, and show output in the console and your self-chat.
- **Dry run does not:** send any AI reply to other contacts.

To go live:

1. Test thoroughly in self-chat first.
2. Approve only contacts you know.
3. Set `WHATSAPP_DRY_RUN=false` in `.env` (or toggle Dry Run directly from the console header).
4. Restart the application: `npm start`.

---

## Bot Commands

Send these in your direct chat or self-chat ("Message Yourself"):

| Command | Aliases | Description |
| :--- | :--- | :--- |
| `!reset` | `!clear` | Clears conversation memory history for the active chat thread. |
| `!status` | `!ai status` | Displays live AI connection status, active models, and dry-run mode. |
| `!models` | `!ai models` | Displays configured primary text model, fallback cascade, and vision model. |
| `!help` | `!ai` | Displays the help menu with all available in-chat commands. |

---

## Configuration Reference

| Variable | Default | Description |
| :--- | :--- | :--- |
| `GROQ_API_KEY` | *(required)* | Groq Cloud API key for ultra-fast model inference. |
| `GROQ_BASE_URL` | `https://api.groq.com/openai/v1` | Groq OpenAI-compatible Chat Completions endpoint. |
| `GROQ_MODEL` | `openai/gpt-oss-120b` | Primary text model (entrypoint for the failover cascade). |
| `TEXT_MODEL_PRIMARY` | `openai/gpt-oss-120b` | Primary text model identifier (overrides `GROQ_MODEL`). |
| `TEXT_MODEL_FALLBACKS` | `openai/gpt-oss-20b,qwen/qwen3.8-27b` | Comma-separated list of fallback models for tiered rate-limit failover. |
| `VISION_MODEL` | `qwen/qwen3.8-27b` | Model used for visual reasoning and inbound WhatsApp image analysis. |
| `OSS_REASONING_EFFORT` | `low` | Reasoning effort for OSS reasoning models (`none`, `low`, `medium`, `high`). |
| `QWEN_REASONING_EFFORT`| `none` | Reasoning effort for Qwen models (`none`, `default`). |
| `GROQ_TIMEOUT_MS` | `60000` | Per-request inference timeout in milliseconds. |
| `MAX_IMAGE_BYTES` | `12000000` (12 MB) | Upper size limit for incoming WhatsApp media processing. |
| `HOST` | `127.0.0.1` | Local network interface binding (keep `127.0.0.1` for security). |
| `PORT` | `3000` | HTTP and WebSocket server port. |
| `LOCAL_API_KEY` | *(empty)* | Optional Bearer token for programmatic REST API access. |
| `WHATSAPP_ENABLED` | `true` | Enables or disables the Baileys WhatsApp client adapter. |
| `WHATSAPP_DRY_RUN` | `true` | Simulates responses in console without sending live WhatsApp replies. |
| `WHATSAPP_DISCOVERY_MODE` | `false` | Captures only the first incoming private chat JID for setup. |
| `ALLOWED_CHAT_IDS` | *(empty)* | Comma-separated allowlist of permitted phone numbers or HMAC IDs. |
| `ALLOWED_CHAT_IDS_HASHED` | `false` | Set to `true` when allowlist contains HMAC pseudonymous IDs (`chat_<hash>`). |
| `ALLOW_GROUPS` | `false` | Enables or disables bot responses inside WhatsApp group chats. |
| `WA_AUTH_DIR` | `./data/whatsapp-auth` | Storage path for multi-file Baileys authentication session tokens. |
| `WA_QR_IMAGE_PATH` | `./data/whatsapp-qr.png` | Local filesystem path where the generated QR PNG is cached. |
| `MEMORY_ENCRYPTION_KEY` | *(auto-generated)* | 32-byte Base64 key for AES-256-GCM conversation memory encryption. |
| `MEMORY_ID_HMAC_KEY` | *(auto-generated)* | 32-byte Base64 key for HMAC-SHA-256 pseudonymous identifier creation. |
| `MAX_HISTORY_MESSAGES` | `12` | Maximum message turns retained in the encrypted memory context window. |
| `AI_SYSTEM_PROMPT` | *(built-in default)* | Custom master prompt directing Valtry AI assistant tone and boundaries. |

---

## Privacy & Security Model

- **Encrypted at rest:** Chat history and conversation metadata are sealed with authenticated AES-256-GCM encryption before writing to disk.
- **Pseudonymous Identifiers:** Phone numbers and WhatsApp JIDs are converted to one-way HMAC-SHA-256 digests (`chat_<64-hex>`). Plain-text phone numbers are never stored in the conversation store.
- **Not end-to-end with Groq:** To generate replies, message text (and downsampled images) is transmitted over HTTPS to Groq Cloud. Review [Groq's Privacy Policy](https://groq.com/privacy-policy/) before using this with confidential conversations.
- **Key Location:** `data/security-keys.json` contains your 256-bit encryption and HMAC keys. This file is generated with strict `0600` permissions.

> [!WARNING]
> **Back up `data/security-keys.json`.** If this file is lost or deleted, all previously encrypted conversation memories become permanently unrecoverable. Keep a secure backup in a separate location.

---

## Remote Access

The console binds to `127.0.0.1` by default for security. **Do not expose it directly to the public internet** by binding to `0.0.0.0` without authentication and HTTPS. If you need remote access, put it behind a secure reverse proxy (Caddy, nginx) with **HTTPS**, or use a private encrypted mesh network such as Tailscale or WireGuard.

---

## Running 24/7

### 1. Using Docker & Docker Compose (Recommended)

Valtry includes production-ready container configurations:

```bash
# Build and run in background with persistent volume
docker compose up -d --build

# View container logs
docker compose logs -f

# Stop container
docker compose down
```

The `./data` directory is mounted into `/app/data` inside the container, preserving database records, encryption keys, and Baileys WhatsApp authentication credentials across container updates.

### 2. Using PM2 (Node Process Manager)

```bash
npm install -g pm2
pm2 start src/index.js --name valtry-ai
pm2 save
pm2 startup
```

### 3. Using systemd (`/etc/systemd/system/valtry.service`)

```ini
[Unit]
Description=Valtry WhatsApp AI Assistant
After=network.target

[Service]
WorkingDirectory=/opt/valtry-whatsapp-ai
ExecStart=/usr/bin/node src/index.js
Restart=on-failure
RestartSec=5
User=valtry
Environment=NODE_ENV=production

[Install]
WantedBy=multi-user.target
```

Enable and start the service:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now valtry.service
```

---

## Remote Access & Public Link Tunneling

By default, the Valtry console and API bind to `127.0.0.1:3000` to prevent unintended internet exposure. To access the web console remotely from your phone, laptop, or away from home, choose one of the following secure tunneling or reverse proxy methods:

### Option 1: Cloudflare Tunnel (Recommended — Free, HTTPS, No Open Ports)

Cloudflare Tunnels create a secure outbound connection from your machine to Cloudflare's edge without exposing your home IP or opening firewall ports.

1. **Quick Ad-Hoc Public URL:**
   ```bash
   # Install cloudflared, then run:
   cloudflared tunnel --url http://localhost:3000
   ```
   Cloudflare outputs a random HTTPS URL (e.g., `https://random-subdomain.trycloudflare.com`) giving instant, secure access to your Valtry console.

2. **Persistent Custom Domain:**
   ```bash
   cloudflared tunnel create valtry
   cloudflared tunnel route dns valtry console.yourdomain.com
   cloudflared tunnel run valtry
   ```

### Option 2: Tailscale Funnel / Serve (Encrypted WireGuard Mesh)

If you already use [Tailscale](https://tailscale.com/):

- **Private Encrypted Mesh (Tailnet Devices Only):**
  ```bash
  tailscale serve --bg 3000
  ```
- **Public Internet Funnel with HTTPS:**
  ```bash
  tailscale funnel --bg 3000
  ```

### Option 3: Ngrok

```bash
# Install ngrok and start an HTTP tunnel
ngrok http 3000
```
Ngrok provides an HTTPS URL redirecting traffic to your local server. Remember to add your ngrok domain to `ALLOWED_ORIGINS` if strict origin checking is enabled.

### Option 4: LocalTunnel (Zero-Install Quick Test)

```bash
npx localtunnel --port 3000
```

### Option 5: Production Reverse Proxy with HTTPS (Caddy / Nginx)

For self-hosted VPS or cloud servers with a domain:

**Caddy (`/etc/caddy/Caddyfile` — Automatic Let's Encrypt SSL):**
```caddy
console.yourdomain.com {
    reverse_proxy 127.0.0.1:3000
}
```

**Nginx (`/etc/nginx/sites-available/valtry`):**
```nginx
server {
    server_name console.yourdomain.com;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

---

## Available NPM Scripts

| Command | Description |
| :--- | :--- |
| `npm start` | Starts the production server daemon (`node src/index.js`). |
| `npm run dev` | Runs the server in watch mode with automatic reload on changes. |
| `npm run build:ui` | Compiles the React + Tailwind CSS client bundle for production. |
| `npm run dev:ui` | Starts the Vite development server with Hot Module Replacement (HMR). |
| `npm test` | Runs the complete automated test suite (`npm run check`). |
| `npm run check` | Validates syntax and executes all 14 unit and integration test suites. |
| `npm run models` | Queries Groq Cloud and lists all accessible models. |
| `npm run test:ai` | Verifies end-to-end connectivity and inference with the Groq API. |

---

## Troubleshooting

| Problem | Fix |
| :--- | :--- |
| `node:sqlite` not found / Node errors | Upgrade to Node 22.12+ (supports native `node:sqlite` and Vite 8 requirements). |
| `ExperimentalWarning: SQLite` in logs | Harmless on Node 22. It is printed because the module is still marked experimental. |
| QR code not showing | Click **Initialize & Connect** again in the console, check terminal logs, and ensure `WHATSAPP_ENABLED=true`. |
| Logged out / session expired | Remove the linked device in WhatsApp mobile app, delete `./data/whatsapp-auth`, restart, and re-scan the QR code. |
| Groq `401` Unauthorized | API key is invalid or unset. Update `GROQ_API_KEY` in `.env` or in the console Settings tab. |
| Groq `429` Rate Limit | Rate limited on primary model. The cascade fails over to fallback models automatically. |
| Model not found | Run `npm run models` to check your available models, then update `GROQ_MODEL`. |
| Console won't load | Run `npm run build:ui` first to compile the Vite frontend bundle into `public/`. |

---

## Continuous Integration & Automated Testing

This repository includes a GitHub Actions CI pipeline located at [`.github/workflows/ci.yml`](.github/workflows/ci.yml):

- Executes syntax validation and static checks across all backend and frontend source files.
- Runs 14 isolated, network-independent test suites covering encryption, HMAC pseudonymization, model routing, rate limiting, and REST/WebSocket APIs.
- Validates that the frontend bundle builds cleanly.

---

## Important Disclaimers, Risks & Acceptable Use Policy

> [!CAUTION]
> **PLEASE READ THIS SECTION CAREFULLY BEFORE DEPLOYING OR CONNECTING ANY WHATSAPP ACCOUNT.**

### 1. Unofficial Baileys Protocol & Account Ban Risks
- Valtry WhatsApp AI utilizes **Baileys**, an open-source, reverse-engineered implementation of the WhatsApp Web WebSocket protocol.
- **This project is NOT affiliated with, sponsored by, or endorsed by Meta Platforms, Inc. or WhatsApp LLC.**
- Meta actively monitors and enforces strict restrictions against automated use of consumer WhatsApp accounts. Automated activity that violates WhatsApp Terms of Service can result in **permanent account bans, phone number restrictions, or temporary IP rate limits**.
- **Never connect your primary personal or mission-critical business WhatsApp number.** Always use a secondary, disposable phone number or a dedicated testing SIM card.

### 2. Strictly Intended for Personal and Small-Scale Use
- Valtry is designed and architected exclusively for:
  - **Personal productivity and self-assistance** (using WhatsApp's "Message Yourself" feature).
  - **Private prototyping and educational experimentation**.
  - **Controlled small-scale use with 5 to 10 known, approved contacts** (family, friends, or trusted team members).

### 3. Prohibited Use Cases (Do NOT Use For Production Automations)
Under no circumstances should this software be deployed for:
- ❌ **Commercial mass marketing or promotional broadcasts**
- ❌ **Unsolicited messaging, cold outreach, or lead generation**
- ❌ **High-volume customer support ticketing or enterprise bot services**
- ❌ **Scraping user profiles, status updates, or group chat metadata**
- ❌ **Large public WhatsApp group automations**

### 4. Operational Best Practices
- **Keep Dry Run Enabled:** Validate responses locally before enabling live dispatches.
- **Enforce the Zero-Trust Wall:** Keep `ALLOW_GROUPS=false` and do not approve unfamiliar senders.
- **Maintain Low Request Frequency:** Human-like interaction volumes prevent pattern-detection heuristics from triggering account flags.

---

## License

MIT License. See [LICENSE](LICENSE) for details. Use entirely at your own risk.
