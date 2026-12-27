#!/usr/bin/env bash
# Packs jidai-agent.app into build/desktop. The parts have to be built before (node scripts/electron-build.mjs).
# JIDAI_OUT is another place to put it. JIDAI_SIGN names who signs, as codesign does ("Apple Development" is enough on one's own Mac).
# Without it the app gets a signature that names nobody: it opens on the Mac it was built on, and macOS asks for its permissions again after each build.
set -euo pipefail
cd "$(dirname "$0")/../apps/desktop"
# shellcheck source=/dev/null
[ ! -f ../../app/local.env ] || . ../../app/local.env
OUT=${JIDAI_OUT:-$(cd ../.. && pwd)/build/desktop}
CSC_IDENTITY_AUTO_DISCOVERY=false pnpm exec electron-builder --config electron-builder.yml --dir --publish never -c.mac.identity=null "-c.directories.output=$OUT"
APP=$(ls -d "$OUT"/mac*/jidai-agent.app)
WHO=${JIDAI_SIGN:--}
# The hardened runtime wants all parts by one team, and a signature that names nobody has none.
if [ "$WHO" = - ]; then RUNTIME=(); else RUNTIME=(--options runtime); fi
sign() { codesign --force --timestamp=none ${RUNTIME[@]+"${RUNTIME[@]}"} --sign "$WHO" "$@" 2>&1 | grep -v "replacing existing signature" || [ "${PIPESTATUS[0]}" = 0 ]; }
# From the inside out: what is signed last vouches for what lies in it.
find "$APP/Contents/Resources" -type f \( -name '*.node' -o -name '*.dylib' -o -name spawn-helper \) -print0 | while IFS= read -r -d '' f; do sign "$f"; done
sign --entitlements build/entitlements.mac.plist "$APP/Contents/Resources/sidecars/jidai-engine"
find "$APP/Contents/Resources/helpers" -maxdepth 1 -type f -perm +111 -not -name jidai-mac -print0 | while IFS= read -r -d '' f; do sign "$f"; done
sign --entitlements build/entitlements.jidai-mac.plist "$APP/Contents/Resources/helpers/jidai-mac"
sign --deep "$APP/Contents/Resources/helpers/"*.app
find "$APP/Contents/Resources" -type f -name msb -print0 | while IFS= read -r -d '' f; do sign --entitlements build/entitlements.microsandbox.mac.plist "$f"; done
find "$APP/Contents/Frameworks" -type f \( -name '*.dylib' -o -perm +111 \) -not -name '*.plist' -print0 | while IFS= read -r -d '' f; do sign "$f"; done
for f in "$APP/Contents/Frameworks/"*.framework "$APP/Contents/Frameworks/"*.app; do sign --entitlements build/entitlements.mac.plist "$f"; done
sign --entitlements build/entitlements.mac.plist "$APP"
codesign --verify --deep --strict "$APP" && echo "Signed $APP"
