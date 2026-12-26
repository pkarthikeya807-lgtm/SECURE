#!/usr/bin/env node
/**
 * OUR PRIVATE SPACE — Two-User Account Provisioning Helper
 *
 * Uses Synapse's CLI `register_new_matrix_user` inside the running Docker
 * container to create the EXACT two authorised accounts defined in `.env`.
 *
 * Security guarantees:
 *   - Refuses to proceed with weak passwords (< 14 chars or missing classes).
 *   - Refuses to use the same password for both accounts.
 *   - Passes passwords via stdin/interactive prompt — never prints or logs them.
 */

import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const ROOT = path.resolve(import.meta.dirname, '..');

function parseEnv(filePath) {
  const vars = {};
  for (const rawLine of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eq = line.indexOf('=');
    if (eq === -1) continue;
    vars[line.slice(0, eq).trim()] = line.slice(eq + 1).trim();
  }
  return vars;
}

function localpartOf(matrixId) {
  const match = matrixId.match(/^@([^:]+):/);
  if (!match) throw new Error(`Invalid Matrix user ID: ${matrixId}`);
  return match[1];
}

function checkPasswordStrength(pw) {
  if (pw.length < 14) return 'Password must be at least 14 characters long.';
  if (!/[a-z]/.test(pw)) return 'Password must include a lowercase letter.';
  if (!/[A-Z]/.test(pw)) return 'Password must include an uppercase letter.';
  if (!/[0-9]/.test(pw)) return 'Password must include a digit.';
  if (!/[^a-zA-Z0-9]/.test(pw)) return 'Password must include a symbol.';
  return null;
}

function fingerprint(pw) {
  return crypto.createHash('sha256').update(pw).digest('hex');
}

async function main() {
  const envPath = path.join(ROOT, '.env');
  if (!fs.existsSync(envPath)) {
    throw new Error('.env not found. Run `node scripts/generate-secrets.mjs` first.');
  }
  const vars = parseEnv(envPath);
  const users = [vars.ALLOWED_USER_1, vars.ALLOWED_USER_2];
  if (users.some((u) => !u) || users[0].toLowerCase() === users[1].toLowerCase()) {
    throw new Error('ALLOWED_USER_1 and ALLOWED_USER_2 must be two distinct valid Matrix IDs.');
  }

  const rl = readline.createInterface({ input, output });
  const chosenHashes = new Set();

  try {
    console.log('\n=== Provisioning the Exact Two Authorised Matrix Accounts ===');
    console.log('Passwords are validated locally and NOT printed or stored.\n');

    for (let i = 0; i < users.length; i++) {
      const matrixId = users[i];
      const localpart = localpartOf(matrixId);
      const isAdmin = i === 0; // First user is the server administrator

      console.log(`Account ${i + 1}: ${matrixId} (${isAdmin ? 'admin' : 'standard user'})`);
      console.log('Note: terminal input may be visible; prefer running in a private terminal.');
      const password = await rl.question(`Enter strong unique password for ${localpart}: `);
      const err = checkPasswordStrength(password);
      if (err) throw new Error(err);

      const fp = fingerprint(password);
      if (chosenHashes.has(fp)) {
        throw new Error('Refusing to reuse the same password for both accounts!');
      }
      chosenHashes.add(fp);

      const args = [
        'compose',
        'exec',
        '-T',
        'synapse',
        'register_new_matrix_user',
        '-c',
        '/data/homeserver.yaml',
        '-u',
        localpart,
        '--password',
        password,
        isAdmin ? '--admin' : '--no-admin',
        'http://localhost:8008',
      ];

      console.log(`Creating ${matrixId} in Synapse...`);
      const res = spawnSync('docker', args, { cwd: ROOT, stdio: 'inherit' });
      if (res.status !== 0) {
        throw new Error(`Failed to register ${matrixId} (exit ${res.status}).`);
      }
      console.log(`Created ${matrixId}.\n`);
    }
  } finally {
    rl.close();
  }

  console.log('Both authorised accounts have been provisioned.');
  console.log('Tip: Store both passwords separately in a password manager (e.g. Bitwarden / 1Password).');
}

main().catch((err) => {
  console.error('Provisioning failed:', err.message);
  process.exit(1);
});
