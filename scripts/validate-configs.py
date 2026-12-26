#!/usr/bin/env python3
"""
OUR PRIVATE SPACE — Automated Configuration & Security Invariant Validator.

Checks:
  - Public registration & federation are disabled in Synapse template.
  - Authenticated media & default encryption are enabled in Synapse template.
  - Two-user guard module is registered.
  - Caddy enforces HSTS, CSP, nosniff, and blocks /register, /admin, /federation.
  - Coturn uses ephemeral HMAC auth (use-auth-secret) and blocks RFC1918 SSRF.
  - Frontend code & .env.example contain NO secrets, private keys, or tracking.
  - Docker Compose templates exist and do not embed hardcoded passwords.
"""

from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ERRORS: list[str] = []


def require(condition: bool, message: str) -> None:
    if not condition:
        ERRORS.append(message)


def read_text(rel: str) -> str:
    p = ROOT / rel
    require(p.exists(), f"Missing required file: {rel}")
    return p.read_text(encoding="utf-8") if p.exists() else ""


def main() -> int:
    synapse = read_text("backend/synapse/homeserver.yaml.template")
    require("enable_registration: false" in synapse, "Synapse must disable public registration.")
    require("allow_guest_access: false" in synapse, "Synapse must disable guest access.")
    require("send_federation: false" in synapse, "Synapse must disable outbound federation.")
    require("federation_domain_whitelist: []" in synapse, "Synapse federation whitelist must be empty.")
    require("enable_authenticated_media: true" in synapse, "Synapse must enforce authenticated media.")
    require("two_user_guard.TwoUserGuardModule" in synapse, "Synapse must enable TwoUserGuardModule.")
    require("report_stats: false" in synapse, "Synapse telemetry must be disabled.")
    require("url_preview_enabled: false" in synapse, "Synapse URL preview proxy must be disabled.")
    require("encryption_enabled_by_default_for_room_type: all" in synapse, "E2EE must be default for rooms.")
    require("turn_shared_secret:" in synapse, "Synapse must configure TURN ephemeral secret.")
    require("msc4143_enabled: true" in synapse, "Synapse must enable MSC4143 for MatrixRTC.")

    caddy = read_text("backend/caddy/Caddyfile.template")
    require("Strict-Transport-Security" in caddy, "Caddy must set HSTS.")
    require("Content-Security-Policy" in caddy, "Caddy must set CSP.")
    require("X-Content-Type-Options" in caddy, "Caddy must set X-Content-Type-Options.")
    require("Referrer-Policy" in caddy, "Caddy must set Referrer-Policy.")
    require("/_matrix/client/*/register*" in caddy, "Caddy must block registration endpoint.")
    require("/_synapse/admin*" in caddy, "Caddy must block admin endpoint.")
    require("/_matrix/federation*" in caddy, "Caddy must block federation endpoint.")

    coturn = read_text("backend/coturn/turnserver.conf.template")
    require("use-auth-secret" in coturn, "Coturn must use ephemeral HMAC auth secret.")
    require("denied-peer-ip=10.0.0.0-10.255.255.255" in coturn, "Coturn must block private IP relay.")
    require("denied-peer-ip=127.0.0.0-127.255.255.255" in coturn, "Coturn must block loopback relay.")
    require("no-multicast-peers" in coturn, "Coturn must disable multicast peers.")

    ec_raw = read_text("backend/element-call/config.json.template")
    try:
        ec = json.loads(ec_raw)
        require("livekit" in ec, "Element Call config must configure livekit service.")
    except json.JSONDecodeError as exc:
        ERRORS.append(f"Element Call config template is invalid JSON: {exc}")

    compose = read_text("docker-compose.yml")
    require("no-new-privileges:true" in compose, "Compose services must set no-new-privileges.")
    require("--lc-collate=C" in compose, "PostgreSQL must initialize with C collation for Synapse.")
    require("CHANGE_ME" not in compose, "docker-compose.yml must not contain placeholder passwords.")

    env_example = read_text(".env.example")
    require("CHANGE_ME" in env_example, ".env.example should contain placeholder values only.")

    fe_env_example = read_text("frontend/.env.example")
    fe_env_active = "\n".join(
        line for line in fe_env_example.splitlines() if line.strip() and not line.strip().startswith("#")
    )
    for forbidden in ("PASSWORD", "SECRET", "PRIVATE_KEY", "LIVEKIT_API_SECRET", "TURN_SHARED"):
        require(forbidden not in fe_env_active, f"Frontend env example must not define {forbidden}!")

    # Scan frontend src for accidental secrets, analytics, or custom crypto
    secret_patterns = [
        r"syt_[A-Za-z0-9_.\-]{16,}",
        r"BEGIN [A-Z ]*PRIVATE KEY",
        r"google-analytics\.com|googletagmanager|hotjar|mixpanel|segment\.io",
    ]
    for path in (ROOT / "frontend" / "src").rglob("*"):
        if not path.is_file() or "test" in path.parts:
            continue
        text = path.read_text(encoding="utf-8", errors="ignore")
        for pat in secret_patterns:
            require(re.search(pat, text) is None, f"Forbidden pattern '{pat}' found in {path}")

    # Check PWA manifest disables Matrix API runtime caching
    vite_cfg = read_text("frontend/vite.config.ts")
    require("navigateFallbackDenylist" in vite_cfg, "Vite PWA must exclude Matrix API from SW fallback.")
    require("runtimeCaching: []" in vite_cfg, "Vite PWA must not runtime-cache encrypted API/media.")

    if ERRORS:
        print("VALIDATION FAILED:")
        for e in ERRORS:
            print(f"  - {e}")
        return 1

    print("All configuration & security invariant checks passed!")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
