#!/bin/bash
set -euo pipefail

CERT_DIR_BACKEND="$(dirname "$0")/../certs"
CERT_DIR_AI="$(dirname "$0")/../../ai-service/certs"
mkdir -p "$CERT_DIR_BACKEND" "$CERT_DIR_AI"

# Generate RS256 service-auth keypair (capability-token signing).
# The backend signs with the private key; both sides verify with the
# public key. mTLS transport certs are generated below and wired into
# the internal HTTPS listener (separate purpose — application layer).
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 \
  -out "$CERT_DIR_BACKEND/service-auth-private.pem"
openssl pkey -in "$CERT_DIR_BACKEND/service-auth-private.pem" \
  -pubout -out "$CERT_DIR_BACKEND/service-auth-public.pem"
cp "$CERT_DIR_BACKEND/service-auth-public.pem" "$CERT_DIR_AI/service-auth-public.pem"
chmod 600 "$CERT_DIR_BACKEND/service-auth-private.pem"
chmod 644 "$CERT_DIR_BACKEND/service-auth-public.pem" "$CERT_DIR_AI/service-auth-public.pem"

echo "Service-auth RS256 keypair generated successfully."

# ── mTLS transport certs (service-to-service) ──────────────────
# Self-signed CA + Node server cert + Python client cert. The backend
# runs an internal HTTPS listener (MTLS_INTERNAL_PORT) that requires
# mutual TLS; the AI service connects to it with the Python client cert.
# Single-purpose EKUs: node-server=serverAuth only, python-client=clientAuth
# only — even a leaked leaf key cannot be reused for the other role.

# 1. CA key + self-signed cert (4096-bit, 10-year validity)
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 \
  -out "$CERT_DIR_BACKEND/ca-key.pem"
openssl req -x509 -new -key "$CERT_DIR_BACKEND/ca-key.pem" \
  -sha256 -days 3650 -out "$CERT_DIR_BACKEND/ca.pem" \
  -subj "/C=PK/O=Aurex Dev/CN=AurexDevCA"

# 2. Node server cert (signed by CA) — used by the backend HTTPS listener
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 \
  -out "$CERT_DIR_BACKEND/node-server-key.pem"
openssl req -new -key "$CERT_DIR_BACKEND/node-server-key.pem" \
  -out "$CERT_DIR_BACKEND/node-server.csr" \
  -subj "/C=PK/O=Aurex Dev/CN=node-server"
cat > "$CERT_DIR_BACKEND/node-server.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth
subjectAltName=@alt_names
[alt_names]
DNS.1=localhost
DNS.2=node-backend
IP.1=127.0.0.1
EOF
openssl x509 -req -in "$CERT_DIR_BACKEND/node-server.csr" \
  -CA "$CERT_DIR_BACKEND/ca.pem" -CAkey "$CERT_DIR_BACKEND/ca-key.pem" \
  -CAcreateserial -out "$CERT_DIR_BACKEND/node-server.pem" \
  -days 825 -sha256 -extfile "$CERT_DIR_BACKEND/node-server.ext"

# 3. Python client cert (signed by CA) — AI service outbound mTLS.
#    Generated directly into the AI service cert dir so no stray client
#    files are left behind in backend/certs.
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 \
  -out "$CERT_DIR_AI/python-client-key.pem"
openssl req -new -key "$CERT_DIR_AI/python-client-key.pem" \
  -out "$CERT_DIR_AI/python-client.csr" \
  -subj "/C=PK/O=Aurex Dev/CN=python-client"
cat > "$CERT_DIR_AI/python-client.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=clientAuth
subjectAltName=@alt_names
[alt_names]
DNS.1=localhost
DNS.2=ai-service
IP.1=127.0.0.1
EOF
openssl x509 -req -in "$CERT_DIR_AI/python-client.csr" \
  -CA "$CERT_DIR_BACKEND/ca.pem" -CAkey "$CERT_DIR_BACKEND/ca-key.pem" \
  -CAcreateserial -out "$CERT_DIR_AI/python-client.pem" \
  -days 825 -sha256 -extfile "$CERT_DIR_AI/python-client.ext"

# 4. Copy the CA to the AI service cert dir (it verifies the backend's
#    server cert against this CA; the backend verifies the client cert
#    against the same CA).
cp "$CERT_DIR_BACKEND/ca.pem" "$CERT_DIR_AI/ca.pem"

# 5. Cleanup CSRs and ext files, plus stale python-client copies the old
#    script left in backend/certs (they now live only in ai-service/certs).
rm -f "$CERT_DIR_BACKEND"/*.csr "$CERT_DIR_BACKEND"/*.ext \
      "$CERT_DIR_AI"/*.csr "$CERT_DIR_AI"/*.ext
rm -f "$CERT_DIR_BACKEND/python-client.pem" "$CERT_DIR_BACKEND/python-client-key.pem"

# 6. Restrictive permissions (keys 600, certs 644)
chmod 600 "$CERT_DIR_BACKEND/ca-key.pem"
chmod 600 "$CERT_DIR_BACKEND/node-server-key.pem"
chmod 600 "$CERT_DIR_AI/python-client-key.pem"
chmod 644 "$CERT_DIR_BACKEND/ca.pem"
chmod 644 "$CERT_DIR_BACKEND/node-server.pem"
chmod 644 "$CERT_DIR_AI/ca.pem"
chmod 644 "$CERT_DIR_AI/python-client.pem"

echo "mTLS certificates generated successfully (CA, node-server, python-client)."
