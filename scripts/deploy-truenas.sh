#!/usr/bin/env bash
# Builds the app image on the TrueNAS host from the checked-out repo and redeploys the app.
#   scripts/deploy-truenas.sh              pull, build goals-app:<sha> + :current, redeploy
#   ROLLBACK=1 scripts/deploy-truenas.sh   point :current back at the previous image, redeploy
# Run it in a TrueNAS shell (System > Shell) or over SSH, from the repo clone on the apps dataset.
# Env: APP_NAME (default "goals", the name you gave the Custom App)
set -euo pipefail
cd "$(dirname "$0")/.."
APP_NAME=${APP_NAME:-goals}

redeploy() {
	if command -v midclt >/dev/null 2>&1 && midclt call -job app.redeploy "$APP_NAME" >/dev/null 2>&1; then
		echo "redeployed $APP_NAME"
	else
		echo "Could not redeploy automatically. In the UI: Apps > $APP_NAME > Restart (or Edit > Save)."
	fi
}

if [ "${ROLLBACK:-}" = "1" ]; then
	docker image inspect goals-app:previous >/dev/null 2>&1 || { echo "no previous image to roll back to" >&2; exit 1; }
	docker tag goals-app:previous goals-app:current
	redeploy
	exit 0
fi

git pull --ff-only
sha=$(git rev-parse --short HEAD)

# Keep the running image as :previous so a bad deploy can be undone.
if docker image inspect goals-app:current >/dev/null 2>&1; then docker tag goals-app:current goals-app:previous; fi

docker build -t "goals-app:$sha" -t goals-app:current .
echo "built goals-app:$sha"
redeploy

# Give the app time to run migrations and report health.
for _ in $(seq 1 30); do
	sleep 2
	status=$(docker ps --filter ancestor=goals-app:current --format '{{.Names}} {{.Status}}' | head -1 || true)
	case "$status" in *'(healthy)'*) echo "$status"; exit 0 ;; esac
done
echo "app did not report healthy yet: check the logs (Apps > $APP_NAME > Logs)" >&2
exit 1
