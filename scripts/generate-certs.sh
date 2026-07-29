#!/bin/bash
set -euo pipefail

CERT_DIR_BACKEND="$(dirname "$0")/../certs"
CERT_DIR_AI="$(dirname "$0")/../../ai-service/certs"
mkdir -p "$CERT_DIR_BACKEND" "$CERT_DIR_AI"

# 1. Generate CA
openssl genrsa -out "$CERT_DIR_BACKEND/ca-key.pem" 2048
openssl req -x509 -new -nodes -key "$CERT_DIR_BACKEND/ca-key.pem" \
  -sha256 -days 365 -out "$CERT_DIR_BACKEND/ca.pem" \
  -subj "/C=PK/O=Aurex Dev/CN=AurexDevCA"

# 2. Generate Node server cert
openssl genrsa -out "$CERT_DIR_BACKEND/node-server-key.pem" 2048
openssl req -new -key "$CERT_DIR_BACKEND/node-server-key.pem" \
  -out "$CERT_DIR_BACKEND/node-server.csr" \
  -subj "/C=PK/O=Aurex Dev/CN=node-server"
cat > "$CERT_DIR_BACKEND/node-server.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth,clientAuth
subjectAltName=@alt_names
[alt_names]
DNS.1=localhost
DNS.2=node-backend
IP.1=127.0.0.1
EOF
openssl x509 -req -in "$CERT_DIR_BACKEND/node-server.csr" \
  -CA "$CERT_DIR_BACKEND/ca.pem" -CAkey "$CERT_DIR_BACKEND/ca-key.pem" \
  -CAcreateserial -out "$CERT_DIR_BACKEND/node-server.pem" \
  -days 365 -sha256 -extfile "$CERT_DIR_BACKEND/node-server.ext"

# 3. Generate Python server cert
openssl genrsa -out "$CERT_DIR_BACKEND/python-server-key.pem" 2048
openssl req -new -key "$CERT_DIR_BACKEND/python-server-key.pem" \
  -out "$CERT_DIR_BACKEND/python-server.csr" \
  -subj "/C=PK/O=Aurex Dev/CN=python-server"
cat > "$CERT_DIR_BACKEND/python-server.ext" <<EOF
authorityKeyIdentifier=keyid,issuer
basicConstraints=CA:FALSE
keyUsage=digitalSignature,keyEncipherment
extendedKeyUsage=serverAuth,clientAuth
subjectAltName=@alt_names
[alt_names]
DNS.1=localhost
DNS.2=ai-service
IP.1=127.0.0.1
EOF
openssl x509 -req -in "$CERT_DIR_BACKEND/python-server.csr" \
  -CA "$CERT_DIR_BACKEND/ca.pem" -CAkey "$CERT_DIR_BACKEND/ca-key.pem" \
  -CAcreateserial -out "$CERT_DIR_BACKEND/python-server.pem" \
  -days 365 -sha256 -extfile "$CERT_DIR_BACKEND/python-server.ext"

# 4. Generate client certs for mutual auth
cp "$CERT_DIR_BACKEND/python-server-key.pem" "$CERT_DIR_BACKEND/python-client-key.pem"
cp "$CERT_DIR_BACKEND/python-server.pem" "$CERT_DIR_BACKEND/python-client.pem"

# Copy to Python's cert dir
cp "$CERT_DIR_BACKEND/ca.pem" "$CERT_DIR_AI/ca.pem"
cp "$CERT_DIR_BACKEND/python-client.pem" "$CERT_DIR_AI/python-client.pem"
cp "$CERT_DIR_BACKEND/python-client-key.pem" "$CERT_DIR_AI/python-client-key.pem"
cp "$CERT_DIR_BACKEND/node-server.pem" "$CERT_DIR_AI/node-server.pem"

# Cleanup
rm -f "$CERT_DIR_BACKEND"/*.csr "$CERT_DIR_BACKEND"/*.ext

chmod 600 "$CERT_DIR_BACKEND"/*-key.pem
chmod 600 "$CERT_DIR_AI"/*-key.pem
chmod 644 "$CERT_DIR_BACKEND"/*.pem
chmod 644 "$CERT_DIR_AI"/*.pem

# 5. Generate RS256 service-auth keypair
openssl genpkey -algorithm RSA -pkeyopt rsa_keygen_bits:4096 \
  -out "$CERT_DIR_BACKEND/service-auth-private.pem"
openssl pkey -in "$CERT_DIR_BACKEND/service-auth-private.pem" \
  -pubout -out "$CERT_DIR_BACKEND/service-auth-public.pem"
cp "$CERT_DIR_BACKEND/service-auth-public.pem" "$CERT_DIR_AI/service-auth-public.pem"
chmod 600 "$CERT_DIR_BACKEND/service-auth-private.pem"
chmod 644 "$CERT_DIR_BACKEND/service-auth-public.pem" "$CERT_DIR_AI/service-auth-public.pem"

echo "mTLS certificates generated successfully."
