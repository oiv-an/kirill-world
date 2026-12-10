#!/bin/zsh
# Builds the APK and uploads it to the tablet. The tablet shows "Update available — Update".
# Usage: scripts/push-update.sh [tablet IP]
set -e
TABLET=${1:-192.168.1.124}
cd "$(dirname "$0")/../android"
JAVA_HOME=/opt/homebrew/opt/openjdk@17/libexec/openjdk.jdk/Contents/Home gradle assembleDebug --console=plain -q
APK=app/build/outputs/apk/debug/app-debug.apk
echo "Uploading $APK ($(du -h $APK | cut -f1)) to $TABLET..."
curl --connect-timeout 5 --max-time 240 -sS --fail-with-body -X POST --data-binary @"$APK" \
  -H "Content-Type: application/vnd.android.package-archive" -H "Expect:" \
  "http://$TABLET:8080/api/update"
echo
