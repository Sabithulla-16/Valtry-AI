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

By default, the Valtry console and API bind to `127.0.0.1:3000`, so they are only reachable from the machine they run on. To open the console from your phone or laptop while away from home, use one of the methods below.

> [!IMPORTANT]
> **Keep `HOST=127.0.0.1`.** Every method below runs on the same machine as Valtry and forwards traffic to `localhost:3000`, so you never need to bind to `0.0.0.0`. Never port-forward port 3000 on your router.

### Choose a Method

| Method | Who can reach it | HTTPS | Stable URL | Best for |
| :--- | :--- | :---: | :---: | :--- |
| [SSH Tunnel](#option-1-ssh-tunnel-simplest-no-install) | Only you | *(n/a)* | *(n/a)* | Valtry running on a VPS or home server you can SSH into |
| [Tailscale Serve](#option-2-tailscale-serve-private-recommended) | Only your own devices | ✅ | ✅ | **Recommended.** Private access from your phone and laptop |
| [Cloudflare Tunnel](#option-3-cloudflare-tunnel) | Public (can be locked down with Cloudflare Access) | ✅ | Custom domain only | Public URL with a login wall in front |
| [Tailscale Funnel](#option-4-tailscale-funnel-public) | Public | ✅ | ✅ | Quick public URL if you already use Tailscale |
| [ngrok](#option-5-ngrok) | Public | ✅ | Free static domain | Short demos and testing |
| [Caddy / Nginx](#option-6-reverse-proxy-with-https-caddy--nginx) | Public | ✅ | ✅ | Valtry hosted on a VPS with your own domain |

> **Rule of thumb:** Prefer the private options (**SSH Tunnel**, **Tailscale Serve**). Valtry controls an active WhatsApp session, so exposing a public URL without an access layer means the administrator login page is reachable by the entire internet.

---

### Before You Expose the Console

Complete this security checklist before using any public method:

- [ ] Use a strong, unique admin password (a password manager is ideal). Do not reuse one from another service.
- [ ] Set a long random `LOCAL_API_KEY` in `.env` (or leave it empty if you do not use the REST API remotely).
- [ ] Set `ALLOWED_ORIGINS` in `.env` to your tunnel or domain URL, for example: `ALLOWED_ORIGINS=https://console.yourdomain.com`.
- [ ] Keep `WHATSAPP_DRY_RUN=true` until you have confirmed the remote setup works reliably.
- [ ] Do not leave quick or temporary tunnels running unattended.
- [ ] Never share your tunnel URL or one-time setup secret publicly.

---

### Option 1: SSH Tunnel (Simplest, No Install)

Use this if Valtry runs on a VPS or another machine you can SSH into. Nothing is exposed publicly, and the connection is encrypted by SSH.

On your laptop or client terminal:

```bash
ssh -N -L 3000:127.0.0.1:3000 youruser@your-server-ip
```

Then open `http://127.0.0.1:3000` in your laptop's browser.

- `-N` keeps the session open without executing a remote shell command.
- `-L 3000:127.0.0.1:3000` forwards your local port 3000 to the remote server's `127.0.0.1:3000`.
- If port 3000 is already in use locally, change the local port: e.g. `-L 8080:127.0.0.1:3000` and browse to `http://127.0.0.1:8080`.

**Keep it alive automatically (optional):**

```bash
# Debian / Ubuntu
sudo apt install autossh
autossh -M 0 -N -L 3000:127.0.0.1:3000 youruser@your-server-ip
```

On Windows, use the built-in OpenSSH client in PowerShell (same command) or PuTTY (Connection > SSH > Tunnels).

---

### Option 2: Tailscale Serve (Private, Recommended)

[Tailscale](https://tailscale.com/) creates an encrypted private mesh network (a "tailnet") between your own devices. `tailscale serve` publishes Valtry only inside your tailnet, with automatic HTTPS certificates. No public URL, no open ports.

1. **Install Tailscale on the machine running Valtry:**
   ```bash
   # Linux
   curl -fsSL https://tailscale.com/install.sh | sh

   # macOS (Homebrew)
   brew install --cask tailscale

   # Windows: Download installer from https://tailscale.com/download
   ```

2. **Sign in:**
   ```bash
   sudo tailscale up
   ```
   Open the printed link in a browser and authenticate.

3. **Install Tailscale on your mobile phone or laptop** (from App Store, Google Play, or the download page) and sign in with the same account.

4. **Enable HTTPS certificates (one-time):** In the [Tailscale Admin Console](https://login.tailscale.com/admin/dns), enable **MagicDNS** and **HTTPS Certificates**.

5. **Publish Valtry to your tailnet:**
   ```bash
   tailscale serve --bg 3000
   ```
   *(Requires Tailscale 1.52 or newer).* Check status with:
   ```bash
   tailscale serve status
   ```

6. **Open the console** from any device logged into your Tailscale account:
   ```text
   https://<machine-name>.<tailnet-name>.ts.net
   ```

To stop sharing:
```bash
tailscale serve reset
```

---

### Option 3: Cloudflare Tunnel

[Cloudflare Tunnel](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/) creates an outbound-only connection from your machine to Cloudflare's global edge network, so you do not need to open firewall ports and your origin IP address remains hidden.

1. **Install cloudflared:**
   ```bash
   # macOS
   brew install cloudflared

   # Windows
   winget install --id Cloudflare.cloudflared

   # Debian / Ubuntu
   sudo mkdir -p --mode=0755 /usr/share/keyrings
   curl -fsSL https://pkg.cloudflare.com/cloudflare-main.gpg | sudo tee /usr/share/keyrings/cloudflare-main.gpg >/dev/null
   echo 'deb [signed-by=/usr/share/keyrings/cloudflare-main.gpg] https://pkg.cloudflare.com/cloudflared any main' | sudo tee /etc/apt/sources.list.d/cloudflared.list
   sudo apt-get update && sudo apt-get install cloudflared
   ```
   *(For Docker and other platforms, see the [official downloads page](https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/)).*

#### A. Quick Tunnel (Testing Only, No Account Needed)

```bash
cloudflared tunnel --url http://localhost:3000
```

Cloudflare generates a random HTTPS URL such as `https://random-words.trycloudflare.com`. Open it from any device.
- The URL changes every time you restart the command.
- It is public, so anyone with the URL can reach your login page.
- Stop it with `Ctrl+C` when finished.

#### B. Permanent Tunnel with Your Own Domain

Requires a free Cloudflare account with a domain whose DNS is managed by Cloudflare:

1. **Log in:**
   ```bash
   cloudflared tunnel login
   ```
2. **Create the tunnel:**
   ```bash
   cloudflared tunnel create valtry
   ```
   *(Note the Tunnel UUID and credentials file path printed).*
3. **Create configuration (`~/.cloudflared/config.yml`):**
   ```yaml
   tunnel: <TUNNEL-UUID>
   credentials-file: /home/youruser/.cloudflared/<TUNNEL-UUID>.json
   ingress:
     - hostname: console.yourdomain.com
       service: http://localhost:3000
     - service: http_status:404
   ```
4. **Create the DNS route:**
   ```bash
   cloudflared tunnel route dns valtry console.yourdomain.com
   ```
5. **Run the tunnel:**
   ```bash
   cloudflared tunnel run valtry
   ```
6. **Install as a system service (Linux/macOS):**
   ```bash
   sudo cloudflared service install
   sudo systemctl enable --now cloudflared
   ```

#### C. Add a Login Wall with Cloudflare Access (Strongly Recommended)

Cloudflare Access adds an enterprise identity verification layer in front of Valtry before visitors reach your login page:

1. Open the [Cloudflare Zero Trust Dashboard](https://one.dash.cloudflare.com/) and go to **Access > Applications > Add an application > Self-hosted**.
2. Set the application domain to `console.yourdomain.com`.
3. Add a policy:
   - **Action:** `Allow`
   - **Include:** `Emails` &rarr; Enter your personal email address.
4. Save. Visitors must now verify with a one-time PIN sent to your email before they can view or interact with the Valtry console.

---

### Option 4: Tailscale Funnel (Public)

Funnel is the public counterpart to Tailscale Serve: anyone on the internet can open the URL. Use it only if you must access Valtry from a device that cannot run the Tailscale client.

1. Complete steps 1 through 4 from [Option 2: Tailscale Serve](#option-2-tailscale-serve-private-recommended).
2. Enable Funnel in the [Access Controls](https://login.tailscale.com/admin/acls) policy by adding the `funnel` attribute:
   ```json
   "nodeAttrs": [
     {
       "target": ["autogroup:member"],
       "attr": ["funnel"]
     }
   ]
   ```
3. Start Funnel:
   ```bash
   tailscale funnel --bg 3000
   tailscale funnel status
   ```
4. Open `https://<machine-name>.<tailnet-name>.ts.net` from any browser.

To stop sharing:
```bash
tailscale funnel reset
```

> [!WARNING]
> Funnel exposes your console to the public internet. Complete the [security checklist](#before-you-expose-the-console) before starting Funnel.

---

### Option 5: ngrok

[ngrok](https://ngrok.com/) is the quickest way to spin up a secure HTTPS URL for quick demonstrations.

1. Create a free account at [ngrok.com](https://ngrok.com/) and copy your authtoken.
2. Install ngrok:
   ```bash
   # macOS
   brew install ngrok

   # Linux (snap)
   sudo snap install ngrok

   # Windows (Chocolatey)
   choco install ngrok
   ```
3. Configure your authtoken:
   ```bash
   ngrok config add-authtoken <YOUR_AUTHTOKEN>
   ```
4. Start the tunnel:
   ```bash
   ngrok http 3000
   ```
5. *(Optional)* Use your free static domain from the ngrok dashboard:
   ```bash
   ngrok http --url=your-name.ngrok-free.app 3000
   ```

*Notes:*
- Add your ngrok URL to `ALLOWED_ORIGINS` in `.env` and restart Valtry.
- The tunnel stops when you close your terminal session.

---

### Option 6: Reverse Proxy with HTTPS (Caddy / Nginx)

Use this when hosting Valtry on a VPS with a static public IP and custom domain. The proxy handles SSL termination and reverse-proxies requests to Valtry on `127.0.0.1:3000`.

**Prerequisites:**
- DNS A record (`console.yourdomain.com`) pointing to your server's public IP.
- Firewall open for ports 80 and 443 only (port 3000 kept closed):
  ```bash
  sudo ufw allow 22/tcp
  sudo ufw allow 80/tcp
  sudo ufw allow 443/tcp
  sudo ufw deny 3000/tcp
  sudo ufw enable
  ```

#### Caddy (Automatic HTTPS — Recommended)

1. **Install Caddy (Debian / Ubuntu):**
   ```bash
   sudo apt install -y debian-keyring debian-archive-keyring apt-transport-https curl
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | sudo gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
   curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | sudo tee /etc/apt/sources.list.d/caddy-stable.list
   sudo apt update && sudo apt install caddy
   ```

2. **Configure `/etc/caddy/Caddyfile`:**
   ```caddy
   console.yourdomain.com {
       reverse_proxy 127.0.0.1:3000
   }
   ```

3. **Reload:**
   ```bash
   sudo systemctl reload caddy
   ```
   *Caddy automatically provisions and renews Let's Encrypt certificates and supports WebSocket upgrades natively.*

#### Nginx + Certbot

1. **Install:**
   ```bash
   sudo apt install -y nginx certbot python3-certbot-nginx
   ```

2. **Configure `/etc/nginx/sites-available/valtry`:**
   ```nginx
   server {
       listen 80;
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
           proxy_read_timeout 86400;
       }
   }
   ```

3. **Enable site and reload:**
   ```bash
   sudo ln -s /etc/nginx/sites-available/valtry /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. **Obtain SSL Certificate:**
   ```bash
   sudo certbot --nginx -d console.yourdomain.com
   ```

---

### Troubleshooting Remote Access

| Problem | Root Cause & Resolution |
| :--- | :--- |
| **502 Bad Gateway** or tunnel connects but page fails | Valtry is not running, or bound to a different port. Confirm `npm start` is active and `PORT=3000`. |
| **Console loads but live QR / telemetry do not update** | WebSockets are blocked. In Nginx, verify `Upgrade` and `Connection` headers are configured. Caddy, Cloudflare, Tailscale, and ngrok support WebSockets natively. |
| **Origin or CORS error in browser console** | Add your full tunnel URL (including `https://`) to `ALLOWED_ORIGINS` in `.env`, then restart Valtry. |
| **Cannot log in over HTTPS but works locally** | Ensure your reverse proxy forwards `X-Forwarded-Proto: https` so cookie and security checks succeed. |
| **Tunnel URL changed unexpectedly** | Quick Cloudflare tunnels and free ngrok URLs assign dynamic subdomains. Use a permanent Cloudflare tunnel or a static ngrok domain. |
| **`tailscale serve` command not recognized** | Upgrade Tailscale to version 1.52 or newer (`sudo tailscale update`). |
| **Funnel does not start** | Ensure Funnel is enabled in your Tailscale admin Access Controls ACL file. |
| **Port 3000 reachable directly from the internet** | Block port 3000 in your firewall (`sudo ufw deny 3000/tcp`) and confirm `HOST=127.0.0.1` in `.env`. |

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
