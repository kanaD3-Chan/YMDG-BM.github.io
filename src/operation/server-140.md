---
title: 172.16.173.140 服务器画像与运维约定
icon: mdi:server-network
order: 1
category:
  - 运维指南
tag:
  - Arch Linux
  - SSH
  - Docker
---

实验室只有这一台实体服务器，很多互不相关的服务都挤在上面：k3s 里的 Ret2Shell 平台、各种 Docker Compose 项目、systemd 托管的常驻工具，以及出题平台临时拉起的靶机容器。先认清这台机器和它的端口、目录，再去看具体服务。

## 机器基线

以下数据记录于 2026 年 12 月的聊天记录（`stockgod` 部署时的现场探测）：

| 项目 | 值 |
| --- | --- |
| 主机名 / 登录用户 | `slsec` / `slsec` |
| 系统 | Arch Linux x86_64，内核 7.3.x |
| 配置 | 32 逻辑核，约 31 GiB 内存 |
| 根分区 | `/dev/sda2`，约 452 GiB |
| 权限 | `slsec` 属于 `wheel`、`docker` 等组，`sudo` 需要密码 |
| 容器运行时 | Docker 29.10.0；另有 k3s / Helm |
| 反向代理 | 系统自带 nginx 1.30.7 |
| 工具链 | `rustc`、`cargo`、`go`、`git` 等均在机器上可用 |

服务器在老师办公室，只接校园网。没有公网入口，寒暑假离校后不可达是正常现象。

## SSH 连接

Windows 侧的 `%USERPROFILE%\.ssh\config` 里同时配置了地址别名：

```text
Host 172.16.173.140 slsec
    HostName 172.16.173.140
    User slsec
    IdentityFile ~/.ssh/btrfs_id_ed25519
```

这套密钥来自 2026-09-08 的一次迁移：服务器用的 `btrfs_id_ed25519` / `btrfs_id_rsa` 原本躺在 Arch 的 Btrfs 分区里，Windows 原先自带的密钥被服务器拒绝。最后用 WSL2 临时挂载 Btrfs 分区，把 `@home/sunsi/.ssh` 下的密钥拷到 Windows 的 `.ssh/` 并写好 config，之后 `ssh slsec` 即可直连。挂载过程中 D 盘会被临时脱机，结束时要确保卸载并恢复磁盘在线。

日常使用中会碰到两个网络小坑：

- 本机开着 Clash/Mihomo 的 TUN 模式时，去往 `172.16.173.140` 的流量可能被虚拟网卡抢走。临时给这个地址加一条走实验室网关的 `/32` 路由，或直接让有线/Wi-Fi 接在实验室路由器的 LAN 下即可。
- 校园网内部不同网段之间是通的：手机在 `10.41.x.x`、电脑在 `10.42.x.x` 时都能访问服务器，RustDesk 中继就是靠这一点工作的。

## 目录地图

聊天记录里反复出现这些路径：

| 路径 | 用途 |
| --- | --- |
| `/home/slsec/<项目名>` | 大多数手动部署的项目目录，直接 `scp` 源码或镜像 tar 上来 |
| `~/services/galileo-checkin-backend` | labgw 后端（FastAPI + SQLite），Docker Compose 部署在 `8710` |
| `~/stockgod` | STOCK GOD 沙盒，应用、WAF、数据与自动补丁脚本都在这里 |
| `~/hoc-exchange` | HACKER OF THE CRYPTO 靶场，前端/后端/Postgres/Redis 四个容器 |
| `~/lean2pwn` | Lean 4 kernel pwn 题目容器与 flag 文件 |
| `~/sl-shell-bot/AstrBot` | AstrBot 聊天机器人，由 systemd 托管 Compose |
| `~/rustdesk` | RustDesk 的 `hbbs` / `hbbr` 与数据目录 |
| `/srv/ret2shell/backend/storage/` | Ret2Shell 的本地 PV 存储：PostgreSQL、Valkey、VictoriaLogs、Registry |
| `/var/cache/ret2shell/ret2boot/charts/` | `ret2boot` 缓存的 Ret2Shell Helm chart |
| `/mnt/data/.media` | WebDAV 暴露的媒体目录，也是 rsync 同步的目的地 |

## 端口快照

下表是 2026 年聊天记录中实际出现过的监听或映射，只用于排查时快速定位，不能当成永久拓扑：

| 端口 | 服务 | 备注 |
| --- | --- | --- |
| 22 | OpenSSH | 主入口 |
| 25 | SMTP | 曾在监听列表中出现，对应邮件中继需求 |
| 80 | nginx / Ret2Shell | k8s 侧的平台入口，也是校内访问 `http://172.16.173.140/` 的入口 |
| 1337 | `lean-challenge` | Lean 4 kernel pwn 题，容器直接映射 |
| 3000 | HOC 前端 | 12 月由 `hoc-frontend-1` 占用；6 月曾是 `slsec-forum` |
| 3001 | writeup-platform 前端 | 另一个容器化平台的前端 |
| 5000 | rules-banner | `0.0.0.0:5000->80/tcp` |
| 6185 / 6199 | AstrBot | 6185 为 WebUI，6199 为附属端口 |
| 8080 | fileshare-nginx | 文件分享站 |
| 8710 | galileo-checkin | labgw 看板与 API |
| 8787 | join-gate | 容器名 `join-gate` |
| 9000 | STOCK GOD | 入口是 `stockgod-waf`，反向代理到内部 app 的 9000 |
| 21115–21119 | RustDesk | hbbs / hbbr，`network_mode: host`，其中 21116 同时占 TCP+UDP |
| 28080 | WebDAV | `/mdav/`，媒体目录挂载入口 |
| 30310 | 私有 Docker Registry | 明文 HTTP，拉取镜像前需配置 `insecure-registries` |
| 30000+ / 30001–30030 | 题目动态端口 | 平台/出题时临时分配的靶机端口，如 `:32419`、`:1337`；AWDP 课程靶机曾用 `30001–30030` |

另外还有 `hbbs`、`hbbr`、`iperf3-server`、`vsftpd`、`music-service`、`astrbot`、`galileo-checkin` 等容器，端口随时间变化，部署前先 `docker ps` 和 `ss -ltnp` 看一眼，别直接按旧记录覆盖。

## 运维约定

- **先看现场再动手**：项目目录、容器名、端口可能被后来的项目复用（例如 3000 端口在半年内换过服务），操作前先确认当前状态。
- **数据默认保留**：更新脚本、重建容器前先备份数据目录或数据库文件，`docker compose down -v` 这类命令要格外小心。
- **脚本统一 LF**：从 Windows 传到 Linux 的 `.sh` 如果带 CRLF，会以 `env: 'bash\r'` 或诡异的解析错误失败，先在本地转成 LF 再传。
- **自动执行时单独处理 sudo**：非交互 SSH 下 `sudo` 会找不到终端，远程脚本使用 `sudo -S -p ''` 并通过标准输入给密码；更推荐由人交互执行高风险操作。
- **不要把真实信息写进仓库**：成员姓名、学号、密码、Token、私钥、API Key 在对外发布前一律替换为占位符，仓库先建私有，再脱敏，最后才考虑公开。
