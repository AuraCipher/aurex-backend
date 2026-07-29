#!/bin/bash
set -euo pipefail

echo "=== Concurrent Replay Test ==="
echo "Running concurrent-replay-test.mjs..."
echo ""

cd "$(dirname "$0")/.."
exec node scripts/concurrent-replay-test.mjs "$@"
