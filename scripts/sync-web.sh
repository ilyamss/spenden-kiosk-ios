#!/usr/bin/env bash
# The kiosk web UI (HTML/CSS/JS, default-config.json, default images) is shared with the Android app.
# Source of truth: spenden-kiosk-android/app/src/main/assets/kiosk. Run this after changing it there.
# Usage: scripts/sync-web.sh [path/to/spenden-kiosk-android]
set -euo pipefail
ANDROID="${1:-../spenden-kiosk-android}"
SRC="$ANDROID/app/src/main/assets/kiosk"
DST="$(cd "$(dirname "$0")/.." && pwd)/SpendenKiosk/Resources/Web"
[ -d "$SRC" ] || { echo "Android assets not found at $SRC" >&2; exit 1; }
rm -rf "$DST" && mkdir -p "$DST" && cp -R "$SRC/." "$DST/"
echo "synced $SRC → $DST"
git -C "$(dirname "$DST")" status --short "$DST" || true
