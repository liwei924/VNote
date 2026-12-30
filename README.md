# VNote 微记

VNote 是一款面向 Windows 的个人工作记录工具。用「我的一天」整理待办和笔记，把完成的工作转成 YT 晨报，按项目记录版本变更与生产热修复。可以只用本机账号，也可以在自己的 Linux 服务器上启用邮箱账号和多设备同步。

**1.2.2 · Windows 10/11 x64**　[下载 Windows 安装包](https://github.com/liwei924/VNote/releases/download/v1.2.2/VNote-Setup-1.2.2-x64.exe) · [校验值](https://github.com/liwei924/VNote/releases/download/v1.2.2/SHA256SUMS) · [客户端手册](vnote/docs/Windows客户端安装使用手册.md) · [Linux 离线安装手册](vnote-server/deploy/offline/Linux离线安装手册.md)

![VNote 我的一天，使用空白本机账号](docs/images/home.png)

## 快速开始

1. 打开 [v1.2.2 Release](https://github.com/liwei924/VNote/releases/tag/v1.2.2)，在 Assets 中下载 Windows 安装程序和 SHA256SUMS。
2. 安装包尚未进行代码签名。确认来源后，可在 PowerShell 中核对 SHA-256。
3. 运行安装向导，选择可写目录，例如 `D:\Apps\VNote`。勾选「启动 VNote 微记」后点击完成。依赖 [Microsoft Edge WebView2 Runtime](https://developer.microsoft.com/microsoft-edge/webview2/)，客户端无需 Java 或 Docker。
4. 选择本机账号即可离线使用。升级前先导出备份，在托盘中完全退出旧客户端，再运行安装程序。

```powershell
Get-FileHash .\VNote-Setup-1.2.2-x64.exe -Algorithm SHA256
```

预期 SHA-256 为 `b41d4347d229f75e9f1368572d08b6ea18b9644d7b176b7cb385c055e5d571a8`。

## 日常使用

| 入口 | 功能 |
| --- | --- |
| 我的一天 | 按日期浏览待办和晨报，跨日期查看收藏笔记。点击节日倒计时打开日历，默认选中本地今天 |
| 每日待办 | 高、中、低优先级排序，备注、完成标记、未完成任务跨日延续 |
| YT 晨报 | 自动提取工作类待办，编辑后保存独立快照，复制只带 Y：和 T：两段 |
| 笔记 | 按工作、学习、生活分类，支持收藏、富文本、代码高亮、图片、表格、附件、专注编辑和本机草稿恢复 |
| 项目发版 | 只填项目和版本号即可建立版本。行内维护模块和修改内容，每条变更可单独标记已发布 |
| 全文搜索 | 检索标题、正文、备注、模块和附件名 |
| 备份与恢复 | 导入导出 JSON、本机还原点及回收站 |

版本标记和明细状态独立。生成发版日志时排除内部备注，只生成文本，不执行部署或发送通知。删除晨报快照会恢复自动汇总。单条变更明细删除后无法从回收站恢复。

| 快捷键 | 功能 |
| --- | --- |
| Ctrl + K | 全文搜索 |
| Ctrl + T | 新建待办 |
| Ctrl + N | 新建笔记 |
| Ctrl + Shift + S | 立即同步 |
| Ctrl + , | 偏好设置 |

## 账号与存储

程序默认安装在 `%LOCALAPPDATA%\Programs\VNote`，数据库默认保存在 `%LOCALAPPDATA%\app.vnote.desktop\vnote.sqlite3`。更改程序目录不会移动已有资料。卸载后保留本机数据库。本机账号只区分资料，使用同一 Windows 用户的人仍可访问。

邮箱账号由自建服务端管理。选择「账号设置 → 设置服务器地址」，填写根地址，不附加 /api。使用邮箱验证码注册并登录。本机账号的资料不会自动并入邮箱账号。离线修改先保存在设备上，联网后同步。遇到同条记录冲突请先导出副本，再选择保留的版本。回收站及还原点按设备和账号隔离。

## 系统结构

```mermaid
flowchart LR
  A[Windows · Tauri 2] --> B[(SQLite)]
  A -->|邮箱账号同步| C[Spring Boot 3 · Java 17]
  C --> D[(MySQL 8.4)]
  C --> E[(Redis 7.4)]
  C --> F[本地附件卷或 MinIO]
  C --> G[SMTP STARTTLS]
```

[功能架构图](vnote/docs/functional-architecture.svg) · [技术架构图](vnote/docs/technical-architecture.svg) · [服务端说明](vnote-server/README.md)

## 部署服务端

**Linux x86_64 离线环境**可使用单独交付的 `vnote-server-1.0.0-linux-amd64-offline.tar.gz`。仓库不包含镜像归档。请先按[离线手册](vnote-server/deploy/offline/Linux离线安装手册.md)配置 Docker Engine、Compose v2 并完成校验。以下命令只适用于整包解压后的空环境。

```bash
cd /opt/vnote/vnote-server/deploy
bash install.sh --prepare
vi .env
bash install.sh
docker compose ps
```

离线版启用 MySQL、Redis 和本地附件卷。默认只绑定 127.0.0.1:8160。局域网直连可设置 VNOTE_BIND 为虚拟机私有 IPv4。HTTP 使用明文传输，跨不可信网络请采用 HTTPS 或 SSH 转发。邮箱注册需要可用的 SMTP 服务。请单独保管 .env，定期执行备份并在隔离环境演练恢复。

## 从源码开发

| 路径 | 说明 |
| --- | --- |
| vnote/ | HTML、CSS、JavaScript 和业务逻辑 |
| vnote/src-tauri/ | Rust 桌面主进程、SQLite、本地偏好、NSIS 安装脚本 |
| vnote/tests/ | 同步、交互与布局测试 |
| vnote-server/src/ | 账号、发信、会话、附件和同步接口 |
| vnote-server/deploy/ | SQL、Compose、离线打包和运维脚本 |

在仓库根目录运行。桌面端需 Rust、Windows 编译工具链和 WebView2。服务端需 JDK 17 和 Maven。构建服务端时会从相邻的 vnote 目录复制前端资源，请保留两个模块的相对位置。

```powershell
npm ci --prefix vnote
npm run build --prefix vnote
cargo build --locked --release --manifest-path vnote/src-tauri/Cargo.toml
cargo test --locked --manifest-path vnote/src-tauri/Cargo.toml
mvn -f vnote-server/pom.xml package
java -jar vnote-server/target/vnote-server-1.0.0.jar
```

直接运行 JAR 默认使用文件模式，监听本机 8160。生产部署配置见上方手册。使用 NSIS 构建安装程序时，向 installer.nsi 提供 BIN 和 OUTPUT 两个绝对路径，BIN 下需包含 vnote.exe 和 WebView2Loader.dll。

### 回归测试

使用近期 Node.js，界面测试另需 Edge 和 playwright-core。默认使用临时浏览器配置和本地测试资料。

```powershell
node --test vnote/tests/sync.test.cjs
npm install --no-save --no-package-lock playwright-core
node vnote/tests/flow.cjs
node vnote/tests/editor.cjs
node vnote/tests/back.cjs
node vnote/tests/calendar.cjs
node vnote/tests/auth-layout.cjs
```

### 离线包维护

使用 Python 3.11 以上和已验证的 1.0.0 镜像归档。脚本检查镜像摘要，包含独立的初始化脚本、SQL、配置、备份工具、手册和校验清单。若升级服务端，需先重新构建镜像并更新受信任的摘要。

```bash
python3 vnote-server/deploy/offline/bundle.py images.tar vnote-server-1.0.0-linux-amd64-offline.tar.gz
```

整包的 install.sh 来自 offline/setup.sh。源码中的 offline/install.sh 用于旧版分步部署。请勿提交真实 .env、用户数据库、邮件授权码或用户备份。

## 开源许可与反馈

VNote 的原创代码按 [Apache License 2.0](LICENSE) 授权。再分发请保留 [NOTICE](NOTICE)，在修改过的文件中标明变更，并遵守各组件的[第三方许可](THIRD_PARTY_NOTICES.txt)。服务端镜像与数据库驱动需另行核对分发条件。

请通过 [Issues](https://github.com/liwei924/VNote/issues) 反馈一般问题。安全问题请参阅[安全政策](SECURITY.md)。提交日志或截图前，请移除邮箱、服务器地址、验证码和笔记正文。
