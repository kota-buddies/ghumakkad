#!/bin/bash
# Publish to Cloudflare Pages, the same way as ibps-practice and freewordgames.
# Run from anywhere: tools/deploy.sh   (needs wrangler logged in: npx wrangler login)
# Try changes first on a preview address: tools/deploy.sh preview
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PROJECT="${PROJECT:-ghumakkad-trips}"
cd "$ROOT"
if command -v bun >/dev/null; then bun install && bun run build; else npm install && npm run build; fi
# The first run creates the site; after that this only reports that it exists
npx --yes wrangler@4 pages project create "$PROJECT" --production-branch main || true
npx --yes wrangler@4 pages deploy dist --project-name "$PROJECT" --branch "${1:-main}" --commit-dirty=true
