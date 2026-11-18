# Deploying on TrueNAS SCALE (24.10+)

The app, MariaDB, the backup job and Tailscale run as one Custom App. Access is private: only devices
on your tailnet reach `https://goals.<tailnet>.ts.net`, and Tailscale provides the HTTPS certificate
the PWA needs. Nothing is exposed to the internet.

> Verified locally: the image build, the app + MariaDB stack, startup migrations, CSRF/origin handling,
> backup, rotation and restore. **Not verifiable without your NAS** (check these on first deploy): Custom
> App YAML accepting a locally built image (`pull_policy: never`), `midclt call -job app.redeploy`, the
> `568:568` MariaDB user with your dataset permissions, and Tailscale HTTPS via `serve.json`.

## 1. Prerequisites

- Tailscale admin console > DNS: enable **MagicDNS** and **HTTPS Certificates**.
- Create an auth key (Settings > Keys > Generate, reusable, no expiry preferred). Tag it if you use ACLs.
- A pool for app data, called `POOL` below.

## 2. Datasets and permissions

Create one dataset `POOL/apps/goals` with these folders, owned by the TrueNAS `apps` user (UID/GID 568):

```
/mnt/POOL/apps/goals/src        git clone of this repo
/mnt/POOL/apps/goals/mariadb    database files
/mnt/POOL/apps/goals/backups    dumps (daily/ and weekly/)
/mnt/POOL/apps/goals/tailscale  Tailscale node state
```

```sh
mkdir -p /mnt/POOL/apps/goals/{src,mariadb,backups,tailscale}
git clone <your-repo-url> /mnt/POOL/apps/goals/src
chown -R 568:568 /mnt/POOL/apps/goals/{mariadb,backups,tailscale}
```

## 3. Secrets

```sh
openssl rand -base64 32     # ENCRYPTION_KEY  (encrypts integration tokens; back it up!)
openssl rand -base64 24     # DB password
```

Losing `ENCRYPTION_KEY` does not lose goals or measurements, but stored Todoist tokens become unreadable
and must be entered again.

## 4. Build the image on the NAS

```sh
cd /mnt/POOL/apps/goals/src
scripts/deploy-truenas.sh      # first run builds goals-app:<sha> and goals-app:current
```

The first run ends with a note that it could not redeploy: that is expected until the app exists.
The build needs internet (Paraglide fetches its message plugins from jsDelivr).

## 5. Create the app

Apps > Discover Apps > Custom App > **Install via YAML**. Paste `deploy/truenas/compose.yaml` and replace
`POOL`, `YOURTAILNET` (e.g. `tail1234.ts.net`, so `ORIGIN` is exactly the URL you will open) and every
`CHANGE_ME_*`. Name the app `goals`.

Open `https://goals.<tailnet>.ts.net` from a device on your tailnet, **register your account**, then edit
the app and set `REGISTRATION_ENABLED: 'false'`. Install the PWA from the browser menu (Android Chrome,
macOS Chrome/Edge or Safari "Add to Dock").

## 6. Backups

The `backup` service writes a gzip dump every 24 h to `.../backups/daily` (14 kept) and Sunday's copy to
`.../weekly` (8 kept). Dumps contain health data: files are mode 0600.

- Add a TrueNAS **Periodic Snapshot Task** (and ideally replication) for `POOL/apps/goals/backups`.
  Snapshot the backups, not the live `mariadb` folder: a snapshot of running database files is not
  guaranteed consistent.
- Restore (replaces the data):
  ```sh
  docker run --rm -it --network <app-network> -v /mnt/POOL/apps/goals/backups:/backups:ro \
    -v /mnt/POOL/apps/goals/src/scripts:/scripts:ro -e DB_HOST=mariadb -e DB_PASSWORD=... \
    mariadb:11.4 /scripts/restore.sh /backups/daily/goals-YYYYMMDD-HHMMSS.sql.gz
  ```
  (`docker network ls` shows the app's network.) The app also has Settings > Export (JSON) for a
  readable copy of your data.

## 7. Updating and rolling back

```sh
cd /mnt/POOL/apps/goals/src
scripts/deploy-truenas.sh                 # git pull, build, redeploy; migrations run at startup
ROLLBACK=1 scripts/deploy-truenas.sh      # back to the previous image
```

Migrations only move forward, so after a rollback past a schema change restore a backup taken before it.

## 8. Google Calendar (optional)

The app can write phase deadlines into a calendar it creates in your Google account (scope
`calendar.app.created`: only calendars the app creates, never your other calendars). Google only sees
your browser being redirected back, so this works behind Tailscale; the server only makes outbound calls.

1. [Google Cloud Console](https://console.cloud.google.com/): create a project (e.g. "Goals").
2. APIs & Services > Library: enable **Google Calendar API**.
3. Google Auth Platform (OAuth consent screen): External, app name and your email. Under Data access add
   the scope `https://www.googleapis.com/auth/calendar.app.created`. Under Audience add your Google
   account as a test user, then **Publish app** (In production). In "Testing" Google expires the refresh
   token after 7 days and you would have to reconnect every week. An unverified app shows a warning on the
   consent screen; for your own account choose Advanced > continue.
4. Clients > Create client > **Web application**. Authorized redirect URI:
   `https://goals.<tailnet>.ts.net/integrations/oauth/google-calendar/callback` (your `ORIGIN` + that path;
   for local development `http://localhost:5173/integrations/oauth/google-calendar/callback`).
5. Put the client ID and secret in the app's environment (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`) and
   redeploy.
6. In the app: Integrations > Google Calendar > Connect account. The first sync creates the "Goals"
   calendar and its events; later syncs (every 30 min, or "Sync now") update, mark done (✓) or remove them.

Removing the integration in the app does not delete the calendar in Google; delete it there if you want.

## Troubleshooting

- **403 "Cross-site POST form submissions are forbidden"**: `ORIGIN` differs from the URL in the browser
  (scheme, host or port). It must match exactly.
- **Signed out immediately / login loops**: the sign-in cookie is `Secure` when `ORIGIN` is https. Open
  the https URL, not an http one.
- **App unhealthy**: Apps > goals > Logs. Usual causes: wrong `DATABASE_URL` password, dataset not owned
  by 568, missing `ENCRYPTION_KEY`.
- **Tailscale does not come up**: check the auth key and that HTTPS certificates are enabled for the
  tailnet; `docker logs` of the tailscale container shows the reason.
- Brute-force protection counts attempts per client address. If you see everything as `unknown` or one
  shared address, add `ADDRESS_HEADER: X-Forwarded-For` to the app environment.
