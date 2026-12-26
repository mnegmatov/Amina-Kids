#!/usr/bin/env bash
# Read-only export to a private, local destination. Configure credentials in
# PGSERVICE/PGPASSFILE and an AWS profile, outside the repository.
set -euo pipefail
umask 077
: "${PGSERVICE:?Configure a direct or session-pooler PostgreSQL service}"
: "${AWS_PROFILE:?Configure the Supabase Storage S3 profile}"
: "${STORAGE_S3_ENDPOINT:?Set the Supabase Storage S3 endpoint}"
: "${1:?Pass an existing folder on an encrypted local volume}"
root=$(cd "$1" && pwd -P)
for tool in git pg_dump pg_restore psql aws python3; do command -v "$tool" >/dev/null; done
if git -C "$root" rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo 'Backup destination must be outside any Git working tree.' >&2
  exit 1
fi
stage=$(mktemp -d "$root/.amina-backup.XXXXXXXX")
trap 'if [[ -n "$stage" ]]; then rm -rf -- "$stage"; fi' EXIT
export PGOPTIONS="-c default_transaction_read_only=on"
pg_dump --format=custom --schema=public --schema=amina_checkout --schema=auth --schema=storage --file="$stage/store.dump"
pg_restore --list "$stage/store.dump" >/dev/null
psql -XAt -v ON_ERROR_STOP=1 -c 'select id from storage.buckets order by id' >"$stage/buckets.txt"
mkdir "$stage/storage"
while IFS= read -r bucket; do
  [[ "$bucket" =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]] || { echo 'Unexpected bucket name.' >&2; exit 1; }
  mkdir "$stage/storage/$bucket"
  aws --endpoint-url "$STORAGE_S3_ENDPOINT" s3 sync "s3://$bucket/" "$stage/storage/$bucket/" --only-show-errors --no-progress
done <"$stage/buckets.txt"
python3 - "$stage" <<'PY'
import hashlib, json, pathlib, sys
root = pathlib.Path(sys.argv[1])
files = {}
for path in sorted(root.rglob('*')):
    if path.is_file():
        with path.open('rb') as stream:
            files[path.relative_to(root).as_posix()] = hashlib.file_digest(stream, 'sha256').hexdigest()
(root / 'SHA256.json').write_text(json.dumps(files, indent=2) + '\n')
PY
name="amina-$(date -u +%Y%m%dT%H%M%SZ)-${stage##*.}"
mv "$stage" "$root/$name"
stage=''
printf 'Backup completed: %s\n' "$name"
