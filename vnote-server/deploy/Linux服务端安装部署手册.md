# VNote 微记 1.0.0｜Linux 虚拟机服务端

## 一、适用环境

本手册面向单台全新 Linux 虚拟机。使用 **vnote-server-1.0.0-linux.tar.gz**，不依赖 Windows 端源码。推荐 2 核、4 GB 内存、30 GB 起步磁盘。请预留图片、附件、备份及镜像增长空间。

安装包自带 Java 17 服务端 JAR、建表脚本和 Docker Compose 配置。首次运行需从镜像仓库下载 Java 运行时、MySQL 8.4、Redis 7.4、MinIO 和初始化工具。SQL 按 MySQL 5.7 语法设计，本次真实数据库验证版本为 8.4.4。

**验收边界**　已在隔离环境用真实 JAR、MySQL、Redis、本地 SMTP 接收器、MinIO SDK 和 S3 兼容测试服务验证主流程。Linux Compose 配置已做结构检查，尚未在目标虚拟机完成容器和真实 MinIO 启停验收。首次部署请用测试账号完成功能验收。

## 二、准备环境

1. 在 Ubuntu 上按 [Docker 官方说明](https://docs.docker.com/engine/install/ubuntu/) 安装 Engine、Buildx 和 Compose 插件，其他发行版按对应官方说明操作。需要支持 up --wait 的 Compose v2。以下命令假设当前用户具备 Docker 操作权限。
2. 确保服务器可访问镜像仓库与 SMTP 出站端口。虚拟机端口 8160 默认只绑定回环地址。无需对外开放数据库、Redis 和对象存储端口。
3. 在 Windows PowerShell 上传，替换示例用户名和 IP。首次 SSH 连接核对主机指纹。

```powershell
Set-Location .\VNote-1.0.0
Get-FileHash .\vnote-server-1.0.0-linux.tar.gz
scp .\vnote-server-1.0.0-linux.tar.gz vnote@192.168.56.10:~/
ssh vnote@192.168.56.10
```

在 Linux 核对 SHA256 与 Windows 一致。使用空目录，不要直接覆盖已有部署。

```bash
docker version
docker compose version
command -v openssl curl
sha256sum ~/vnote-server-1.0.0-linux.tar.gz
mkdir -p ~/apps/vnote-1.0.0
cd ~/apps/vnote-1.0.0
tar -xzf ~/vnote-server-1.0.0-linux.tar.gz
cd vnote-server/deploy
```

## 三、初始化与启动

只体验网页和本机账号可直接执行 `bash install.sh`。如需注册邮箱账号，先生成配置，再填写发信服务。

```bash
bash install.sh --prepare
nano .env
```

| 配置项 | 作用 |
|---|---|
| VNOTE_PORT | 宿主机回环端口，默认 8160 |
| VNOTE_SECURE | SSH 本地 HTTP 隧道填 false，HTTPS 入口填 true |
| VNOTE_SMTP_HOST / VNOTE_SMTP_PORT | 支持 STARTTLS 的邮件服务器，默认端口 587 |
| VNOTE_SMTP_USER / VNOTE_SMTP_PASSWORD | 发信账号和 SMTP 授权码，含美元符的值用单引号包围 |
| VNOTE_SMTP_FROM | 已授权发件地址，留空时采用发信账号 |

其余五份随机凭据由脚本生成。请加密保管 .env，不要发到聊天、工单或源码仓库。再次执行脚本不会覆盖已有 .env。已有数据卷但原配置丢失时，找回原密码后再继续。

```bash
bash install.sh --check
bash install.sh
```

脚本校验运行包中的 JAR，并在空卷顺序执行 baseline.sql、02-business.sql、03-domain.sql，配置私有对象桶和应用访问账号，启动服务并检查会话接口。镜像仓库受限时可在 .env 中指定可用且经审核的 VNOTE_MINIO_IMAGE、VNOTE_MC_IMAGE。使用版本参考 [MinIO 发布页](https://github.com/minio/minio/releases/tag/RELEASE.2025-09-07T16-13-09Z) 和 [mc 发布页](https://github.com/minio/mc/releases/tag/RELEASE.2025-08-13T08-35-41Z)。部署前请实际核验镜像、漏洞修复和内部供应链要求。

## 四、连接 Windows 客户端

**个人电脑推荐 SSH 隧道。** 在 Windows 启动 PowerShell，保持窗口开启。

```powershell
ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -L 127.0.0.1:8160:127.0.0.1:8160 vnote@192.168.56.10
```

客户端服务器地址填写 `http://127.0.0.1:8160`。若 NAT 已映射虚拟机 22 到本机 2222，则增加 `-p 2222` 并使用 vnote@127.0.0.1。若本机 8160 被占用，修改第一个 8160 及客户端地址。

**长期使用可选 HTTPS。** 将已有可信域名的反向代理部署在同一虚拟机，代理域名根路径到 127.0.0.1:8160，允许至少 16 MiB 请求。以下为 Caddy 站点示例，替换域名。证书条件见 [Caddy 官方说明](https://caddyserver.com/docs/automatic-https)。

```caddyfile
notes.example.com {
    reverse_proxy 127.0.0.1:8160
}
```

配置 VNOTE_SECURE=true 后重新执行 bash install.sh。客户端填写 https://notes.example.com 。避免直接使用裸 IP 的明文 HTTP。注册入口默认对所有能访问系统且可接收验证码的人开放，个人使用建议限制到可信网段。

## 五、验收与日常维护

```bash
docker compose ps -a
docker compose logs --tail 80 app file-init
curl -fsS -H 'X-VNote: 1' http://127.0.0.1:8160/api/session
docker compose exec -T db sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -uvnote vnote -e "SHOW TABLES"'
```

- app、db、redis、files 应运行，file-init 完成后退出码为 0。会话接口在未登录时返回 email 为空的 JSON。数据库共九张表。
- 使用测试邮箱注册，新建待办和带图片、普通附件的笔记。确认同步完成后在另一设备登录检查内容和附件。再从「同步中心」撤销另一设备，确认其不能继续同步。
- 重启服务后测试已有账号登录、数据保留与附件下载。配置变化后执行 bash install.sh，停止使用 docker compose stop。不要使用 down -v。
- 如出现启动失败，先查 file-init、db、app 日志。验证码失败检查 STARTTLS 和授权码。附件异常检查对象库及访问账号。出现冲突时先导出资料，再选取保留版本。
- Redis 管理验证码和限流，在线设备由单实例进程管理。重启应用后需要重新登录。当前方案不支持多实例无缝切换。

## 六、备份和恢复

在维护窗口从 deploy 目录运行。备份期间应用与对象库短暂停机，建议由运维调度每日执行并把备份加密转移到另一台机器。脚本未配置自动任务。

```bash
bash backup.sh "$HOME/vnote-backups"
```

每份备份包含 database.sql、objects 和 SHA256SUMS。另行备份 .env 与同版本运行包。恢复时使用**隔离的全新主机和空卷**，保持相同 MinIO 镜像及存储布局。先将同版本运行包解压，把原 .env 放回 deploy，切换到该目录。下面的 SQL 导入会重建表，切勿在现用库执行。

```bash
set -e
backup=/path/to/vnote-backups/vnote-YYYYMMDD-HHMMSS
(cd "$backup" && sha256sum -c SHA256SUMS)
docker compose up -d --wait db
docker compose create files
docker compose cp "$backup/objects/." files:/data/
docker compose exec -T db sh -ec 'MYSQL_PWD="$MYSQL_PASSWORD" mysql -uvnote --max-allowed-packet=128M vnote' < "$backup/database.sql"
bash install.sh
```

核对账号数量、版本、待办、正文、图片、附件和发版内容，完成演练后才能切流。已有预览版数据时不要直接套用空库流程。0.2 的七表库需另行备份、在副本执行 03-domain.sql 并核对旧记录业务字段回填。当前没有全自动跨版本迁移器，首次新部署不涉及该步骤。
