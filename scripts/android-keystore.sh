#!/usr/bin/env bash
# Creates the Android signing key ONCE, on your own computer (needs Java's keytool).
# Then add the four printed values as GitHub Actions secrets.
# KEEP mapboard-release.jks AND THE PASSWORD SAFE (e.g. in a password manager + a backup):
# if you lose them you can never update the app on the Play Store.
set -euo pipefail
OUT=${1:-mapboard-release.jks}
ALIAS=mapboard
[ -e "$OUT" ] && { echo "$OUT already exists; not overwriting."; exit 1; }
read -rsp "Choose a keystore password (12+ characters): " PASS; echo
keytool -genkeypair -v -keystore "$OUT" -alias "$ALIAS" -keyalg RSA -keysize 2048 -validity 10000 \
  -storepass "$PASS" -keypass "$PASS" -dname "CN=MapBoard, O=MapBoard, C=IN"
echo
echo "Add these in GitHub › repository Settings › Secrets and variables › Actions › New repository secret:"
echo "  ANDROID_KEYSTORE_BASE64   = (contents of $OUT.b64, created next)"
echo "  ANDROID_KEYSTORE_PASSWORD = the password you just typed"
echo "  ANDROID_KEY_ALIAS         = $ALIAS"
echo "  ANDROID_KEY_PASSWORD      = the same password"
base64 < "$OUT" | tr -d '\n' > "$OUT.b64"
echo
echo "Created $OUT and $OUT.b64. Delete the .b64 file after pasting it into GitHub."
