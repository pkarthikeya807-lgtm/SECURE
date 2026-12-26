#!/usr/bin/env bash
# ==============================================================================
# OUR PRIVATE SPACE — Backup Restore Script
# ==============================================================================
# Usage:
#   ./scripts/restore.sh ./backups/our_private_space_YYYYMMDDTHHMMSSZ.tar.gpg
# WARNING: Overwrites the current PostgreSQL database and Synapse signing key!
# ==============================================================================
set -euo pipefail

ARCHIVE="${1:-}"
if [[ -z "${ARCHIVE}" || ! -f "${ARCHIVE}" ]]; then
  echo "Usage: ./scripts/restore.sh <backup-file.tar.gpg>" >&2
  exit 1
fi

read -r -p "This will OVERWRITE existing database and media data. Type RESTORE to continue: " CONFIRM
if [[ "${CONFIRM}" != "RESTORE" ]]; then
  echo "Aborted."
  exit 0
fi

# shellcheck disable=SC1091
source .env

WORKDIR="$(mktemp -d)"
trap 'rm -rf "${WORKDIR}"' EXIT

echo "[1/4] Decrypting backup archive..."
gpg --decrypt "${ARCHIVE}" | tar -xf - -C "${WORKDIR}"

DUMP_FILE="$(find "${WORKDIR}" -name 'postgres_*.dump' | head -n 1)"
DATA_FILE="$(find "${WORKDIR}" -name 'synapse_data_*.tar.gz' | head -n 1)"

echo "[2/4] Stopping Synapse before restore..."
docker compose stop synapse

echo "[3/4] Restoring PostgreSQL database..."
docker compose exec -T postgres pg_restore -U "${POSTGRES_USER}" -d "${POSTGRES_DB}" --clean --if-exists < "${DUMP_FILE}"

echo "[4/4] Restoring Synapse signing key & media store..."
docker compose run --rm --no-deps -T synapse tar -xzf - -C /data < "${DATA_FILE}"
docker compose start synapse

echo "Restore complete. Verify both users can sign in and decrypt history."
