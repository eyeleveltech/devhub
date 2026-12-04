# Automatic deployment

After a push to `main`, the `CI` workflow checks the code. When every check passes, the `Deploy` workflow connects to the production server over SSH and deploys that exact commit. Nothing is deployed when a check fails.

On the server, `/usr/local/bin/devhub-deploy` then:

1. Confirms the commit is on `main`, then waits if another deploy is running.
2. Saves a consistent database copy to `dev-hub/data/backups/pre-deploy-<time>.sqlite`. It keeps the newest 10 copies.
3. Fast-forwards `/var/www/devhub` to the commit. It refuses if the server has local changes.
4. Rebuilds the container and waits for the health check. The deploy fails if the app does not become healthy within 5 minutes.
5. Removes unused old images.

The GitHub key can run only that script. The script is a copy installed outside the repository, so a pushed commit cannot change what runs on the server. After the script itself changes in Git, reinstall it (step 1).

To redeploy without a new commit, open GitHub → Actions → Deploy → Run workflow.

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

## Restoring a pre-deploy backup

Stop the app, keep the current files aside, then put the backup in place as the database:

```sh
cd /var/www/devhub && docker compose stop devhub
mkdir -p dev-hub/data/replaced && mv dev-hub/data/dev-hub.sqlite* dev-hub/data/replaced/
cp dev-hub/data/backups/pre-deploy-<time>.sqlite dev-hub/data/dev-hub.sqlite
chown 1000:1000 dev-hub/data/dev-hub.sqlite
docker compose up -d
```

To revoke automatic deploys, delete the `devhub-github-deploy` line from `/root/.ssh/authorized_keys`.
