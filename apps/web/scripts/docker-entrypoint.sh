#!/bin/sh
# Starts Dev Hub as the unprivileged "node" user.
#
# Images before this change ran as root, so an existing data volume (SQLite database, WAL files,
# restore snapshots, pilots) is root-owned. While still root, hand only that volume to "node",
# touching only files it does not already own, then drop privileges for the application.
# Paths are fixed to the documented volume; DEV_HUB_DATABASE_PATH elsewhere is the operator's choice.
set -eu

DATA_DIR=/app/apps/web/data

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  find "$DATA_DIR" ! -user node -exec chown node:node {} +
  exec setpriv --reuid=node --regid=node --init-groups -- "$@"
fi

exec "$@"
