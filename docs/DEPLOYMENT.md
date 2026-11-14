# Valtry WhatsApp AI — Production Deployment & Network Configuration

## 1. Network Binding & Host Configuration

By default, Valtry WhatsApp AI binds to `127.0.0.1` (loopback) to prevent exposing the management interface to the local network before it is properly secured.

### Local Development / Same Device
```bash
HOST=127.0.0.1
PORT=3000
```

### Local Area Network (LAN) Access for Mobile Devices
To connect a Flutter mobile app running on your phone via Wi-Fi:
1. Determine your host computer's LAN IP address (e.g., `192.168.1.100` via `ipconfig` or `ip addr`).
2. Set `HOST` in `.env`:
   ```bash
   HOST=0.0.0.0
   PORT=3000
   ```
3. In the Flutter application, enter `http://192.168.1.100:3000/api/v1` as the Server URL.
4. Complete initial administrator setup immediately. All management endpoints fail closed and require authentication.

---

## 2. Production Remote Access with HTTPS & Reverse Proxy

For internet or remote management, never expose raw HTTP directly over public ports. Always use a reverse proxy terminating TLS (HTTPS and WSS).

### Example: Nginx Reverse Proxy Configuration

```nginx
server {
    listen 443 ssl http2;
    server_name valtry.yourdomain.com;

    ssl_certificate /etc/letsencrypt/live/valtry.yourdomain.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/valtry.yourdomain.com/privkey.pem;

    # Rate limiting
    limit_req_zone $binary_remote_addr zone=valtry_limit:10m rate=30r/s;
    limit_req zone=valtry_limit burst=50 nodelay;

    # Proxy to Node.js backend
    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;

        # WebSocket support for Socket.IO
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";

        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;

        # Timeouts for persistent WebSockets
        proxy_read_timeout 86400s;
        proxy_send_timeout 86400s;
    }
}
```

### Example: Caddy Configuration (Automatic HTTPS)

```caddy
valtry.yourdomain.com {
    reverse_proxy 127.0.0.1:3000
}
```

---

## 3. Database & Memory Backups

The application state is stored in:
- `data/valtry.db` (SQLite database: admin accounts, runtime settings, contacts, metrics)
- `data/conversations.enc` (AES-256-GCM encrypted conversation memory)
- `data/whatsapp-auth/` (WhatsApp credentials)

### Backup Command
You can trigger a transactional database checkpoint and backup using:
```bash
node -e "import('./src/database/database.js').then(async (m) => { await m.initializeDatabase(); const dest = await m.backupDatabase(); console.log('Backup saved at:', dest); m.closeDatabase(); });"
```

---

## 4. Process Supervision (PM2 / Systemd)

Run Valtry WhatsApp AI continuously with PM2:

```bash
# Install PM2
npm install -g pm2

# Start service
pm2 start src/index.js --name "valtry-whatsapp-ai"

# Save process list & enable on boot
pm2 save
pm2 startup
```
