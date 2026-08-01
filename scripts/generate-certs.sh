#!/bin/bash
set -euo pipefail

CERT_DIR_BACKEND="$(dirname "$0")/../certs"
CERT_DIR_AI="$(dirname "$0")/../../ai-service/certs"
mkdir -p "$CERT_DIR_BACKEND" "$CERT_DIR_AI"

# Generate RS256 service-auth keypair (capability-token signing).
# The backend signs with the private key; both sides verify with the
# public key. mTLS transport certs were removed — they were never wired in.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 \
  -out "$CERT_DIR_BACKEND/service-auth-private.pem"
openssl pkey -in "$CERT_DIR_BACKEND/service-auth-private.pem" \
  -pubout -out "$CERT_DIR_BACKEND/service-auth-public.pem"
cp "$CERT_DIR_BACKEND/service-auth-public.pem" "$CERT_DIR_AI/service-auth-public.pem"
chmod 600 "$CERT_DIR_BACKEND/service-auth-private.pem"
chmod 644 "$CERT_DIR_BACKEND/service-auth-public.pem" "$CERT_DIR_AI/service-auth-public.pem"

echo "Service-auth RS256 keypair generated successfully."
