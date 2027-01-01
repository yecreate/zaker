#!/bin/sh
# Makes web/js/vendor/firebase.js from the exact versions below. Only needed to update Firebase.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
cp "$here/firebase-entry.js" "$work/"
cd "$work"
npm init -y >/dev/null
npm install --no-audit --no-fund --ignore-scripts firebase@13.5.1 esbuild@0.28.2
node_modules/.bin/esbuild firebase-entry.js --bundle --format=esm --minify --target=es2022 \
  --platform=browser --legal-comments=eof --outfile="$here/../../web/js/vendor/firebase.js"
