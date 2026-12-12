#!/usr/bin/env bash
# LEGACY EC2 PATH: only for the old single-server setup. The current deploy target is AWS Amplify, see docs/AMPLIFY_DEPLOY.md.
# Daily Postgres backup to S3. Run from cron (see DEPLOY.md).
# Needs: pg_dump, gzip, the AWS CLI, and an EC2 role (or keys) allowed to write to the bucket.
# Reads DATABASE_URL and BACKUP_BUCKET from the .env file next to this project.
set -euo pipefail

cd "$(dirname "$0")/.."
set -a
# shellcheck disable=SC1091
source .env
set +a

: "${DATABASE_URL:?DATABASE_URL is not set}"
: "${BACKUP_BUCKET:?BACKUP_BUCKET is not set (S3 bucket name for backups)}"

# Prisma adds "?schema=public" to the URL, which pg_dump does not understand. Remove it.
PG_URL="${DATABASE_URL%%\?*}"
NAME="lifetime_deals_$(date -u +%Y-%m-%dT%H-%M-%SZ).sql.gz"

pg_dump "$PG_URL" --no-owner | gzip -9 | aws s3 cp - "s3://${BACKUP_BUCKET}/postgres/${NAME}" --sse AES256

echo "Backup uploaded: s3://${BACKUP_BUCKET}/postgres/${NAME}"
