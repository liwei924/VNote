#!/usr/bin/env bash
# VNote 单机安装。首次创建私有配置，后续只读取，不覆盖密码。
set -euo pipefail
cd -- "$(dirname -- "$0")"
umask 077
for cmd in docker openssl curl sha256sum; do command -v "$cmd" >/dev/null || { echo "缺少 $cmd" >&2; exit 1; }; done
[[ $(uname -m) == x86_64 ]] || { echo '仅支持 Linux x86_64' >&2; exit 1; }
docker info >/dev/null
docker compose version
if [[ ! -e .env ]]; then
  volumes=$(docker volume ls -q)
  if grep -Eq '^vnote_(mysql-data|attachment-data)$' <<< "$volumes"; then
    echo '已有数据卷且缺少 .env，请先找回原配置。' >&2
    exit 1
  fi
  tmp=$(mktemp .env.XXXXXX)
  for item in ROOT_PASSWORD DB_PASSWORD REDIS_PASSWORD; do
    secret=$(openssl rand -hex 32)
    printf 'VNOTE_%s=%s\n' "$item" "$secret" >> "$tmp"
  done
  cat >> "$tmp" <<'CONF'
VNOTE_BIND=127.0.0.1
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
docker compose --env-file .env config --quiet
case "${1:-}" in
  --prepare) exit 0 ;;
  "") ;;
  *) echo '用法：bash install.sh [--prepare]' >&2; exit 2 ;;
esac
# 整包已包含镜像和初始化脚本，全程不访问在线仓库。
sha256sum -c SHA256SUMS
docker load -i images.tar
for image in vnote-offline/mysql:8.4 vnote-offline/redis:7.4-alpine vnote-offline/server:1.0.0; do
  [[ $(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image") == linux/amd64 ]]
done
docker compose --env-file .env up -d --pull never --no-build --wait --wait-timeout 300
docker compose ps
endpoint=$(docker compose port app 8160)
curl --noproxy '*' --max-time 15 -fsS -H 'X-VNote: 1' "http://$endpoint/api/session" >/dev/null
echo "VNote 已启动 http://$endpoint/"
