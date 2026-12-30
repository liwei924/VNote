#!/usr/bin/env bash
# VNote 单机安装。首次创建私有配置，后续只读取，不覆盖密码。
set -euo pipefail
cd -- "$(dirname -- "$0")"
umask 077
for cmd in openssl curl; do command -v "$cmd" >/dev/null || { echo "缺少 $cmd" >&2; exit 1; }; done
if [[ ! -e .env ]]; then
  if docker volume inspect vnote_mysql-data >/dev/null 2>&1; then
    echo '已有数据卷且缺少 .env，请先找回原配置。' >&2
    exit 1
  fi
  tmp=$(mktemp .env.XXXXXX)
  for item in ROOT_PASSWORD DB_PASSWORD REDIS_PASSWORD MINIO_ROOT_PASSWORD OBJECT_PASSWORD; do
    secret=$(openssl rand -hex 32)
    printf 'VNOTE_%s=%s\n' "$item" "$secret" >> "$tmp"
  done
  cat >> "$tmp" <<'CONF'
VNOTE_PORT=8160
VNOTE_SECURE=false
VNOTE_SMTP_HOST=
VNOTE_SMTP_PORT=587
VNOTE_SMTP_USER=
VNOTE_SMTP_FROM=
VNOTE_SMTP_PASSWORD=
CONF
  ln "$tmp" .env
  unlink "$tmp"
  echo '已生成 .env，请妥善备份。'
fi
chmod 600 .env
if ! grep -Eq '^VNOTE_SMTP_HOST=.+' .env; then
  echo '未配置发信服务，新邮箱注册不可用。请填写 .env 后重新运行。'
fi
if [[ ${1:-} == --prepare ]]; then exit 0; fi
docker compose version
docker info >/dev/null
docker compose --env-file .env config --quiet
if [[ ${1:-} == --check ]]; then exit 0; fi
if [[ -e ../target/vnote-server-1.0.0.jar && -e SHA256SUMS ]]; then sha256sum -c SHA256SUMS; fi
docker compose --env-file .env up --build -d --wait --wait-timeout 300
endpoint=$(docker compose port app 8160)
curl -fsS --max-time 15 -H 'X-VNote: 1' "http://$endpoint/api/session" >/dev/null
echo "VNote 已启动 http://$endpoint/（仅服务器本机）。"
docker compose ps
