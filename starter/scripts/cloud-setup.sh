#!/bin/bash
# Runs at the start of a Claude Code session. In a cloud session (Claude on
# the web) nothing is installed yet, so install dependencies there. On a
# person's own computer this does nothing.
if [ "$CLAUDE_CODE_REMOTE" != "true" ]; then
  exit 0
fi
cd "$CLAUDE_PROJECT_DIR" && npm ci --no-audit --no-fund
