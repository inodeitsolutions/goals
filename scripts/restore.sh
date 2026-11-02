#!/usr/bin/env bash
# Restores a dump produced by backup.sh into the running database (replaces existing tables).
#   restore.sh /backups/daily/goals-20261102-030000.sql.gz
# Env: DB_HOST DB_PORT DB_NAME DB_USER DB_PASSWORD(required)
set -euo pipefail
file=${1:?usage: restore.sh <dump.sql.gz>}
DB_HOST=${DB_HOST:-db}
DB_PORT=${DB_PORT:-3306}
DB_NAME=${DB_NAME:-goals}
DB_USER=${DB_USER:-goals}
: "${DB_PASSWORD:?DB_PASSWORD is required}"

gzip -t "$file"
echo "This REPLACES the data in database '$DB_NAME' on $DB_HOST with $file."
read -r -p "Type the database name to continue: " answer
[ "$answer" = "$DB_NAME" ] || { echo "aborted"; exit 1; }
gunzip -c "$file" | MYSQL_PWD="$DB_PASSWORD" mariadb -h "$DB_HOST" -P "$DB_PORT" -u "$DB_USER" "$DB_NAME"
echo "restored"
