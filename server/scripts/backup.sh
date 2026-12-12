#!/usr/bin/env bash
# Back up the database and every local uploaded file before a deploy or the S3 migration.
#
#   server/scripts/backup.sh
#
# Writes server/backups/<timestamp>/ containing:
#   db.dump        PostgreSQL custom-format dump (restore with pg_restore)
#   files.tar.gz   uploads/ and private-uploads/ folders (ID scans and documents)
#   SHA256SUMS     checksums of both files
# Needs pg_dump on the PATH and DATABASE_URL set in server/.env.
set -euo pipefail

SERVER_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$SERVER_DIR"

if [ -f .env ]; then
  set -a
  # shellcheck disable=SC1091
  . ./.env
  set +a
fi

: "${DATABASE_URL:?DATABASE_URL is not set in server/.env}"

STAMP="$(date +%Y%m%d-%H%M%S)"
OUT="backups/$STAMP"
mkdir -p "$OUT"

# Prisma adds ?schema=... to the URL; libpq rejects unknown query parameters, so strip the query.
PG_URL="${DATABASE_URL%%\?*}"
echo "Dumping database to $OUT/db.dump ..."
pg_dump "$PG_URL" --format=custom --no-owner --file="$OUT/db.dump"

FOLDERS=()
for d in uploads private-uploads; do
  [ -d "$d" ] && FOLDERS+=("$d")
done
if [ ${#FOLDERS[@]} -gt 0 ]; then
  echo "Archiving ${FOLDERS[*]} ..."
  tar -czf "$OUT/files.tar.gz" "${FOLDERS[@]}"
else
  echo "No uploads folders found; skipping file archive."
fi

if command -v sha256sum >/dev/null 2>&1; then SHA="sha256sum"; else SHA="shasum -a 256"; fi
( cd "$OUT" && $SHA db.dump $( [ -f files.tar.gz ] && echo files.tar.gz ) > SHA256SUMS )
echo "Backup complete: $SERVER_DIR/$OUT"
ls -lh "$OUT"
