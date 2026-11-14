# Valtry WhatsApp AI — Storage Security

## Conversation storage
- Conversation records are stored in data/conversations.enc using authenticated AES-256-GCM.
- Every snapshot receives a fresh 96-bit nonce. The authentication tag detects tampering.
- Conversation IDs are transformed with keyed HMAC-SHA-256 before entering the encrypted store.
- The previous data/conversations.json was migrated on startup. The encrypted copy was written before the plaintext file was deleted.
- Image Base64 data is not retained in conversation history.

## WhatsApp identifier privacy
- ALLOWED_CHAT_IDS is stored as keyed HMAC identifiers (chat_<64 hex characters>), not raw WhatsApp JIDs.
- Existing raw allowlist entries were converted with node scripts/hash-allowed-chat-ids.js.
- Discovery mode prints pseudonymous allowlist entries. Copy those entries into ALLOWED_CHAT_IDS and keep ALLOWED_CHAT_IDS_HASHED=true.
- Production WhatsApp startup refuses a non-discovery allowlist containing raw or malformed identifiers.

## Keys
- MEMORY_ENCRYPTION_KEY: independent 32-byte Base64 AES key.
- MEMORY_ID_HMAC_KEY: independent 32-byte Base64 HMAC key.
- Generate missing keys with node scripts/init-security-keys.js.
- Keep .env out of Git and back up keys separately from encrypted data. Losing a key makes records unrecoverable.
- Do not replace keys casually. Rotation requires a planned decrypt/re-encrypt migration.

## WhatsApp authentication files
Baileys authentication state remains usable JSON files inside data/whatsapp-auth. It cannot simply be hashed or encrypted without replacing Baileys' file-based auth-state adapter. Its NTFS permissions have been restricted to the current Windows account, Administrators and SYSTEM. The old auth backup is protected the same way. The older .wwebjs_auth folder is also sensitive and must remain excluded from source control.

Enable BitLocker/device encryption on the host volume. Do not copy auth state, .env, or encryption keys into unprotected backups.

## Logs
Existing app.log and app-error.log were removed because historical logs may contain identifiers. Updated WhatsApp logs use HMAC pseudonymous references and do not log message text or AI replies.

## Data sent to AI provider
Decryption occurs in Node.js memory so context can be used. Groq receives the context sent for inference over HTTPS. Local at-rest encryption does not prevent the provider from processing that plaintext. Review provider retention and data-control settings before production.

## Production checklist
- Run as a dedicated least-privilege service account.
- Protect backups and verify restores with the correct keys.
- Define retention/deletion periods including backups.
- Keep logs free of conversation text, raw WhatsApp JIDs, message IDs, images, credentials and API keys.
- Perform a separate security review of the WhatsApp integration and provider data-processing setup.
