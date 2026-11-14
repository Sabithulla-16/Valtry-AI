# Valtry WhatsApp AI — REST API Reference (v1)

Base URL: `http://<host>:<port>/api/v1`  
Interactive Swagger UI: `http://<host>:<port>/api/docs`

All responses follow a consistent JSON envelope format.

### Success Response Envelope
```json
{
  "success": true,
  "data": {},
  "message": "Operation completed successfully"
}
```

### Error Response Envelope
```json
{
  "success": false,
  "error": {
    "code": "INVALID_REQUEST",
    "message": "Descriptive message without internal stack traces"
  }
}
```

---

## 1. Authentication (`/api/v1/auth`)

### 1.1 Check Setup Status
- **Method**: `POST`
- **Path**: `/api/v1/auth/setup-status`
- **Auth**: None
- **Response**:
```json
{
  "success": true,
  "data": { "isSetupComplete": false },
  "message": "Setup status checked successfully"
}
```

### 1.2 Initial Administrator Setup
- **Method**: `POST`
- **Path**: `/api/v1/auth/setup`
- **Auth**: None (Protected by one-time setup secret)
- **Body**:
```json
{
  "username": "admin",
  "password": "StrongPassword123!",
  "setupSecret": "<setup-secret-from-console-or-env>"
}
```
- **Response**: `201 Created`

### 1.3 Administrator Login
- **Method**: `POST`
- **Path**: `/api/v1/auth/login`
- **Auth**: None (Rate limited: 10 attempts per 15 min)
- **Body**:
```json
{
  "username": "admin",
  "password": "StrongPassword123!"
}
```
- **Response**: `200 OK`
```json
{
  "success": true,
  "data": {
    "accessToken": "a1b2c3d4...",
    "refreshToken": "e5f6g7h8...",
    "expiresIn": 86400,
    "user": {
      "id": 1,
      "username": "admin",
      "createdAt": "2026-11-12T16:00:00.000Z"
    }
  },
  "message": "Logged in successfully"
}
```

### 1.4 Refresh Token Rotation
- **Method**: `POST`
- **Path**: `/api/v1/auth/refresh`
- **Auth**: None
- **Body**:
```json
{
  "refreshToken": "e5f6g7h8..."
}
```
- **Response**: `200 OK` (Returns rotated `accessToken` and `refreshToken`).

### 1.5 Logout
- **Method**: `POST`
- **Path**: `/api/v1/auth/logout`
- **Auth**: `Bearer <accessToken>`
- **Response**: `200 OK` (Revokes session).

### 1.6 Current Administrator Profile
- **Method**: `GET`
- **Path**: `/api/v1/auth/me`
- **Auth**: `Bearer <accessToken>`
- **Response**: `200 OK`

### 1.7 Change Password
- **Method**: `POST`
- **Path**: `/api/v1/auth/change-password`
- **Auth**: `Bearer <accessToken>`
- **Body**:
```json
{
  "currentPassword": "OldPassword123!",
  "newPassword": "NewStrongPassword456!"
}
```
- **Response**: `200 OK` (Revokes all other active sessions).

---

## 2. WhatsApp Lifecycle (`/api/v1/whatsapp`)

All endpoints require `Authorization: Bearer <accessToken>`.

### 2.1 Get WhatsApp Status
- **Method**: `GET`
- **Path**: `/api/v1/whatsapp/status`
- **Response**:
```json
{
  "success": true,
  "data": {
    "status": "CONNECTED",
    "connected": true,
    "connectedAt": "2026-11-12T16:05:00.000Z",
    "account": {
      "jid": "1234567890:1@s.whatsapp.net",
      "name": "Valtry Assistant",
      "phone": "1234567890"
    },
    "qrAvailable": false,
    "dryRun": false,
    "allowGroups": false
  }
}
```

### 2.2 Connect WhatsApp
- **Method**: `POST`
- **Path**: `/api/v1/whatsapp/connect`
- **Response**: Initiates Baileys socket. Emits `whatsapp.qr` or `whatsapp.connected`.

### 2.3 Disconnect WhatsApp
- **Method**: `POST`
- **Path**: `/api/v1/whatsapp/disconnect`
- **Response**: Closes current socket without invalidating saved session credentials.

### 2.4 Log Out WhatsApp
- **Method**: `POST`
- **Path**: `/api/v1/whatsapp/logout`
- **Response**: Unlinks device and clears authentication credentials folder.

### 2.5 Get Linked Account
- **Method**: `GET`
- **Path**: `/api/v1/whatsapp/account`

### 2.6 Get QR Status
- **Method**: `GET`
- **Path**: `/api/v1/whatsapp/qr-status`
- **Response**: `{ "qr": "2@...", "expiresAt": "2026-11-12T16:06:00.000Z" }` or `null`.

---

## 3. Contact Management (`/api/v1/contacts`)

All endpoints require `Authorization: Bearer <accessToken>`.

### 3.1 List & Search Contacts
- **Method**: `GET`
- **Path**: `/api/v1/contacts?status=PENDING&search=Alice&limit=50&offset=0`
- **Response**:
```json
{
  "success": true,
  "data": {
    "total": 1,
    "limit": 50,
    "offset": 0,
    "items": [
      {
        "id": 1,
        "contactId": "chat_a1b2c3d4...",
        "status": "APPROVED",
        "pushName": "Alice",
        "phoneNumber": "1234567890",
        "firstDetectedAt": "2026-11-12T15:00:00.000Z",
        "lastSeenAt": "2026-11-12T16:00:00.000Z",
        "approvedAt": "2026-11-12T15:05:00.000Z",
        "source": "auto"
      }
    ]
  }
}
```

### 3.2 List Pending Contacts
- **Method**: `GET`
- **Path**: `/api/v1/contacts/pending`

### 3.3 Contact Statistics
- **Method**: `GET`
- **Path**: `/api/v1/contacts/statistics`
- **Response**: `{ "total": 10, "approved": 7, "pending": 2, "rejected": 1, "revoked": 0 }`

### 3.4 Get Contact by ID
- **Method**: `GET`
- **Path**: `/api/v1/contacts/:contactId`

### 3.5 Approve Contact
- **Method**: `POST`
- **Path**: `/api/v1/contacts/:contactId/approve`
- **Response**: Immediate authorization. Next message reaches Groq AI.

### 3.6 Reject Contact
- **Method**: `POST`
- **Path**: `/api/v1/contacts/:contactId/reject`

### 3.7 Revoke Contact
- **Method**: `POST`
- **Path**: `/api/v1/contacts/:contactId/revoke`

### 3.8 Manually Add Contact
- **Method**: `POST`
- **Path**: `/api/v1/contacts/manual-add`
- **Body**: `{ "identifier": "+1234567890", "pushName": "Bob" }`

### 3.9 Delete Contact
- **Method**: `DELETE`
- **Path**: `/api/v1/contacts/:contactId`
- **Note**: Removes contact record, but conversation history is preserved.

---

## 4. Runtime Configuration (`/api/v1/config`)

All endpoints require `Authorization: Bearer <accessToken>`.

### 4.1 Get Full Configuration
- **Method**: `GET`
- **Path**: `/api/v1/config`

### 4.2 Update Configuration
- **Method**: `PUT`
- **Path**: `/api/v1/config`
- **Body**: Partial updates for categories: `{ "ai": { ... }, "whatsapp": { ... } }`

### 4.3 Category-Specific Endpoints
- `GET /api/v1/config/ai` / `PUT /api/v1/config/ai`
- `GET /api/v1/config/whatsapp` / `PUT /api/v1/config/whatsapp`
- `GET /api/v1/config/response` / `PUT /api/v1/config/response`

### 4.4 Reset Configuration
- **Method**: `POST`
- **Path**: `/api/v1/config/reset`
- **Body**: `{ "category": "ai" }` (or empty to reset all categories)

---

## 5. AI & Models (`/api/v1/ai`)

All endpoints require `Authorization: Bearer <accessToken>`.

### 5.1 Provider Credentials
- `GET /api/v1/ai/provider` (Returns masked status `{ configured: true, masked: true }`)
- `PUT /api/v1/ai/provider` (Sets API key and base URL; stored encrypted at rest)
- `POST /api/v1/ai/provider/test` (Pings Groq API to verify credentials)

### 5.2 Model Management
- `GET /api/v1/ai/models` (Catalog of supported models and active selections)
- `GET /api/v1/ai/models/status` (Active routing chains and health)
- `GET /api/v1/ai/models/health` (Quota, cooldowns, and failure history)
- `PUT /api/v1/ai/models` (Select primary model, fallback models, vision model)
- `POST /api/v1/ai/models/test` (Runs test completion on specified model)

---

## 6. Conversations & Memory (`/api/v1/conversations`, `/api/v1/memory`)

All endpoints require `Authorization: Bearer <accessToken>`.

### 6.1 List Conversations
- **Method**: `GET`
- **Path**: `/api/v1/conversations?limit=50&offset=0&search=`

### 6.2 Conversation Details & Messages
- `GET /api/v1/conversations/:conversationId`
- `GET /api/v1/conversations/:conversationId/messages` (Returns decrypted message history)
- `POST /api/v1/conversations/:conversationId/reset` (Clears conversation memory)
- `DELETE /api/v1/conversations/:conversationId` (Deletes conversation)

### 6.3 Memory Statistics
- **Method**: `GET`
- **Path**: `/api/v1/memory/statistics`

---

## 7. Dashboard & System (`/api/v1/dashboard`, `/api/v1/system`)

### 7.1 Dashboard
- `GET /api/v1/dashboard/summary` (Consolidated overview for Flutter home screen)
- `GET /api/v1/dashboard/activity` (Audit log entries and security events)
- `GET /api/v1/dashboard/usage` (Message and AI request metrics)

### 7.2 System
- `GET /api/v1/system/status` (Public lightweight health check)
- `GET /api/v1/system/health` (Protected deep health status)
- `GET /api/v1/system/info` (Protected system hardware/memory info)
