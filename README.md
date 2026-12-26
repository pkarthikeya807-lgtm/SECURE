# Our Private Space

A self-hostable, mobile-first, installable **Progressive Web App (PWA)** for end-to-end encrypted messaging, encrypted photo/video sharing, and private voice/video calls — built **exclusively for two authorised users**.

---

## Architecture Overview

| Layer | Technology | Purpose |
| --- | --- | --- |
| **Frontend (PWA)** | React 19, TypeScript, Vite, Tailwind CSS v4, `vite-plugin-pwa` | Mobile-first dark/light UI, installable on Android |
| **Messaging & E2EE** | `matrix-js-sdk` + `@matrix-org/matrix-sdk-crypto-wasm` | Audited Matrix Rust Crypto (Megolm / Olm / cross-signing / SSSS) |
| **Media Encryption** | `matrix-encrypt-attachment` (Web Crypto API) | Client-side AES-256-CTR + SHA-256 integrity-verified media attachments |
| **Homeserver** | Matrix Synapse (federation disabled) + `two_user_guard.py` | Private server enforcing an exact two-user allowlist |
| **Database** | PostgreSQL 16 (UTF-8, `C` collation) | Persistent encrypted event & metadata storage |
| **Voice / Video Calls** | Self-hosted Element Call / MatrixRTC (LiveKit + `lk-jwt-service`) + direct 1:1 WebRTC fallback with coturn TURN | Audio & video calling with explicit, honest encryption labelling |
| **TLS & Reverse Proxy** | Caddy 2.9 | Automatic HTTPS, HSTS, strict CSP, blocks admin/register/federation endpoints |

---

## Key Features

- **Strict two-user access control** enforced at three layers: Synapse `two_user_guard.py`, Caddy route blocking, and frontend client guardrails.
- **Public registration, guest access, federation, user directory, and telemetry disabled.**
- **Real-time E2EE messaging:** text, emojis, message reactions, replies with jump-to-message, delivery/read indicators, timestamps, message deletion (redaction), typing indicators, and online/offline presence.
- **Encrypted media sharing:** photo and video upload/download with MIME + magic-byte validation, file-size limits, automatic EXIF metadata stripping for static images (JPEG/PNG/WebP), upload progress bars, inline previews, fullscreen lightbox, and video playback. Ciphertext is uploaded with generic `application/octet-stream` and no original filename.
- **Voice & video calling:**
  - **Primary (E2EE):** self-hosted **Element Call (MatrixRTC + LiveKit)** embedded securely in the app.
  - **Direct 1:1 WebRTC fallback:** native incoming/active call UI with Accept/Reject/Hang-up, mic mute, camera toggle, connection status, and ephemeral TURN credentials. Clearly labelled as **DTLS-SRTP transport encryption** (not verified Matrix E2EE frame keys).
- **Privacy & Security Dashboard:** view authorised accounts and active devices, revoke lost devices with password confirmation, verify encryption identities via SAS emoji comparison, configure key backup & recovery keys, export room keys, customize display name & avatar, switch dark/light theme, and securely sign out (revokes server token + wipes IndexedDB crypto stores).

---

## Project Structure

```text
.
├── .env.example                          # Placeholder backend secrets template
├── docker-compose.yml                    # Production stack (HTTPS + LiveKit + coturn)
├── docker-compose.dev.yml                # Local development stack (localhost only)
├── README.md
├── SECURITY.md                           # Threat model, controls & honest limitations
├── DEPLOYMENT.md                         # Step-by-step VPS deployment, backup & updates
├── backend/
│   ├── caddy/Caddyfile.template          # HTTPS proxy, CSP, endpoint blocks
│   ├── coturn/turnserver.conf.template   # TURN server with ephemeral HMAC auth + SSRF guard
│   ├── element-call/config.json.template # Self-hosted Element Call config
│   ├── livekit/livekit.yaml.template     # LiveKit SFU config for MatrixRTC
│   ├── postgres/init/01-init.sql         # Hardened DB privileges
│   └── synapse/
│       ├── homeserver.yaml.template      # Private non-federated Synapse config
│       ├── log.config                    # Privacy-safe logging config
│       ├── two_user_guard.py             # Server-side 2-user allowlist module
│       └── test_two_user_guard.py        # Unit tests for two_user_guard.py
├── frontend/
│   ├── .env.example                      # Public build variables (NO secrets)
│   ├── index.html
│   ├── vite.config.ts                    # Vite + Tailwind v4 + PWA (no API caching)
│   ├── public/icons/                     # SVG & PNG PWA app icons
│   └── src/
│       ├── App.tsx
│       ├── context/MatrixContext.tsx     # Real Matrix SDK, E2EE, media & call state
│       ├── lib/                          # Access control, validation, crypto media, logger
│       ├── components/                   # Login, Chat, Bubble, Media, Call, Verification, Privacy
│       └── test/                         # Vitest automated test suite
└── scripts/
    ├── generate-secrets.mjs              # Cross-platform CSPRNG secret & config generator
    ├── provision-users.mjs               # Creates the exact 2 unique-password accounts
    ├── validate-configs.py               # Automated security invariant checker
    ├── backup.sh                         # GPG AES-256 encrypted backup script
    └── restore.sh                        # Backup restoration script
```

---

## Quick Start (Frontend Development & Tests)

```bash
cd frontend
npm ci
npm run typecheck
npm test
npm run build
```

Run backend guard tests and config security validator from the repository root:

```bash
python backend/synapse/test_two_user_guard.py
python scripts/validate-configs.py
```

For full production deployment (Synapse, PostgreSQL, Caddy HTTPS, coturn TURN, LiveKit, Element Call, and Android PWA installation), follow [DEPLOYMENT.md](./DEPLOYMENT.md).

---

## Important Security Notice

No software can guarantee 100% security or anonymity. Read [SECURITY.md](./SECURITY.md) before hosting or storing sensitive conversations.
