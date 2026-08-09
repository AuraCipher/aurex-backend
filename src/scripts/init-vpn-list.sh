#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# Aurex VPN/Datacenter CIDR list initializer
#
# Source: X4BNet/lists_vpn (https://github.com/X4BNet/lists_vpn)
# License: MIT — Copyright (c) X4BNet
#
# Fetches:
#   output/datacenter/ipv4.txt  — ~42k CIDRs, "anything not an eyeball network"
#   output/vpn/ipv4.txt         — VPN-only subset (higher confidence)
#
# IMPORTANT: Do NOT use the legacy top-level ipv4.txt — it is scheduled for
# removal. Always use the output/datacenter/ and output/vpn/ sub-paths.
#
# Run manually or via cron (daily; X4BNet lists are rebuilt each day).
# Set VPN_DATACENTER_LIST_PATH and VPN_ONLY_LIST_PATH in backend/.env after.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

BASE_URL="https://raw.githubusercontent.com/X4BNet/lists_vpn/main"
DATA_DIR="${VPN_LIST_DIR:-./data/vpn}"

mkdir -p "$DATA_DIR"

echo "[vpn:init] Fetching datacenter CIDR list..."
curl -fsSL "${BASE_URL}/output/datacenter/ipv4.txt" \
  -o "${DATA_DIR}/datacenter-ipv4.txt"

echo "[vpn:init] Fetching VPN-only CIDR list..."
curl -fsSL "${BASE_URL}/output/vpn/ipv4.txt" \
  -o "${DATA_DIR}/vpn-ipv4.txt"

DC_COUNT=$(wc -l < "${DATA_DIR}/datacenter-ipv4.txt")
VPN_COUNT=$(wc -l < "${DATA_DIR}/vpn-ipv4.txt")

echo "[vpn:init] Done."
echo "  Datacenter CIDRs : ${DC_COUNT}"
echo "  VPN-only CIDRs   : ${VPN_COUNT}"
echo ""
echo "Add to backend/.env:"
echo "  VPN_DATACENTER_LIST_PATH=${DATA_DIR}/datacenter-ipv4.txt"
echo "  VPN_ONLY_LIST_PATH=${DATA_DIR}/vpn-ipv4.txt"
