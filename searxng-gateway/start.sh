#!/bin/sh
set -eu

: "${SEARXNG_API_KEY:?SEARXNG_API_KEY is required}"
: "${SEARXNG_SECRET:?SEARXNG_SECRET is required}"
: "${PORT:=10000}"

export PYTHONPATH="/usr/local/searxng${PYTHONPATH:+:$PYTHONPATH}"
export GRANIAN_INTERFACE="wsgi"
export GRANIAN_HOST="0.0.0.0"
export GRANIAN_PORT="$PORT"
export GRANIAN_BLOCKING_THREADS="4"

exec /usr/local/searxng/.venv/bin/granian auth_app:app
