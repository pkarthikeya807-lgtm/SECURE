# Security Policy & Architecture

**Our Private Space** is engineered with defense-in-depth for two authorised users, using **audited, standard Matrix protocols** — never custom cryptography.

---

## 1. Encryption & Cryptography

- **Messages:** Encrypted on the sender's device before transmission using `@matrix-org/matrix-sdk-crypto-wasm` (Matrix Rust Crypto: **Olm** for 1:1 device channels, **Megolm** `m.megolm.v1.aes-sha2` for room messages, **cross-signing** for identity trust).
- **Media Attachments:** Encrypted locally via Matrix.org's `matrix-encrypt-attachment` (Web Crypto API **AES-256-CTR** + **SHA-256** ciphertext integrity verification).
  - Plaintext bytes and original filenames are never uploaded to Synapse.
  - Uploads use `application/octet-stream` and `includeFilename: false`.
  - Downloads use Matrix v1.11+ **authenticated media endpoints** (`/_matrix/client/v1/media/download/...`) with Bearer authorization and verify SHA-256 integrity before rendering.
  - Static images (JPEG, PNG, WebP) are re-encoded via canvas prior to encryption to strip EXIF GPS location, camera model, and timestamps.
- **Voice & Video Calls (Honest Distinction):**
  - **Self-hosted Element Call / MatrixRTC mode** (when `VITE_ELEMENT_CALL_URL` and LiveKit + `lk-jwt-service` are deployed): performs end-to-end encrypted media via MatrixRTC/LiveKit E2EE key distribution.
  - **Direct 1:1 WebRTC fallback mode** (`m.call.*`): uses **DTLS-SRTP** transport encryption between peers (or via your coturn TURN relay). **It is NOT verified Matrix device-key frame E2EE.** The UI explicitly displays this distinction during calls.
- **Transport Security:** HTTPS/TLS everywhere via Caddy (HSTS preload, HTTP → HTTPS redirect, `upgrade-insecure-requests`).

---

## 2. Two-User Access Control (Three Layers)

1. **Synapse Homeserver (`backend/synapse/two_user_guard.py` + `homeserver.yaml`):**
   - `enable_registration: false`, `allow_guest_access: false`, `send_federation: false`, `federation_domain_whitelist: []`.
   - `two_user_guard.py` rejects any non-allowlisted user from creating rooms, inviting, joining, posting events, or authenticating (`is_user_expired` returns `True`).
   - Blocks publishing rooms, public aliases, `public` join rules, and 3PID (email/phone) invites.
   - Strong password policy enforced (`minimum_length: 14`, upper, lower, digit, symbol).
   - Rate limiting enabled on login, registration, messages, media uploads, and joins.
2. **Caddy Reverse Proxy (`backend/caddy/Caddyfile.template`):**
   - Returns `403 Forbidden` for `/_matrix/client/*/register*`, `/_synapse/admin*`, `/_matrix/federation*`, and `/_matrix/key*`.
   - Restricts CORS to your app domain and self-hosted Element Call domain only.
3. **Frontend Client Guard (`frontend/src/lib/accessControl.ts`):**
   - Rejects login if the authenticated user ID is not in `VITE_ALLOWED_USER_IDS`.
   - Locks messaging and media uploads immediately if any unexpected member appears in the room.
   - *Note:* Client-side checks are UX guardrails only; the authoritative enforcement boundary is Synapse + Caddy.

---

## 3. Web & Application Hardening

- **XSS Prevention:** React escapes all rendered text by default; no `dangerouslySetInnerHTML`; strict `Content-Security-Policy` (`object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `script-src 'self' 'wasm-unsafe-eval'`).
- **CSRF Protection:** Authentication uses `Authorization: Bearer` headers (not cookies), with `credentials: 'omit'` on media fetches.
- **SQL Injection Prevention:** All database access goes through Synapse's parameterized SQL layer (`psycopg2`), and PostgreSQL is isolated inside the internal Docker network with revoked `PUBLIC` privileges.
- **File Upload Protection:** Strict MIME allowlist (JPEG, PNG, WebP, GIF, MP4, WebM, MOV — SVG/HTML/JS/executables blocked), leading magic-byte signature verification, per-type size limits, and filename sanitization.
- **SSRF Protection:** Synapse `url_preview_enabled: false`; coturn blocks relaying to RFC1918, loopback, link-local, and multicast IP ranges via `denied-peer-ip`.
- **Service Worker Safety:** `vite-plugin-pwa` caches only static app shell assets (`runtimeCaching: []` and `navigateFallbackDenylist` for `/_matrix`, `/_synapse`, `/livekit`), so encrypted API payloads and media are never saved to Service Worker Cache Storage.
- **No Secrets in Frontend:** Only `VITE_*` public configuration values exist in the browser build. Database passwords, Synapse keys, TURN secrets, and LiveKit secrets live solely in server-side `.env` and rendered configs (all `.gitignore`'d).
- **Logging Hygiene:** `log.config` suppresses HTTP access/SQL debug logs; `secureLogger.ts` redacts passwords, tokens, keys, auth headers, and message bodies. No third-party analytics, ads, or trackers exist.

---

## 4. Account & Encryption-Key Recovery

### Lost or Stolen Device
1. Sign in from your other trusted device (or ask your partner to confirm identity).
2. Open **Privacy & Security → Your Devices & Sessions**.
3. Click the trash icon next to the lost device and enter your account password to revoke it immediately.
4. Change your account password if you suspect the device was unlocked or compromised.

### Forgotten Recovery Passphrase / Key Backup
- **If you saved your Recovery Key** (recommended in a password manager like Bitwarden / 1Password): enter it in **Privacy & Security → Restore** on a new device to decrypt past messages.
- **If you lost ALL devices AND your Recovery Key:** past Megolm messages are mathematically unrecoverable — this is a core property of true E2EE. You can still sign in, start fresh cross-signing/key backup, and verify devices with your partner.

### Password Reset (Admin)
If one user forgets their login password, reset it via Synapse CLI on the server (never reuse passwords between the two accounts):

```bash
docker compose exec -T synapse python -m synapse._scripts.hash_password -p 'NEW_STRONG_UNIQUE_PASSWORD'
```

Update the user's password hash in PostgreSQL (or use Synapse Admin API locally inside the container via `127.0.0.1:8008`).

---

## 5. Honest Security Limitations

No application is "100% secure" or completely anonymous. Be aware of:

- **Screenshots & physical cameras:** Any recipient or bystander can screenshot, screen-record, or photograph the screen.
- **Compromised endpoints:** Malware, spyware, malicious browser extensions, or an unlocked phone can read messages after decryption and capture mic/camera input.
- **Server metadata:** Even though message contents and attachments are encrypted, the Synapse server administrator (and VPS provider) can observe account existence, IP addresses, timestamps, message counts, encrypted blob sizes, and room membership.
- **Unencrypted local key exports:** The optional raw room-key JSON export is NOT passphrase-encrypted by itself. Only save it inside an encrypted vault (KeePassXC, Bitwarden, VeraCrypt, etc.) and delete the plaintext download immediately.
- **Insecure backups:** If your offline backup passphrase is weak, encrypted server backups can be cracked offline.
- **Hosting trust:** You trust the VPS provider not to modify the served frontend JavaScript (`index.html`/bundles) on disk or in memory. Keep SSH locked to keys only, enable automatic security updates, and monitor disk integrity.
- **Session persistence:** Browser-stored access tokens (`localStorage`) remain accessible to JavaScript running on the same origin; therefore, strict CSP and keeping dependencies updated are essential.

---

## 6. Dependency & Vulnerability Maintenance

Periodically run:

```bash
cd frontend && npm audit
docker compose pull && docker compose up -d
```

Review release notes for `matrix-js-sdk`, `@matrix-org/matrix-sdk-crypto-wasm`, `matrixdotorg/synapse`, `caddy`, `coturn`, and `livekit/livekit-server` before upgrading.
