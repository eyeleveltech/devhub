#!/bin/sh
# Deploys one tested commit of Dev Hub to the staging or production checkout on this server.
#
# Install a reviewed copy OUTSIDE the repository (so a pushed commit cannot change what runs here):
#   install -m 755 /var/www/devhub/deploy/devhub-deploy.sh /usr/local/bin/devhub-deploy
# GitHub Actions reaches it through a forced SSH command and sends "<staging|production> <commit SHA>":
#   command="/usr/local/bin/devhub-deploy",restrict ssh-ed25519 AAAA... devhub-github-deploy
# A bare SHA means production. See docs/guides/AUTOMATIC-DEPLOYMENT.md.
set -euf  # -f: the input is split into words below and must never be glob-expanded

KEEP_BACKUPS=10
usage() { echo "devhub-deploy: expected '<staging|production> <40-character commit SHA>'" >&2; exit 2; }

# The only input: which checkout, and the commit to deploy, which must be a full SHA on main.
# shellcheck disable=SC2086 # deliberate word splitting of the forced-command input
set -- ${SSH_ORIGINAL_COMMAND:-$*}
case $# in
  1) TARGET=production; SHA=$1 ;;
  2) TARGET=$1; SHA=$2 ;;
  *) usage ;;
esac
case "$TARGET" in
  production) APP_DIR=${DEVHUB_DIR:-/var/www/devhub} ;;
  staging) APP_DIR=${DEVHUB_STAGING_DIR:-/var/www/devhub-staging} ;;
  *) usage ;;
esac
case "$SHA" in
  "" | *[!0-9a-f]*) usage ;;
esac
[ "${#SHA}" -eq 40 ] || usage
[ -d "$APP_DIR/.git" ] || { echo "devhub-deploy: $TARGET is not set up ($APP_DIR has no checkout)" >&2; exit 4; }
echo "devhub-deploy: deploying to $TARGET"

# One deploy at a time; a second one waits for the first.
exec 9>/var/lock/devhub-deploy.lock
flock 9

cd "$APP_DIR"
git fetch --quiet origin main
if ! git merge-base --is-ancestor "$SHA" origin/main; then
  echo "devhub-deploy: $SHA is not on origin/main; nothing deployed" >&2
  exit 3
fi
# Consistent database copy before changing anything. The running app keeps working during the copy.
# Uses the Node.js built into the running image, so it works with any deployed version.
echo "devhub-deploy: backing up the database"
docker compose up -d --wait --wait-timeout 180 devhub
STAMP=$(date -u +%Y%m%dT%H%M%SZ)
docker compose exec -T -u node -e STAMP="$STAMP" -e KEEP="$KEEP_BACKUPS" devhub node -e '
const { DatabaseSync, backup } = require("node:sqlite"), fs = require("node:fs"), path = require("node:path");
const source = process.env.DEV_HUB_DATABASE_PATH;
if (!source || !fs.existsSync(source)) { console.log("No database yet; nothing to back up"); process.exit(0); }
const dir = path.join(path.dirname(source), "backups"); fs.mkdirSync(dir, { recursive: true });
const target = path.join(dir, `pre-deploy-${process.env.STAMP}.sqlite`);
const db = new DatabaseSync(source);
backup(db, target).then(() => {
  db.close();
  const old = fs.readdirSync(dir).filter((n) => /^pre-deploy-\d{8}T\d{6}Z\.sqlite$/.test(n)).sort().reverse().slice(Number(process.env.KEEP));
  for (const name of old) fs.rmSync(path.join(dir, name));
  console.log(`Backup saved: backups/${path.basename(target)}`);
}).catch((error) => { console.error(error); process.exit(1); });
'

# A newer commit may already be here; a retry after a failed build still rebuilds.
if git merge-base --is-ancestor "$SHA" HEAD; then
  echo "devhub-deploy: server already has $(git rev-parse --short "$SHA") (at $(git rev-parse --short HEAD))"
else
  echo "devhub-deploy: updating $(git rev-parse --short HEAD) -> $(git rev-parse --short "$SHA")"
  git merge --ff-only --quiet "$SHA"
fi

echo "devhub-deploy: rebuilding and waiting for the health check"
docker compose up -d --build --wait --wait-timeout 300 devhub

# Old image layers from earlier builds would otherwise fill the disk over time.
docker image prune -f >/dev/null
echo "devhub-deploy: deployed $(git rev-parse --short HEAD) to $TARGET"
