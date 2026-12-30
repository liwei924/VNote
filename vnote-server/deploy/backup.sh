#!/usr/bin/env bash
# 在维护窗口暂停应用写入，以数据库快照和完整对象目录作为一组备份。
set -euo pipefail
cd -- "$(dirname -- "$0")"
umask 077
out=${1:-"$HOME/vnote-backups"}
mkdir -p "$out"
out=$(cd "$out" && pwd)
prefix="vnote-$(date -u +%Y%m%d-%H%M%S)"
stage=$(mktemp -d "$out/.staging-XXXXXX")
docker compose ps --status running --services | grep -qx app || { echo '应用未运行，不自动操作。' >&2; exit 1; }
docker compose stop app
trap 'docker compose start files app' EXIT
docker compose exec -T db sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" mysqldump -uvnote --single-transaction --no-tablespaces --set-gtid-purged=OFF --skip-lock-tables --max-allowed-packet=128M vnote' > "$stage/database.sql"
test -s "$stage/database.sql"
docker compose stop files
mkdir "$stage/objects"
docker compose cp files:/data/. "$stage/objects/"
docker compose start files app
trap - EXIT
mv "$stage" "$out/$prefix"
cd "$out/$prefix"
find database.sql objects -type f -print0 | sort -z | xargs -0 sha256sum > SHA256SUMS
echo "已完成备份 $out/$prefix，请另行加密备份部署目录中的 .env。"
