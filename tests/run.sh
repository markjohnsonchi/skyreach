#!/bin/sh
# Runs the headless simulation tests with whatever JS engine is available.
cd "$(dirname "$0")/.."
if command -v node >/dev/null 2>&1; then
  exec node tests/sim.test.js
fi
JSC=/System/Library/Frameworks/JavaScriptCore.framework/Versions/Current/Helpers/jsc
if [ -x "$JSC" ]; then
  exec "$JSC" -m tests/sim.test.js
fi
echo "Need Node.js (or macOS JavaScriptCore) to run tests." >&2
exit 1
