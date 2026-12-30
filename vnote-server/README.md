# VNote 微记 1.0.0

Java 17、Spring Boot 3、MyBatis-Plus、MySQL、Redis 和 MinIO。桌面端使用 Tauri 2 和 SQLite。浏览器入口继续使用 IndexedDB。

- [Linux 虚拟机安装、检查和恢复](deploy/Linux服务端安装部署手册.md)
- [Windows 客户端手册](../vnote/docs/Windows客户端安装使用手册.md)

## 架构

```mermaid
flowchart LR
  A[Windows 客户端] --> B[(SQLite)]
  A -->|邮箱账号同步| C[Spring Boot API]
  D[浏览器] -->|同源| C
  D --> E[(IndexedDB)]
  C --> F[(MySQL 账号、业务与快照)]
  C --> G[(Redis 限流与验证码)]
  C --> H[MinIO 私有附件]
  C --> I[SMTP STARTTLS]
```

- 默认直接运行 JAR 使用文件模式。启用 mysql 配置时通过 VNOTE_DB_URL、VNOTE_DB_USER、VNOTE_DB_PASSWORD 连接已有库，顺序执行 deploy 下三份初始化 SQL。没有在启动时自动覆盖旧表的逻辑。
- 正式运行包以单实例服务、专用对象存储和受限网络为目标。会话和在线设备表由应用进程维护，服务端重启会使会话失效。Redis 用于登录请求限流、验证码计次和消费。未启用 Redis 时使用进程内限流。
- VNOTE_OBJECT_ENDPOINT 为空时使用服务端私有文件目录。启用对象存储后通过账号摘要与内容摘要定位文件。上传相同内容复用对象键，当前不自动清除孤立对象。完整恢复需要数据库、对象目录、配置和对应版本的程序。
- GET /api/sync?after=版本号 按账号游标读取更新，PUT /api/sync 使用带基础版本和条目变更的请求体。MySQL 在同一事务更新兼容快照、五类条目和项目明细。写入时仍生成整份兼容快照，按账号限制 16 MiB，独立附件每个 8 MiB。
- 桌面端先保存本机副本，空闲时同步，不同条目自动合并，同一条目冲突由用户选择。离线状态和回收站保存在当前系统用户目录。设备下线会终止在线会话，无法远程擦除离线资料。

## 构建与测试

保留 vnote 和 vnote-server 两个同级源码目录。开发环境使用 Maven 3.9、JDK 17、Node.js 和 Python 3。

```bash
cd vnote-server
mvn package
python3 deploy/package.py
node --test ../vnote/tests/sync.test.cjs
```

AccountSmoke 是独立 Java 测试入口，需包含测试类与依赖运行时类路径。它使用临时文件目录、测试邮箱和随机端口。若指定 mysql 配置，必须使用专门的空测试库。不要对现用库运行测试。flow.cjs 使用 playwright-core 和 Edge，默认仅测试全新的本机账号。Maven 打包本身不会自动执行上述独立测试。

历史的 VNote-deploy.tar.gz 为旧版源码包，请使用 1.0.0 版本目录内的 Linux 运行包。
