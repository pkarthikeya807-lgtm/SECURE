# Deployment Guide — Our Private Space

This guide deploys the complete production stack on a Linux VPS (Ubuntu 22.04/24.04 or Debian 12 recommended, minimum **2 vCPU / 4 GB RAM / 20 GB SSD**).

---

## 1. Prerequisites

1. A domain name you control (e.g. `example.com`).
2. A Linux VPS with a static public IPv4 address.
3. Docker Engine + Docker Compose plugin installed.
4. Node.js 20+ installed (for building the frontend and running setup scripts).

### DNS Records

Create `A` records pointing to your VPS public IPv4:

| Record | Example | Purpose |
| --- | --- | --- |
| `space.example.com` | `203.0.113.10` | Main React PWA web app |
| `matrix.example.com` | `203.0.113.10` | Matrix Synapse homeserver |
| `rtc.example.com` | `203.0.113.10` | LiveKit SFU & JWT auth service |
| `call.example.com` | `203.0.113.10` | Self-hosted Element Call widget |
| `turn.example.com` | `203.0.113.10` | Coturn TURN relay server |

### Firewall Rules (`ufw`)

```bash
sudo ufw default deny incoming
sudo ufw default allow outgoing
sudo ufw allow 22/tcp                 # SSH (key-based auth recommended!)
sudo ufw allow 80/tcp                 # HTTP (Caddy ACME + HTTPS redirect)
sudo ufw allow 443/tcp                # HTTPS
sudo ufw allow 443/udp                # HTTP/3 (QUIC)
sudo ufw allow 3478/tcp               # TURN
sudo ufw allow 3478/udp               # TURN
sudo ufw allow 5349/tcp               # TURNS (TLS)
sudo ufw allow 49152:65535/udp        # Coturn relay media range
sudo ufw allow 7881/tcp               # LiveKit WebRTC TCP fallback
sudo ufw allow 50000:50100/udp        # LiveKit WebRTC UDP media
sudo ufw enable
```

> **Note:** PostgreSQL (`5432`) and Synapse (`8008`) are **NOT** exposed publicly — only inside Docker's internal network.

---

## 2. Generate Secrets & Render Configs

Clone the repository onto your server and run the CSPRNG setup script:

```bash
git clone <your-private-repo-url> our-private-space
cd our-private-space
node scripts/generate-secrets.mjs
```

This creates (all `.gitignore`'d, mode `0600`):
- `.env`
- `backend/synapse/homeserver.yaml`
- `backend/coturn/turnserver.conf`
- `backend/livekit/livekit.yaml`
- `backend/caddy/Caddyfile`
- `backend/element-call/config.json`
- `frontend/.env.production` (public values ONLY — zero secrets)

Validate security invariants before launching:

```bash
python3 scripts/validate-configs.py
```

---

## 3. Build the Frontend PWA

```bash
cd frontend
npm ci
npm run build
cd ..
```

Verify `frontend/dist/` contains `index.html`, `manifest.webmanifest`, `sw.js`, and the generated assets.

---

## 4. Provision TLS Cert for Coturn (TURNS)

Caddy automatically obtains Let's Encrypt certificates for all web domains. After starting Caddy once (`docker compose up -d caddy`), copy the `turn.example.com` certificate into the `coturn_certs` volume (or mount your certbot/acme.sh certs) so `turns:turn.example.com:5349` works cleanly:

```bash
# Example using certbot standalone or DNS-01 specifically for turn.example.com:
sudo certbot certonly --standalone -d turn.example.com --agree-tos -m admin@example.com
docker volume create our-private-space_coturn_certs
sudo cp /etc/letsencrypt/live/turn.example.com/fullchain.pem /var/lib/docker/volumes/our-private-space_coturn_certs/_data/
sudo cp /etc/letsencrypt/live/turn.example.com/privkey.pem /var/lib/docker/volumes/our-private-space_coturn_certs/_data/
```

Add a renewal deploy hook to copy renewed certs and restart `ops-coturn`.

---

## 5. Start the Production Stack

```bash
docker compose up -d
docker compose ps
docker compose logs -f synapse caddy
```

Wait until `ops-synapse` reports `healthy`.

---

## 6. Create the Exact Two Authorised Accounts

Run the provisioning script (enforces 14+ character complexity and refuses shared passwords):

```bash
node scripts/provision-users.mjs
```

Store each user's password separately in a password manager.

---

## 7. First Login & Verification Checklist

1. Open `https://space.example.com` on both devices.
2. **Android PWA install:** In Chrome, tap the menu (**⋮**) → **Install app** / **Add to Home screen**.
3. Sign in with Account 1 on device 1 and Account 2 on device 2.
4. Open **Privacy & Security**:
   - Confirm **Rust Crypto E2EE** is green.
   - Click **Enable Secure Key Backup** and save both users' Recovery Keys offline.
   - Click **Verify** next to your partner and compare the 7 SAS emojis in person.
5. Verify security controls externally:
   - `curl -i https://matrix.example.com/_matrix/client/v3/register` → must return **403**.
   - `curl -i https://matrix.example.com/_synapse/admin/v1/server_version` → must return **403**.
   - `curl -i https://matrix.example.com/_matrix/federation/v1/version` → must return **403**.
   - `curl -sI https://space.example.com | grep -i strict-transport` → must include `max-age=63072000`.
   - Test attempting to log in with a non-allowlisted username → must be rejected.
6. Test sending text, replies, reactions, encrypted photo, encrypted video, voice call, and video call across **Wi-Fi ↔ mobile data** to verify TURN/LiveKit traversal.

---

## 8. Local Development Mode (No Public Domain)

For local testing only (never expose to the internet):

1. Set localhost values in `.env` and render configs with `node scripts/generate-secrets.mjs` (set `http://localhost:8008` in `frontend/.env.local`).
2. Start PostgreSQL + Synapse:
   ```bash
   docker compose -f docker-compose.dev.yml up -d
   ```
3. Run the Vite dev server:
   ```bash
   cd frontend && npm run dev
   ```

---

## 9. Backups & Updates

### Encrypted Backup
```bash
chmod +x scripts/backup.sh scripts/restore.sh
./scripts/backup.sh ./backups
```

Automate daily backups via cron or systemd timer and copy `.tar.gpg` files off-site. Store the GPG passphrase separately from the backups.

### Restore
```bash
./scripts/restore.sh ./backups/our_private_space_YYYYMMDDTHHMMSSZ.tar.gpg
```

### Safe Upgrades
```bash
# 1. Back up first!
./scripts/backup.sh ./backups

# 2. Pull updated images & restart
docker compose pull
docker compose up -d

# 3. Rebuild frontend if updated
cd frontend && npm ci && npm run build && cd ..
```

---

## 10. Troubleshooting

- **Media fails to load:** Confirm `enable_authenticated_media: true` in Synapse matches `useAuthorizationHeader: true` in the frontend and Caddy allows `Origin: https://space.example.com`.
- **Calls don't connect on mobile data:** Confirm UDP `49152-65535` (coturn) and `50000-50100` (LiveKit) are open in both `ufw` AND your cloud provider's security group/firewall.
- **Element Call iframe blocked:** Confirm `CALL_HOSTNAME` CSP `frame-ancestors` matches `https://${SPACE_DOMAIN}` and both domains use HTTPS.
- **WASM crypto fails to load:** Confirm Caddy serves `.wasm` with MIME type `application/wasm` and CSP includes `'wasm-unsafe-eval'`.
