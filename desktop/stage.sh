#!/bin/sh
# Collects everything the program shows in desktop/dist. With --measure, the measuring script too.
set -eu
cd "$(dirname "$0")"
rm -rf dist
mkdir -p dist/web
cp -r ../web/css ../web/fonts ../web/js dist/web/
cp page/tom.html page/tom.css page/tom.js page/outline.js dist/
if [ "${1:-}" = --measure ]; then cp page/measure.js dist/; fi
