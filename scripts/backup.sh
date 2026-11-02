#!/usr/bin/env bash
# Dumps the database with rotation. Runs inside the mariadb image (it ships mariadb-dump).
#   backup.sh          one dump now
#   backup.sh --loop   dump now, then every BACKUP_INTERVAL_SEC (default 86400)
# Env: DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD(required) BACKUP_DIR KEEP_DAILY KEEP_WEEKLY
set -euo pipefail

DB_HOST=${DB_HOST:-db}
DB_PORT=${DB_PORT:-3306}
DB_NAME=${DB_NAME:-goals}
DB_USER=${DB_USER:-goals}
: "${DB_PASSWORD:?DB_PASSWORD is required}"
BACKUP_DIR=${BACKUP_DIR:-/backups}
KEEP_DAILY=${KEEP_DAILY:-14}
KEEP_WEEKLY=${KEEP_WEEKLY:-8}

backup_once() {
	umask 077 # dumps contain health data
	mkdir -p "$BACKUP_DIR/daily" "$BACKUP_DIR/weekly"
	local stamp part out
	stamp=$(date -u +%Y%m%d-%H%M%S)
	part="$BACKUP_DIR/daily/.goals-$stamp.sql.gz.part"
	out="$BACKUP_DIR/daily/goals-$stamp.sql.gz"

	# Consistent snapshot without locking tables (InnoDB); the password never appears in argv.
	MYSQL_PWD="$DB_PASSWORD" mariadb-dump -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" \
		--single-transaction --quick --routines --triggers --default-character-set=utf8mb4 \
		"$DB_NAME" | gzip -9 >"$part"

	# A truncated or empty dump must never replace a good backup.
	gzip -t "$part"
	if [ "$(wc -c <"$part")" -lt 2000 ]; then
		rm -f "$part"
		echo "backup too small, discarded" >&2
		return 1
	fi
	mv "$part" "$out"

	# Sunday's dump is also kept as the weekly one (date +%u: 7 = Sunday).
	if [ "$(date -u +%u)" = 7 ]; then cp "$out" "$BACKUP_DIR/weekly/goals-$stamp.sql.gz"; fi

	# Rotation by count, newest first.
	# shellcheck disable=SC2012
	{ ls -1t "$BACKUP_DIR"/daily/goals-*.sql.gz 2>/dev/null || true; } | tail -n +$((KEEP_DAILY + 1)) | xargs -r rm -f
	# shellcheck disable=SC2012
	{ ls -1t "$BACKUP_DIR"/weekly/goals-*.sql.gz 2>/dev/null || true; } | tail -n +$((KEEP_WEEKLY + 1)) | xargs -r rm -f
	echo "backup ok: $out ($(wc -c <"$out") bytes)"
}

if [ "${1:-}" = "--loop" ]; then
	while true; do
		backup_once || echo "backup failed, will retry next interval" >&2
		sleep "${BACKUP_INTERVAL_SEC:-86400}"
	done
else
	backup_once
fi
