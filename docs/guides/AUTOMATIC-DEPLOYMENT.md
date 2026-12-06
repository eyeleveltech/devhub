# Automatic deployment

After a push to `main`, the `CI` workflow checks the code. When every check passes, the `Deploy` workflow:

1. deploys that exact commit to **staging** (`/var/www/devhub-staging`, its own test data), then
2. waits for a reviewer to approve the `production` environment in GitHub, and
3. deploys the same commit to **production** (`/var/www/devhub`).

Nothing is deployed when a check fails, and production never receives a commit that staging did not deploy first. To approve, open the waiting run under GitHub → Actions → Deploy → **Review deployments** → tick `production` → **Approve and deploy**. A newer version that reaches the approval step cancels an older one still waiting, so you only ever approve the latest version. To skip a version, reject it or leave it; the next push replaces it. A production deploy that has already started is never interrupted.

On the server, `/usr/local/bin/devhub-deploy` then, for the chosen checkout:

1. Confirms the commit is on `main`, then waits if another deploy is running.
2. Saves a consistent database copy to `backups/pre-deploy-<time>.sqlite` in that checkout's data directory. It keeps the newest 10 copies.
3. Fast-forwards the checkout to the commit. It refuses if the checkout has local changes.
4. Rebuilds the container and waits for the health check. The deploy fails if the app does not become healthy within 5 minutes.
5. Removes unused old images.

The GitHub key can run only that script. The script is a copy installed outside the repository, so a pushed commit cannot change what runs on the server. After the script itself changes in Git, reinstall it (step 1).

To redeploy without a new commit, open GitHub → Actions → Deploy → Run workflow. It goes through staging and approval the same way.

## One-time setup

Run these on the server as root. You need Docker Compose 2.17 or later; check with `docker compose version`.

**1. Install the deploy script**

```sh
cd /var/www/devhub && git pull
install -m 755 deploy/devhub-deploy.sh /usr/local/bin/devhub-deploy
```

**2. Create the deploy key and restrict it to that script**

```sh
ssh-keygen -t ed25519 -N "" -C devhub-github-deploy -f /root/devhub-deploy-key
mkdir -p /root/.ssh && chmod 700 /root/.ssh
echo "command=\"/usr/local/bin/devhub-deploy\",restrict $(cat /root/devhub-deploy-key.pub)" >> /root/.ssh/authorized_keys
chmod 600 /root/.ssh/authorized_keys
```

**3. Print the values for GitHub**

```sh
base64 -w0 /root/devhub-deploy-key; echo
cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub
```

The first command prints the private key as one long line, which copies without damage. The second prints the server's identity; GitHub uses it to refuse an impostor server.

**4. Add the GitHub secrets**

Go to the repository → Settings → Secrets and variables → Actions → New repository secret.

| Secret | Value |
| --- | --- |
| `DEPLOY_HOST` | The server IP |
| `DEPLOY_USER` | `root` |
| `DEPLOY_SSH_KEY` | The long line from the first command (the plain key text also works) |
| `DEPLOY_KNOWN_HOSTS` | The `ssh-ed25519 AAAA...` line from the second command |
| `DEPLOY_PORT` | Only if SSH does not use port 22 |

The workflow pins that host key to `DEPLOY_HOST` (and `DEPLOY_PORT`) itself, so the line needs no host name.

**5. Remove the private key from the server**

GitHub now holds the private key, so delete the server's copy:

```sh
shred -u /root/devhub-deploy-key
```

**6. Test it**

Open GitHub → Actions → Deploy → Run workflow. The log shows the backup, the update and "deployed <commit>".

Until the secrets exist, the Deploy workflow finishes with the notice "Automatic deploy is not configured yet" and changes nothing.

## Staging and approval setup

Staging is a second copy of Dev Hub on the same server, with its own address, sign-in app and test data. Until the repository variable `STAGING_ENABLED` is `true`, the workflow skips staging and goes straight to the production approval.

**1. Address.** Add a DNS `A` record for `staging-devhub.theeyelevelstudio.com` pointing to the server IP.

**2. Sign-in app.** GitHub allows one callback address per OAuth App, so create a second one (GitHub → Settings → Developer settings → OAuth Apps) with:

- Homepage URL: `https://staging-devhub.theeyelevelstudio.com`
- Callback URL: `https://staging-devhub.theeyelevelstudio.com/api/auth/callback`

**3. Server checkout.** On the server as root:

```sh
git clone https://github.com/eyeleveltech/devhub.git /var/www/devhub-staging
cd /var/www/devhub-staging
cat > .env <<'ENV'
COMPOSE_PROJECT_NAME=devhub-staging
DEV_HUB_CONTAINER_NAME=devhub-staging
DEV_HUB_PORT=3106
DEV_HUB_ALLOWED_HOSTS=staging-devhub.theeyelevelstudio.com
DEV_HUB_DATA_DIR=./apps/web/data
ENV
nano apps/web/.env.local    # the staging app's GITHUB_CLIENT_ID and GITHUB_CLIENT_SECRET, and
                            # DEV_HUB_APP_ORIGIN=https://staging-devhub.theeyelevelstudio.com
chmod 600 apps/web/.env.local
install -m 755 deploy/devhub-deploy.sh /usr/local/bin/devhub-deploy
docker compose up -d --build --wait
```

Both files are ignored by Git. Staging listens only on `127.0.0.1:3106` and keeps its database in `/var/www/devhub-staging/apps/web/data`, separate from production.

**4. HTTPS.** The server uses Apache. `ProxyPreserveHost On` is required: without it the app sees `127.0.0.1` instead of the staging address and rejects the request as an unknown host.

```sh
cat > /etc/apache2/sites-available/staging-devhub.conf <<'CONF'
<VirtualHost *:80>
    ServerName staging-devhub.theeyelevelstudio.com

    ProxyPreserveHost On
    ProxyPass        / http://127.0.0.1:3106/
    ProxyPassReverse / http://127.0.0.1:3106/
    RequestHeader set X-Forwarded-Proto expr=%{REQUEST_SCHEME}

    ErrorLog  ${APACHE_LOG_DIR}/staging-devhub-error.log
    CustomLog ${APACHE_LOG_DIR}/staging-devhub-access.log combined
</VirtualHost>
CONF
a2enmod proxy proxy_http headers
a2ensite staging-devhub
apache2ctl configtest && systemctl reload apache2
certbot --apache -d staging-devhub.theeyelevelstudio.com
```

Check it with `curl https://staging-devhub.theeyelevelstudio.com/api/health`.

**5. Staging Lead.** Staging has its own accounts:

```sh
cd /var/www/devhub-staging
docker compose exec -u node devhub node --import tsx scripts/provision-lead.ts --login <your-github-username>
```

**6. GitHub settings.**

- Settings → Environments → `production` → **Required reviewers**: add the people who approve releases.
- Settings → Secrets and variables → Actions → **Variables**: add `STAGING_ENABLED` = `true` and `STAGING_URL` = `https://staging-devhub.theeyelevelstudio.com`.

The same deploy key and secrets serve both checkouts.

## Daily and manual backups

The running app also backs itself up, with no cron job to set up:

- **Daily:** `backups/daily-<YYYY-MM-DD>.sqlite`, taken about 30 seconds after the app starts and then at the first hourly check after midnight (India time). The newest 14 are kept.
- **Manual:** `backups/manual-<time>.sqlite`, from **Settings → Automatic backups → Back up now** (Lead only). The newest 10 are kept.

Each copy is a single, self-contained SQLite file that is checked for integrity before it counts. Settings shows the latest copies and warns if the last one failed or is more than 36 hours old. To turn daily backups off on one server, set `DEV_HUB_DAILY_BACKUPS=0` in its `.env.local`.

Agent keys are kept apart, in `agent-keys.sqlite` in the same data directory, and are never part of a backup: restoring a backup cannot bring back a key that was revoked. Leave that file in place when restoring. See [CONNECT-AN-AGENT.md](CONNECT-AN-AGENT.md).

These copies sit on the same disk as the database. For protection against losing the server, also copy `backups/` to another machine now and then, or download **Settings → Download workspace backup**.

## Restoring a backup

Any of the backup files (`pre-deploy-*`, `daily-*` or `manual-*`) restores the same way. Stop the app, keep the current files aside, then put the backup in place as the database:

```sh
cd /var/www/devhub && docker compose stop devhub
mkdir -p dev-hub/data/replaced && mv dev-hub/data/dev-hub.sqlite* dev-hub/data/replaced/
cp dev-hub/data/backups/<backup file>.sqlite dev-hub/data/dev-hub.sqlite
chown 1000:1000 dev-hub/data/dev-hub.sqlite
docker compose up -d
```

For a staging backup, use the same steps in `/var/www/devhub-staging` with `apps/web/data` in place of `dev-hub/data`.

To revoke automatic deploys, delete the `devhub-github-deploy` line from `/root/.ssh/authorized_keys`.
