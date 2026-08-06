#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# init-geoip.sh — fetch the self-hosted MaxMind GeoLite2 databases required by
# the device/location memory layer (src/shared/device/geoService.ts).
#
# This is a one-time, ops-run manual step (mirrors generate-certs.sh). It does
# NOT run automatically: you must first have MaxMind accounts/licensing.
#
# Human steps BEFORE running this:
#   1. Create a free account:  https://www.maxmind.com/en/create-account
#   2. Accept the GeoLite2 terms: https://www.maxmind.com/en/geolite2/signup
#   3. Generate a license key (your account → "Manage License Keys").
#   4. Put the following in backend/.env:
#        GEOIP_ACCOUNT_ID=your_account_id
#        GEOIP_LICENSE_KEY=your_license_key
#        GEOIP_MMDB_DIR=/var/lib/aurex/geoip      # where the .mmdb files land
#   then point GEOIP_MMDB_PATH / GEOIP_ASN_MMDB_PATH at those files:
#        GEOIP_MMDB_PATH=${GEOIP_MMDB_DIR}/GeoLite2-City.mmdb
#        GEOIP_ASN_MMDB_PATH=${GEOIP_MMDB_DIR}/GeoLite2-ASN.mmdb   # optional
#
# Attribution (EULA): GeoLite2 data is created by MaxMind, and is available
# under the Creative Commons Attribution-ShareAlike 4.0 International License.
# This software must attribute MaxMind on its own materials/shipped copies.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# Load credentials from backend/.env (and repo root .env) if present.
if [ -f backend/.env ]; then source backend/.env; elif [ -f .env ]; then source .env; fi

ACCOUNT_ID="${GEOIP_ACCOUNT_ID:-}"
LICENSE_KEY="${GEOIP_LICENSE_KEY:-}"
MMDB_DIR="${GEOIP_MMDB_DIR:-/var/lib/aurex/geoip}"
EDITION_CITY="GeoLite2-City"
EDITION_ASN="GeoLite2-ASN"

echo "GEOIP_ACCOUNT_ID=${ACCOUNT_ID}"
echo "GEOIP_LICENSE_KEY set: $([ -n "$LICENSE_KEY" ] && echo yes || echo no)"
echo "Output dir: ${MMDB_DIR}"

if [ -z "$ACCOUNT_ID" ] || [ -z "$LICENSE_KEY" ]; then
  echo >&2 "ERROR: GEOIP_ACCOUNT_ID and GEOIP_LICENSE_KEY must be in backend/.env"
  echo >&2 "See the human steps at the top of this script."
  exit 1
fi

mkdir -p "$MMDB_DIR"

# Build GeoIP.conf
cat > "${MMDB_DIR}/GeoIP.conf" <<EOF
AccountID $ACCOUNT_ID
LicenseKey $LICENSE_KEY
EditionIDs ${EDITION_CITY} ${EDITION_ASN}
EOF

echo "► Installing/checking geoipupdate CLI..."
if ! command -v geoipupdate >/dev/null 2>&1; then
  echo "    geoipupdate not found."
  echo "    Install it (Debian/Ubuntu):  sudo apt install geoipupdate"
  echo "    Or download the binaries  : https://github.com/maxmind/geoipupdate/releases"
  echo "    (Alternatively use the R2 presigned-download curl, documented in the project docs.)"
  exit 1
fi

echo "► Fetching ${EDITION} + ${EDITION_ASN} via geoipupdate..."
geoipupdate -f "${MMDB_DIR}/GeoIP.conf" -d "$MMDB_DIR"

ls -1 "${MMDB_DIR}"/GeoLite2-*.mmdb 2>/dev/null
echo "Done. Point GEOIP_MMDB_PATH / GEOIP_ASN_MMDB_PATH at the .mmdb files above and restart the backend."