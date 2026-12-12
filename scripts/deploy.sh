#!/usr/bin/env bash
# LEGACY EC2 PATH: only for the old single-server setup. The current deploy target is AWS Amplify, see docs/AMPLIFY_DEPLOY.md.
# Update the running site to the latest code. Run on the server, in the project folder:  ./scripts/deploy.sh
# It installs packages, applies new database migrations, builds, and reloads the app with no downtime.
set -euo pipefail
cd "$(dirname "$0")/.."

git pull --ff-only
npm ci
npx prisma migrate deploy   # applies committed migrations only; never changes data by itself
npm run build
pm2 reload ecosystem.config.cjs --update-env
pm2 save
echo "Deployed."
