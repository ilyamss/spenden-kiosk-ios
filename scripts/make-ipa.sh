#!/usr/bin/env bash
# Packages a built .app into an (unsigned) .ipa: Payload/<App>.app zipped.
# Usage: scripts/make-ipa.sh path/to/SpendenKiosk.app out/spenden-kiosk-unsigned.ipa
set -euo pipefail
APP="$1"; OUT="$2"
[ -d "$APP" ] || { echo "app bundle not found: $APP" >&2; exit 1; }
TMP=$(mktemp -d)
mkdir -p "$TMP/Payload"
cp -R "$APP" "$TMP/Payload/"
mkdir -p "$(dirname "$OUT")"
rm -f "$OUT"
( cd "$TMP" && zip -qry "$OLDPWD/$OUT" Payload )
rm -rf "$TMP"
ls -la "$OUT"
