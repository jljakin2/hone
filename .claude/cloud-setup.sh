#!/bin/bash
# Prepares a Claude cloud session: dependencies and the browser the tests use.
# Does nothing on the owner's machine.
[ "${CLAUDE_CODE_REMOTE:-}" = "true" ] || exit 0
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 1

[ -d node_modules ] || pnpm install --frozen-lockfile

if ! ls "$HOME/.cache/ms-playwright" 2>/dev/null | grep -q '^chromium'; then
  pnpm exec playwright install chromium ||
    echo "Could not download the test browser. Add cdn.playwright.dev to this environment's allowed domains."
fi
exit 0
