#!/usr/bin/env bash
# ==============================================================================
# OUR PRIVATE SPACE — Encrypted Database & Synapse Key Backup Script
# ==============================================================================
# Creates a GPG-encrypted backup archive of:
#   1. PostgreSQL dump (pg_dump)
#   2. Synapse signing key & media store metadata
#
# Usage:
#   ./scripts/backup.sh /path/to/backups
# Requires: docker, gpg
# ==============================================================================
set -euo pipefail

BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

mkdir -p "${BACKUP_DIR}"
chmod 700 "${BACKUP_DIR}"

if [[ ! -f .env ]]; then
  echo "ERROR: .env not found in repository root." >&2
  exit 1
fi
# shellcheck disable=SC1091
source .env

echo "[1/3] Dumping PostgreSQL database..."
docker compose exec -T postgres pg_dump -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" -Fc \
  > "${WORKDIR}/postgres_${TIMESTAMP}.dump"

echo "[2/3] Archiving Synapse signing key and encrypted media store..."
docker compose exec -T synapse tar -czf - -C /data "${MATRIX_SERVER_NAME}.signing.key" media_store \
  > "${WORKDIR}/synapse_data_${TIMESTAMP}.tar.gz"

echo "[3/3] Encrypting backup archive with GPG symmetric AES-256..."
tar -cf - -C "${WORKDIR}" . | gpg --symmetric --cipher-algo AES256 \
  --output "${BACKUP_DIR}/our_private_space_${TIMESTAMP}.tar.gpg"

chmod 600 "${BACKUP_DIR}/our_private_space_${TIMESTAMP}.tar.gpg"
echo "Backup saved: ${BACKUP_DIR}/our_private_space_${TIMESTAMP}.tar.gpg"
echo "Remember: copy backups offline and store the GPG passphrase separately."
