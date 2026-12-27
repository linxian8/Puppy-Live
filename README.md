<p align="center">
  <img src="brand/puppy-live.svg" width="100" alt="Puppy Live 图标">
</p>
<h1 align="center">Puppy Live 3.0</h1>
<p align="center">每一天，都有陪伴。</p>
<p align="center">
  <strong>Social.21</strong> · Android 8.0+ / Web · AGPL-3.0
</p>
<p align="center">
  <a href="https://yourpuppy-social.candyhe-aly51.chatgpt.site">官方网站</a> ·
  <a href="https://yourpuppy-social.candyhe-aly51.chatgpt.site/download?v=21">下载 Android APK</a> ·
  <a href="https://yourpuppy-social.candyhe-aly51.chatgpt.site/app">网页版体验</a> ·
  <a href="https://yourpuppy-social.candyhe-aly51.chatgpt.site/releases">更新日志</a>
</p>

轻量的 Android / Web 陪伴与社交工具，当前开源快照为 **Social.21**（2026-12-27）。

包含 Liquid Glass 界面、社区、私聊和群聊、好友、Puppy 关系、首页七项快捷工具、任务日历、商店和愿望清单、契约、近况、设备状态、定位及小窝档案，另有运营后台、公告和意见反馈。

## 界面展示

| 首页 | 社区 |
| :---: | :---: |
| <img src="docs/screenshots/home.jpg" width="230" alt="首页与常用功能"> | <img src="docs/screenshots/community.jpg" width="230" alt="社区讨论"> |

| 聊天 | 任务 |
| :---: | :---: |
| <img src="docs/screenshots/chat.jpg" width="230" alt="私人聊天与关系邀请"> | <img src="docs/screenshots/tasks.jpg" width="230" alt="任务与打卡"> |

> 图中账号和内容均为官网演示资料；界面会随版本更新。

## 结构

- `client/`：HTML、CSS、JavaScript 客户端及管理界面。
- `modules/`、`worker.mjs`：功能模块及 Cloudflare Worker 后端。
- `drizzle/`：D1 增量 SQL 迁移；新部署从空数据库开始。
- `android/`：Java + Android WebView 客户端。
- `tests/`：本地合成数据的回归测试。
- `ops/`：定时结算的独立触发脚本。

## 本地启动（Node.js 22+）

```sh
npm install
npm run dev
```

打开 http://127.0.0.1:8787/app 后自行注册测试账号。开发环境使用临时 D1/R2 数据，重启清空；默认没有管理员或演示账号。运行 `npm test` 执行回归测试。公开版不连接官方生产环境。

## 自建服务器

使用自己的 Cloudflare Worker、D1 数据库和 R2 存储。复制 `wrangler.example.toml` 为 `wrangler.toml`，填写自己的数据库及桶信息（建立资源可能产生费用）。配置完成后：

```sh
npm run build
npx wrangler d1 migrations apply puppy-live --remote
npx wrangler deploy
```

`wrangler.toml` 示例包含定时结算 Cron；部署前检查本地规则和计费设置。管理员登录需要设置高强度随机密钥的 SHA-256 十六进制摘要（`PUPPY_ADMIN_KEY_HASH`）；独立结算请求需要另外设置随机 32 字节十六进制 `TASK_SCHEDULER_TOKEN`。使用平台 Secret 功能设置，绝不要将密钥提交到 Git。管理员后台位于 `/admin`。

## 自编译 Android 安装包

准备 JDK 21、Android SDK Platform 35、Build Tools 35（Linux/macOS Bash 环境），使用自己的签名文件。示例：

```sh
export JAVA_HOME=/path/to/jdk
export ANDROID_JAR=/path/to/sdk/platforms/android-35/android.jar
export ANDROID_BUILD_TOOLS=/path/to/sdk/build-tools/35.0.0
export PUPPY_SERVER_ORIGIN=https://your-own-domain.example
export SOCIAL_KEYSTORE=/private/path/developer.p12
export SOCIAL_KEY_ALIAS=puppy-social
# 安全设置 SOCIAL_KEY_PASSWORD 环境变量（不要写入仓库）
bash android/build.sh
```

自建版使用独立包名 `com.yourpuppy.social.community`，自行配置 HTTPS 域名，避免与官方安装包、数据及签名冲突。构建成功后的文件位于 `android/build/Puppy-Live-Social-21.apk`。再次 `npm run build` 可以让自建 Worker 提供该安装包下载；未构建 APK 时只有网页功能。

## 说明

测试阶段软件；后台通知受设备系统调度限制，设备仅支持本机状态、电量及经同意的资料共享，电刺激控制未实现。位置共享需要用户授权并可撤销。独立部署需要自行完成真机验收、隐私和运营管理配置。

源代码遵循 [AGPL-3.0](LICENSE)。上游署名及来源见 [NOTICE.md](NOTICE.md)，设备接口说明见 [docs/coyote-panel-interface.md](docs/coyote-panel-interface.md)。欢迎提交 issue、改进和 pull request。

> 本仓库是首次公开的 Social.21 自建源码快照，不包含官方签名、用户资料、内部测试数据、生产配置或旧 APK。
