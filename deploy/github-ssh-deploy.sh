#!/bin/sh
# Runs on the GitHub Actions runner: asks the server to deploy one commit to staging or production.
# Usage: deploy/github-ssh-deploy.sh <staging|production> <commit SHA>
# Reads DEPLOY_HOST, DEPLOY_PORT, DEPLOY_USER, DEPLOY_SSH_KEY and DEPLOY_KNOWN_HOSTS from the environment.
set -eu
TARGET=$1
SHA=$2

if [ -z "${DEPLOY_HOST:-}" ] || [ -z "${DEPLOY_SSH_KEY:-}" ] || [ -z "${DEPLOY_KNOWN_HOSTS:-}" ]; then
  echo "::notice::Automatic deploy is not configured yet. See docs/guides/AUTOMATIC-DEPLOYMENT.md."
  exit 0
fi
install -m 700 -d ~/.ssh

# Accept the key as text or as one base64 line (base64 -w0), which survives copy and paste intact.
# Keys copied from a Windows terminal carry CR line endings, which OpenSSH cannot read.
key=$(printf '%s' "$DEPLOY_SSH_KEY" | tr -d '\r')
case "$key" in
  *"PRIVATE KEY"*) printf '%s\n' "$key" | sed -e 's/^[[:space:]]*//' -e 's/[[:space:]]*$//' ;;
  *) printf '%s' "$key" | tr -d ' \n\t' | base64 -d 2>/dev/null || true ;;
esac > ~/.ssh/deploy_key
chmod 600 ~/.ssh/deploy_key
if ! problem=$(ssh-keygen -y -P "" -f ~/.ssh/deploy_key 2>&1 >/dev/null); then
  # Describe the secret's shape without printing any of it.
  f=~/.ssh/deploy_key
  echo "Key file: $(wc -l < "$f") lines, $(wc -c < "$f") bytes"
  echo "First line is the BEGIN marker: $(head -n1 "$f" | grep -qx -- '-----BEGIN OPENSSH PRIVATE KEY-----' && echo yes || echo no)"
  echo "Last line is the END marker: $(tail -n1 "$f" | grep -qx -- '-----END OPENSSH PRIVATE KEY-----' && echo yes || echo no)"
  echo "ssh-keygen says: $(printf '%s' "$problem" | sed "s#$HOME#~#g")"
  echo "::error::DEPLOY_SSH_KEY is not a readable private key. See the lines above."
  exit 1
fi

# Pin the server's host key under exactly the name ssh will use. Only the key type and key are taken
# from the secret, so "ssh-ed25519 AAAA..." alone, or a line naming the host differently, both work.
port="${DEPLOY_PORT:-22}"
if [ "$port" = "22" ]; then known_name="$DEPLOY_HOST"; else known_name="[$DEPLOY_HOST]:$port"; fi
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" | awk -v name="$known_name" '$0 ~ /^[[:space:]]*$/ || $0 ~ /^#/ { next } { for (i = 1; i < NF; i++) if ($i ~ /^(ssh-|ecdsa-)/) { print name, $i, $(i + 1); break } }' > ~/.ssh/known_hosts
if [ ! -s ~/.ssh/known_hosts ]; then
  echo "::error::DEPLOY_KNOWN_HOSTS has no host key. Paste the output of: cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub"
  exit 1
fi

# The server's forced command runs only the deploy script; "<target> <sha>" is its sole input.
# Production sends the bare SHA, which every installed version of the server script reads as production.
case "$TARGET" in
  production) request=$SHA ;;
  staging) request="staging $SHA" ;;
  *) echo "::error::Unknown deploy target: $TARGET"; exit 2 ;;
esac
ssh -i ~/.ssh/deploy_key -p "$port" \
  -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o BatchMode=yes -o ServerAliveInterval=30 \
  "${DEPLOY_USER:-root}@$DEPLOY_HOST" "$request"
