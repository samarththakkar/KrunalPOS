#!/bin/zsh
set -e
cd "$(dirname "$0")"
if ! command -v node >/dev/null; then
  export NVM_DIR="$HOME/.nvm"
  if [[ -s "$NVM_DIR/nvm.sh" ]]; then source "$NVM_DIR/nvm.sh"; fi
fi
if ! command -v node >/dev/null; then
  echo "Install Node.js 22.14 or newer and run this launcher again."
  read -r "?Press Return to close."
  exit 1
fi
if [[ ! -f node_modules/tsx/package.json ]]; then npm ci; fi
if [[ ! -f dist/index.html ]]; then npm run build; fi
url=$(node --import dotenv/config -e 'process.stdout.write((process.env.TLS_KEY?"https":"http")+"://127.0.0.1:"+(process.env.PORT||4387))' 2>/dev/null | tail -1)
if [[ ! -f .env ]] && curl -sSf -H 'X-KSA: web' "$url/api/status" >/dev/null 2>&1; then
  open "$url"
  exit 0
fi
if [[ "$url" == http://* ]]; then
  (
    for attempt in {1..60}; do
      if curl -sSf -H 'X-KSA: web' "$url/api/status" >/dev/null 2>&1; then
        open "$url"
        exit 0
      fi
      sleep 0.5
    done
  ) &
fi
echo "Keep this window open while using Krunal POS. Press Control-C to stop."
exec node --import tsx server/start.ts
