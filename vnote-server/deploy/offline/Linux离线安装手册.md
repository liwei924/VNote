# VNote 微记 1.0.0 · Linux x86_64 离线安装手册

适用于 `vnote-server-1.0.0-linux-amd64-offline.tar.gz`。整包内含应用和 Java 17、MySQL 8.4、Redis 7.4、初始化 SQL、Compose 配置及备份脚本。附件使用 Docker 本地卷。无需 MinIO、旧版补丁、Maven 或在线拉取镜像。

**已有服务正常运行的机器无需重装。** 在原 deploy 目录使用第 4 至 6 节。新装请选择空目录和没有同名 VNote 项目、数据卷的主机。不要直接覆盖原配置。以下命令以 root 执行。

## 1. 准备环境

虚拟机应已装好 Docker Engine 和 Compose v2 插件（建议使用已验证过的 v2.27.0 或兼容版本）。整包不含 Docker 安装程序。离线主机请事先准备对应发行版的软件包。建议为解压、镜像导入和初始数据留出至少 6 GB 可用空间，后续按附件量扩容。

```bash
uname -m
docker info --format '{{.DockerRootDir}}'
docker compose version
command -v bash curl openssl sha256sum tar gzip
df -h /opt "$(docker info --format '{{.DockerRootDir}}')"
docker volume ls --filter name=vnote
docker compose ls
```

应显示 x86_64。若已有 vnote 项目或数据卷，请先查明原部署位置和备份状态。相同 Compose 项目名会复用已有卷。

## 2. 上传及配置

把发布目录的离线整包和 SHA256SUMS 一起上传到 /root。先校验再解压。每一段命令都要成功后再继续。

```bash
cd /root
grep '  vnote-server-1.0.0-linux-amd64-offline.tar.gz$' SHA256SUMS | sha256sum -c -
```

校验结果为 OK 后执行。mkdir 若提示目录已存在，请停下检查。

```bash
mkdir -m 700 /opt/vnote && tar -xzf /root/vnote-server-1.0.0-linux-amd64-offline.tar.gz -C /opt/vnote
cd /opt/vnote/vnote-server/deploy
sha256sum -c SHA256SUMS && bash install.sh --prepare
vi .env
```

首次准备会生成权限为 600 的 .env，不启动容器。保留随机密码，另行加密备份。已有数据库初始化后，单改 .env 不会同步修改库内密码。

| 参数 | 填写方式 |
|---|---|
| VNOTE_ROOT_PASSWORD、VNOTE_DB_PASSWORD、VNOTE_REDIS_PASSWORD | 分别用于 MySQL 管理员、应用账号和 Redis，保留生成值 |
| VNOTE_BIND | 默认 127.0.0.1。可信局域网直连填虚拟机实际固定 IPv4，例如 192.168.56.10 |
| VNOTE_PORT | 默认 8160，冲突时换未占用端口 |
| VNOTE_SECURE | HTTP 或 SSH 转发使用 false。配置 HTTPS 反向代理并确认通过 HTTPS 访问后用 true |
| VNOTE_SMTP_HOST、VNOTE_SMTP_PORT | 邮件服务器主机名和支持 STARTTLS 的端口，通常为 587 |
| VNOTE_SMTP_USER、VNOTE_SMTP_FROM | SMTP 登录账号和获准发信的邮箱地址 |
| VNOTE_SMTP_PASSWORD | 邮件服务授权码，含特殊字符时按 Compose 的 .env 规则用单引号包裹 |

离线安装不依赖镜像仓库。邮箱注册仍需可达的 SMTP 和可信证书，可使用内网邮件中继。发信未配置时，已有账号可登录，新用户无法获取验证码。验证码有效期 5 分钟。不要将 .env、备份或含密码的截图上传到 GitHub。

## 3. 启动和验收

```bash
cd /opt/vnote/vnote-server/deploy
bash install.sh
docker compose ps
endpoint=$(docker compose port app 8160)
curl --noproxy '*' -i -H 'X-VNote: 1' "http://$endpoint/api/session"
```

安装脚本校验文件、导入三个本地镜像，禁用拉取和构建，最多等待 300 秒。db、redis、app 均应为 healthy，接口应返回 HTTP 200。首次初始化只在空 MySQL 卷执行三份 SQL。无需单独再导入。

## 4. Windows 客户端连接

- 使用默认回环绑定时，在 Windows PowerShell 中执行下方命令，替换 SSH 用户和虚拟机地址，保持窗口打开。客户端填 `http://127.0.0.1:8160`。
- 可信内网直连时设置 VNOTE_BIND 为虚拟机内网 IP，限制仅可信设备访问。客户端填写例如 `http://192.168.56.10:8160`。HTTP 为明文，跨不可信网络请使用 SSH 或 HTTPS。不要开放 3306、6379。
- 旧版磁盘补丁的 compose.yaml 若写死 127.0.0.1，VNOTE_BIND 不生效，可沿用 SSH 转发。已可直连的旧部署保持原样。

```powershell
ssh -N -o ExitOnForwardFailure=yes -L 127.0.0.1:8160:127.0.0.1:8160 user@192.168.56.10
```

从「账号设置」设置服务器根地址，不带 /api。登录后创建一条测试待办并上传附件，确认同步中心显示已同步，再用另一台设备登录同一账号检查内容。

## 5. 日常维护与排错

以下命令在实际部署的 deploy 目录运行。更改端口或 SMTP 后用 up 重新创建应用容器，单纯 restart 不会读取新环境。

```bash
docker compose config --quiet
docker compose up -d --no-deps --pull never --no-build --wait app
docker compose ps
docker compose logs --tail=100 app db redis
```

- 提示访问 registry 或 unauthorized 时核对当前目录。整包执行 `docker compose config --images` 应只出现三个 vnote-offline 镜像。缺少镜像时运行 `docker load -i images.tar`。
- db 启动失败时查磁盘、SQL 文件权限和原 .env，保留卷排查。不要执行 `docker compose down -v`。
- 客户端超时先确认本机接口返回 200，再检查端口映射、虚拟机网络及防火墙。Windows 可执行 `Test-NetConnection 192.168.56.10 -Port 8160`。
- 发信失败检查 DNS、服务器时间、STARTTLS、发件人及授权码。分享日志前先脱敏。

## 6. 备份与恢复

备份期间应用短暂停止写入。确认目标盘空间充足，把生成目录与 .env 分开加密保存到其他设备。

```bash
bash backup.sh /srv/vnote-backups
docker compose ps
```

恢复只在**隔离的新虚拟机和空卷**进行。按第 2 节解压后放回备份的 .env，核对绑定 IP。运行第 3 节初始化，再执行以下命令。替换备份路径，校验失败立即停止。导入会覆盖目标库的表。

```bash
set -e
backup=/srv/vnote-backups/vnote-实际时间戳
(cd "$backup" && sha256sum -c SHA256SUMS)
docker compose stop app
docker compose exec -T db sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -uvnote --max-allowed-packet=128M vnote' < "$backup/database.sql"
docker compose cp "$backup/files/." app:/var/lib/vnote/
docker compose run --rm --no-deps --pull never --user 0 --entrypoint chown app -R 10001:10001 /var/lib/vnote
docker compose up -d --pull never --no-build --wait
docker compose ps
```

核对登录、记录条数、附件下载和同步结果后再安排切换。恢复失败保留旧环境和备份，检查日志后在隔离环境重试。
