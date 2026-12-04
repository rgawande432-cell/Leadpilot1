#!/bin/sh
set -eu

: "${PORT:=10000}"
SETTINGS_FILE="/etc/searxng/settings.yml"

if [ ! -f "$SETTINGS_FILE" ]; then
  echo "SearXNG settings file is missing" >&2
  exit 1
fi

if [ -n "${SEARXNG_SECRET:-}" ]; then
  sed -i "s/UL_SEARXNG_SECRET_PLACEHOLDER/${SEARXNG_SECRET}/" "$SETTINGS_FILE"
fi

export PYTHONPATH="/usr/local/searxng${PYTHONPATH:+:$PYTHONPATH}"
export GRANIAN_INTERFACE="wsgi"
export GRANIAN_HOST="0.0.0.0"
export GRANIAN_PORT="$PORT"
export GRANIAN_BLOCKING_THREADS="4"

exec /usr/local/searxng/.venv/bin/granian auth_app:app
