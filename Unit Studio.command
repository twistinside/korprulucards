#!/bin/zsh
set -e
cd "${0:A:h}"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
if ! command -v npm >/dev/null; then
  echo "Install Node.js 24 LTS to run Unit Studio locally."
  exit 1
fi
if [[ ! -x node_modules/.bin/astro || package-lock.json -nt node_modules/.package-lock.json ]]; then
  npm ci
fi
exec npm run dev -- --open
