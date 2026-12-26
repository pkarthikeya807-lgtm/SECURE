#!/usr/bin/env node
/**
 * OUR PRIVATE SPACE — Secret Generator & Config Renderer
 *
 * Cross-platform (Node.js crypto CSPRNG) script that:
 *   1. Prompts/reads domain & the EXACT two Matrix user IDs (or uses existing .env).
 *   2. Generates cryptographically strong random secrets for PostgreSQL, Synapse,
 *      coturn (TURN), and LiveKit (MatrixRTC).
 *   3. Renders template files into real config files (which are .gitignore'd).
 *
 * NEVER commits or prints generated secrets to stdout!
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');

const TEMPLATES = [
  ['backend/synapse/homeserver.yaml.template', 'backend/synapse/homeserver.yaml'],
  ['backend/coturn/turnserver.conf.template', 'backend/coturn/turnserver.conf'],
  ['backend/livekit/livekit.yaml.template', 'backend/livekit/livekit.yaml'],
  ['backend/caddy/Caddyfile.template', 'backend/caddy/Caddyfile'],
  ['backend/element-call/config.json.template', 'backend/element-call/config.json'],
];

function parseEnv(content) {
  const vars = {};
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    const key = line.slice(0, eq).trim();
    let val = line.slice(eq + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
      val = val.slice(1, -1);
    }
    vars[key] = val;
  }
  return vars;
}

function isPlaceholder(value) {
  return !value || value.includes('CHANGE_ME');
}

function validateMatrixId(id) {
  return /^@[a-z0-9._=\-/+]+:[a-z0-9.\-:]+$/i.test(id);
}

function renderTemplate(template, vars) {
  return template.replace(/\$\{([A-Z0-9_]+)\}/g, (_, name) => {
    if (!(name in vars)) {
      throw new Error(`Missing required environment variable: ${name}`);
    }
    return vars[name];
  });
}

function genHex(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

function genPassword(bytes = 24) {
  return crypto.randomBytes(bytes).toString('base64url');
}

async function main() {
  const envPath = path.join(ROOT, '.env');
  let vars = {};

  if (fs.existsSync(envPath)) {
    vars = parseEnv(fs.readFileSync(envPath, 'utf8'));
    console.log('Loaded existing .env file.');
  } else {
    const example = fs.readFileSync(path.join(ROOT, '.env.example'), 'utf8');
    vars = parseEnv(example);

    const rl = readline.createInterface({ input, output });
    try {
      console.log('\n=== Our Private Space — First-Time Secret & Config Setup ===\n');
      const spaceDomain = (await rl.question('Web app domain (e.g. space.yourdomain.com): ')).trim();
      const serverName = (await rl.question(`Matrix server_name [${spaceDomain}]: `)).trim() || spaceDomain;
      const matrixHost = (await rl.question(`Synapse hostname [matrix.${spaceDomain}]: `)).trim() || `matrix.${spaceDomain}`;
      const rtcHost = (await rl.question(`MatrixRTC/LiveKit hostname [rtc.${spaceDomain}]: `)).trim() || `rtc.${spaceDomain}`;
      const callHost = (await rl.question(`Element Call hostname [call.${spaceDomain}]: `)).trim() || `call.${spaceDomain}`;
      const turnHost = (await rl.question(`TURN hostname [turn.${spaceDomain}]: `)).trim() || `turn.${spaceDomain}`;
      const acmeEmail = (await rl.question('TLS ACME email (for Let\'s Encrypt): ')).trim();
      const publicIp = (await rl.question('Server public IPv4 address: ')).trim();
      const user1 = (await rl.question(`Your Matrix ID (e.g. @you:${serverName}): `)).trim().toLowerCase();
      const user2 = (await rl.question(`Partner Matrix ID (e.g. @partner:${serverName}): `)).trim().toLowerCase();

      if (!validateMatrixId(user1) || !validateMatrixId(user2) || user1 === user2) {
        throw new Error('Must provide two valid, distinct Matrix user IDs (@localpart:server_name).');
      }

      vars.SPACE_DOMAIN = spaceDomain;
      vars.MATRIX_SERVER_NAME = serverName;
      vars.MATRIX_HOSTNAME = matrixHost;
      vars.RTC_HOSTNAME = rtcHost;
      vars.CALL_HOSTNAME = callHost;
      vars.TURN_HOSTNAME = turnHost;
      vars.TLS_ACME_EMAIL = acmeEmail;
      vars.SERVER_PUBLIC_IP = publicIp;
      vars.ALLOWED_USER_1 = user1;
      vars.ALLOWED_USER_2 = user2;
    } finally {
      rl.close();
    }
  }

  // Generate CSPRNG secrets for any missing/placeholder fields
  if (isPlaceholder(vars.POSTGRES_PASSWORD)) vars.POSTGRES_PASSWORD = genPassword(24);
  if (isPlaceholder(vars.SYNAPSE_REGISTRATION_SHARED_SECRET)) vars.SYNAPSE_REGISTRATION_SHARED_SECRET = genHex(32);
  if (isPlaceholder(vars.SYNAPSE_MACAROON_SECRET_KEY)) vars.SYNAPSE_MACAROON_SECRET_KEY = genHex(32);
  if (isPlaceholder(vars.SYNAPSE_FORM_SECRET)) vars.SYNAPSE_FORM_SECRET = genHex(32);
  if (isPlaceholder(vars.TURN_SHARED_SECRET)) vars.TURN_SHARED_SECRET = genHex(32);
  if (isPlaceholder(vars.LIVEKIT_API_KEY)) vars.LIVEKIT_API_KEY = `API${genHex(8)}`;
  if (isPlaceholder(vars.LIVEKIT_API_SECRET)) vars.LIVEKIT_API_SECRET = genHex(32);

  // Sanity-check the two-user allowlist
  if (!validateMatrixId(vars.ALLOWED_USER_1) || !validateMatrixId(vars.ALLOWED_USER_2)) {
    throw new Error('ALLOWED_USER_1 and ALLOWED_USER_2 must be valid Matrix user IDs.');
  }
  if (vars.ALLOWED_USER_1.toLowerCase() === vars.ALLOWED_USER_2.toLowerCase()) {
    throw new Error('ALLOWED_USER_1 and ALLOWED_USER_2 must be two DISTINCT users.');
  }

  const envLines = Object.entries(vars).map(([k, v]) => `${k}=${v}`);
  fs.writeFileSync(envPath, `${envLines.join('\n')}\n`, { mode: 0o600 });
  console.log('Wrote .env (file mode 0600 on POSIX; values NOT printed for security).');

  // Render backend config templates
  for (const [srcRel, dstRel] of TEMPLATES) {
    const src = path.join(ROOT, srcRel);
    const dst = path.join(ROOT, dstRel);
    const content = fs.readFileSync(src, 'utf8');
    const rendered = renderTemplate(content, vars);
    fs.writeFileSync(dst, rendered, { mode: 0o600 });
    console.log(`Rendered ${dstRel}`);
  }

  // Write frontend/.env.production (PUBLIC variables ONLY — zero secrets!)
  const frontendEnv = [
    `VITE_MATRIX_HOMESERVER_URL=https://${vars.MATRIX_HOSTNAME}`,
    `VITE_MATRIX_SERVER_NAME=${vars.MATRIX_SERVER_NAME}`,
    `VITE_ALLOWED_USER_IDS=${vars.ALLOWED_USER_1},${vars.ALLOWED_USER_2}`,
    `VITE_APP_NAME=Our Private Space`,
    `VITE_MAX_IMAGE_SIZE_MB=15`,
    `VITE_MAX_VIDEO_SIZE_MB=${vars.MAX_UPLOAD_SIZE_MB || '50'}`,
    `VITE_ELEMENT_CALL_URL=https://${vars.CALL_HOSTNAME}`,
    '',
  ].join('\n');
  fs.writeFileSync(path.join(ROOT, 'frontend', '.env.production'), frontendEnv, { mode: 0o644 });
  console.log('Wrote frontend/.env.production (public values only — no secrets).');

  console.log('\nDone! Next steps:');
  console.log('  1. Build the frontend:  cd frontend && npm ci && npm run build');
  console.log('  2. Launch services:     docker compose up -d');
  console.log('  3. Create 2 accounts:   node scripts/provision-users.mjs');
}

main().catch((err) => {
  console.error('Setup failed:', err.message);
  process.exit(1);
});
