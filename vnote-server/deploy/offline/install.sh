#!/usr/bin/env bash
# 从已有磁盘版 deploy 目录安装，保留 .env、数据库和附件卷。
set -euo pipefail
cd -- "$(dirname -- "$0")/.."
test -f .env && test -f compose.yaml && test -f 03-domain.sql || {
  echo '请在原来的 deploy 目录解压本包，保留原 .env 和 SQL 文件。' >&2
  exit 1
}
[[ $(uname -m) == x86_64 ]] || { echo '仅支持 Linux x86_64。' >&2; exit 1; }
docker info >/dev/null
docker compose version
if ! cmp -s compose.yaml vnote-offline/compose.yaml && ! cmp -s compose.yaml vnote-offline/disk-original.yaml; then
  echo '当前 compose.yaml 不是原版磁盘补丁，已停止以免覆盖自定义配置。' >&2
  exit 1
fi
(cd vnote-offline && sha256sum -c SHA256SUMS)
docker compose --env-file .env -f vnote-offline/compose.yaml --project-directory "$PWD" config --quiet
docker load -i vnote-offline/images.tar
for image in vnote-offline/mysql:8.4 vnote-offline/redis:7.4-alpine vnote-offline/server:1.0.0; do
  test "$(docker image inspect --format '{{.Os}}/{{.Architecture}}' "$image")" = linux/amd64
done
if ! cmp -s compose.yaml vnote-offline/compose.yaml; then
  cp -pn compose.yaml compose.yaml.before-offline
  cp vnote-offline/compose.yaml compose.yaml
fi
docker compose --env-file .env up -d --pull never --no-build --wait --wait-timeout 300
docker compose ps
endpoint=$(docker compose port app 8160)
curl --noproxy '*' --max-time 15 -fsS -H 'X-VNote: 1' "http://$endpoint/api/session" >/dev/null
echo "VNote 已启动，虚拟机本机入口 http://$endpoint/"
