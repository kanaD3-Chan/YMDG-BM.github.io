---
title: 零散服务与常驻容器清单
icon: mdi:format-list-bulleted-square
order: 8
category:
  - 运维指南
tag:
  - Docker
  - systemd
  - AstrBot
---

除了前面单独记录的几个大项目，服务器上还长期跑着一些零散服务。它们的共同问题是：部署时间早、文档少、端口可能被后来的项目复用，排查时要以现场 `docker ps` / `systemctl` 为准。

## sl-shell-bot（AstrBot）

2026 年 8 月至 9 月部署的 QQ/群聊机器人栈：

- 服务器目录：`/home/slsec/sl-shell-bot/AstrBot`
- Compose 文件：`compose.yml` 与 `compose.source.yml`
- 容器名：`astrbot`，镜像 `soulter/astrbot:latest`
- WebUI：`http://172.16.173.140:6185`，另监听 `6199`
- 数据挂载：`~/sl-shell-bot/AstrBot/data`
- 启动命令：`docker compose -f compose.yml -f compose.source.yml up -d --remove-orphans`

为了保证服务器重启后自动恢复，额外创建了 systemd 服务文件 `/etc/systemd/system/sl-shell-bot.service`：

```ini
[Unit]
Description=sl-shell-bot AstrBot stack
Documentation=https://github.com/AstrBotDevs/AstrBot
Requires=docker.service
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
RemainAfterExit=yes
WorkingDirectory=/home/slsec/sl-shell-bot/AstrBot
ExecStart=/usr/bin/docker compose -f compose.yml -f compose.source.yml up -d --remove-orphans
ExecStop=/usr/bin/docker compose -f compose.yml -f compose.source.yml down
TimeoutStartSec=0

[Install]
WantedBy=multi-user.target
```

`systemctl enable --now sl-shell-bot.service` 后状态为 `active (exited)`，这是 `oneshot` + `RemainAfterExit` 的正常表现，不是挂了。日志里出现 `astrbot_plugin_ret2shell` 连接 `172.29.184.111` 失败的报错，说明插件还需要另一个内网地址，推送功能异常时优先查这一条。

安装时踩过 `sudo` 读取密码不稳定的坑：非交互 `ssh` 下直接 `sudo` 报 `a terminal is required`，`sudo -S` 带提示符时密码可能被吞。最后用 `printf '%s\n' "$PASS" | sudo -S -p '' <命令>` 才稳定；如果连续失败把账号锁了，需要管理员在本地 `faillock --user slsec --reset`。

## slsec-forum

2026 年 6 月的课程设计论坛项目，部署在 `/home/slsec/slsec-forum/`：

- 服务端：Rust（Axum），数据库 MySQL，缓存 Redis，前端由 Tauri 客户端访问；
- 镜像在本地构建：`docker build -f Dockerfile.server -t slsec-forum-server .`，再 `docker save | gzip` 传到服务器 `docker load`；
- compose 里包含 server、MySQL、Redis（Redis 镜像服务器拉不动时也在本地 `docker save redis:7-alpine` 带过去）；
- 服务端容器内部监听 3000，早期宿主机映射 `3000:3000`；另一个测试容器曾用 `5000:3000` 做对比测试，连接同一套 MySQL/Redis 网络；
- 环境变量包括 `DATABASE_URL`、`REDIS_URL`、`JWT_SECRET`、`PORT`、`DB_MAX_CONNECTIONS` 等，真实密码/JWT 密钥不写入文档；
- 当时排查过"Tauri 客户端连不上 `172.16.173.140:3000`"：服务器侧接口实际是通的，根因是本地 release 二进制是 5 月 30 日的旧构建，重新 `npx tauri build --no-bundle` 后恢复；排查过程中试过给服务端 CORS 加 `allow_private_network(true)`、调整 macOS WebKit 的局域网明文 HTTP 策略，定位根因后这些临时改动被撤回。

到 2026 年 12 月，3000 端口已由 HOC 前端使用，`slsec-forum` 的容器不在当时的 `docker ps` 列表里。这再次说明端口记录必须带上时间。

## writeup-platform 与其他常驻容器

2026 年 12 月 3 日执行 `docker ps` 时看到的常驻容器（`stockgod` 上线前）：

| 容器名 | 端口/说明 |
| --- | --- |
| `galileo-checkin` | `0.0.0.0:8710->8710/tcp`，labgw 后端 |
| `hbbs` / `hbbr` | RustDesk，host 网络，无端口映射行 |
| `lean-challenge` | `0.0.0.0:1337->1337/tcp` |
| `astrbot` | `0.0.0.0:6185->6185/tcp`、`6199->6199/tcp` |
| `music-service` | 容器内部端口；宿主机上另有 `music-service` 监听 8090 |
| `rules-banner` | `0.0.0.0:5000->80/tcp` |
| `fileshare`、`fileshare-nginx` | `fileshare` 内部 3000，`fileshare-nginx` 对外 `0.0.0.0:8080->80/tcp` |
| `join-gate` | `0.0.0.0:8787->8787/tcp` |
| `writeup-platform-frontend-1` | `0.0.0.0:3001->80/tcp` |
| `writeup-platform-server-1`、`writeup-platform-postgres-1` | 内部 8080 / 5432 |
| `iperf3-server` | `5201` TCP/UDP |
| `vsftpd` | FTP 服务，端口随配置 |
| `targets-atk-04-stored-xss` | 某道 AWDP/靶场题的残留容器 |

此外系统层还看到：

- `nginx` 监听 80（Ret2Shell 平台入口）；
- `python3` 曾监听 8000；
- k8s 的 kubelet/API 组件在 10248–10259、10256/10257 等回环端口；
- 3000 在上表中未列出，是因为 12 月 6 日被 HOC 占用（测试 `stockgod` 时它还空闲）。

## 维护建议

- 对不再使用的容器（残留的靶机、测试容器）定期 `docker ps -a` 清理，避免端口和内存被占。
- 给自定义的常驻服务配 systemd unit（如 `sl-shell-bot.service`）或 compose 的 `restart: unless-stopped`，并验证开机自启。
- 服务器上的服务依赖外部地址（如 `172.29.184.111`）时，在文档里记清楚，否则插件报错很难定位。
- 所有 `.env`、JWT 密钥、门户账号、数据库密码只保存在服务器现场或密码管理器，不提交到 GitHub。
