---
title: RM2100、OpenWrt 与 labgw 实验室基础设施
icon: mdi:router-wireless
order: 3
category:
  - 运维指南
tag:
  - OpenWrt
  - Go
  - FastAPI
  - SQLite
---

2026 年 12 月初，实验室把一台红米 RM2100 路由器刷成 OpenWrt，作为 605B 的网关和"无感知签到"采集端。路由器上跑着 Go 写的 `labgw` 采集/准入程序，后端是一套部署在 `172.16.173.140:8710` 的 FastAPI + SQLite 签到、值班、座位抽卡与公开审计系统。

## 路由器与网络

| 项目 | 内容 |
| --- | --- |
| 硬件 | Redmi RM2100 |
| 固件 | 原厂 MiWiFi 2.0.23 → 降级 2.0.7 → OpenWrt 24.10.8 |
| LAN | `192.168.1.0/24`，路由器管理地址 `192.168.1.1` |
| 上游 | 无线 STA 连校园网 `PDSWF-ST`，接口 `wwan` |
| 无线覆盖 | 2.4G 面向实验室设备，5G 留给上行，不需要手动切换 |
| 登录管理 | `root` SSH；密码等敏感信息不写入文档 |

### 校园网自动认证

路由器用 OpenWrt 的无线 STA 连校园网，再通过校园门户完成认证。相关脚本位于路由器的 `/root/` 和热插拔目录：

- `portal_login.sh`：读取当前 MAC/IP 登录校园网门户；
- `portal_watchdog.sh`：检测掉线并重新认证；
- `/etc/hotplug.d/iface/99-portal-login`：接口上线时触发登录；
- `cron` 定时任务：每 5 分钟跑一次保活，后来在 WAN 口闪断问题修复后改为每 2 分钟。

配置文件权限收紧为 `600` 或 `700`，脚本里的账号密码不进入版本库。

### WAN 口反复闪断

12 月 13 日有同学反馈"时不时掉线、时长上传不上去"。排查发现不是 Wi-Fi 问题：

- 内核日志里 `wan` 口 70 小时内 **up/down 了 780 次**，平均每分钟 6–11 次；
- 每闪一次 `netifd` 就重配 `wan`：拉起 `udhcpc`、重载防火墙、重载 `dnsmasq`；
- 客户端表现为 DNS/连接短暂中断，`labgw` 上报也会偶然失败；
- 实际上网一直走的是无线 STA `wwan`（校园网），有线 `wan` 根本没参与。

处理方式：

```bash
# 先备份当前网络配置
cp /etc/config/network /etc/config/network.bak.$(date +%Y%m%d%H%M)

# 关闭未使用的 wan / wan6 自动拉起
uci set network.wan.auto='0'
uci set network.wan6.auto='0'
uci commit network
```

随后把 portal 保活周期从 5 分钟调成 2 分钟。修复后 90 秒内 `wan` 重配 0 次、`dnsmasq` 重载 0 次，负载从 1.21 降到 0.07–0.30，外网请求恢复。那根 WAN 网线本身有物理问题，不建议再接回；以后若真的要有线上游，再执行：

```bash
uci set network.wan.auto='1'
uci set network.wan6.auto='1'
uci commit network
ifup wan
```

## labgw：采集与准入网关

`labgw` 是用 Go 写的单二进制程序，编译为 `mipsle` 架构后部署到路由器，版本从 0.2.0 迭代到 0.4.0。

### 文件与启动

| 路径 | 作用 |
| --- | --- |
| `/usr/sbin/labgw` | 主程序 |
| `/etc/labgw/config.json` | 配置：LAN 网段、AP 接口、后端地址、Token 等，权限 600 |
| `/etc/labgw/users.tsv` | 已认证设备表：MAC、IP、姓名、学号、时间戳、设备类型 |
| `/etc/labgw/spool` | 后端不可达时的本地磁盘缓存，限制文件数/大小 |
| `/etc/init.d/labgw` | procd 服务，开机自启 `S99labgw` |
| `/etc/rc.d/S99labgw` | 启动链接 |
| `logread -e labgw` | 查看运行日志 |

配置示例的字段包括 `server_url`（`http://172.16.173.140:8710/api/ingest`）、`labels_url`（`/api/labels`）、`users_file`、`nft_path`、`spool_dir` 等。

### 采集与准入

- 从无线接口 `phy0-ap0` / `phy1-ap0` 通过 `iw station dump` 获得已连接设备，按接口类型过滤（只把 `phone` 计入在场时长，`laptop`、`tablet`、`other` 不参与考勤）。
- 设备显示门户登录后写入 `users.tsv`，并重建 nftables 规则：`inet labgw` 表中的 `authed` 集合放行已认证 MAC，其余 80 端口请求重定向到门户。
- 每条采集记录带 UUID，后端按 UUID 幂等去重；后端不可达时落入 `/etc/labgw/spool`，恢复后重放。
- 支持白名单设备直接放行，不弹认证页（例如一台 3D 打印机）。

### 踩过的坑

- 首次上传配置时 `/etc/labgw` 目录还没建，配置没落盘，`labgw` 用了空 `server_url`，还在自动扫描时把上游校园 AP 当成设备；后来补写配置并清理了缓存。
- 7c0c 开头的 MAC 一度被识别成"人"，实际是实验室的 3D 打印机：在 `users.tsv` 中保留其白名单但标记为设备，后端加 `ignore_macs`，并删除它产生的历史观察记录，避免污染考勤。
- 把笔记本标成 `laptop` 后，日志会出现 `skip <mac> kind=laptop (not phone)`，设备照常上网但不产生在场观察，这是预期行为。

## 后端：无感知签到与 605B 治理平台

源代码在 `C:\Users\sunsi\galileo-checkin\`，后端目录 `backend/` 通过 `scp` 传到服务器 `~/services/galileo-checkin-backend/`，再用 Docker Compose 构建和启动。

### 部署结构

- 镜像：`galileo-checkin-backend:latest`，基于 `python:3.13-slim`，启动 `uvicorn app:app --host 0.0.0.0 --port 8710`。
- 容器：`galileo-checkin`，映射 `0.0.0.0:8710->8710/tcp`，数据卷 `/data`。
- 数据库：SQLite + WAL，位于容器内 `/data/checkin.db`。
- 早期另有一个只读展示容器 `galileo-display` 占用 `8711`（`PUBLIC_ONLY=1`）；后来合并，只保留 `8710`，大屏改用 `/board`，8711 容器不再保留。
- 常用环境变量：`DB_PATH`、`INGEST_TOKEN`、`ADMIN_USERS`/管理密码、`TZ=Asia/Shanghai` 等，真实值在服务器 `.env` 或 Compose 环境中，不进入仓库。
- 健康检查：`GET /healthz`；在场查询：`GET /api/presence`；设备上报：`POST /api/ingest`；标签同步：`POST /api/labels`。

### 在场判定与统计口径

- 设备端只上报"看到的事实"（uuid、ts、mac、ip、device），后端按 `last_seen + TTL` 判定是否在场，不在设备端维护状态机。
- 同一个人的多台设备按学号合并：在场名单、今日到访、累计到访按**人头**统计，设备明细仍按 MAC 展示。
- 到访日志区分"累计到访（人次）"与"到访人数（唯一人数）"；`/visits` 页面和 CSV 导出均可查。
- 挂机设备规则：一天在线超过 20 小时的设备视为挂机并排除；同一学号多设备合并去重。

### 主要页面与接口

| 路径 | 用途 |
| --- | --- |
| `/` | 在场看板，显示当前在场与手动签退操作 |
| `/visits`、`/visits.csv` | 到访日志与导出 |
| `/board` | 大屏展示页 |
| `/duty`、`/seats`、`/draw` | 本周值班、座位使用、抽卡页（免登录） |
| `/schedule/template` | 课程表 CSV 模板下载 |
| `/member/login`、`/member` | 成员登录（学号 + 4 位个人码）；我的座位、值班请假/替补、固定席位申请 |
| `/login` | 管理员登录 |
| `/admin/seats`、`/admin/duty` | 目标周的座位/值班抽签、异常重抽、停值周等管理 |
| `/admin/members`、`/admin/schedule`、`/admin/fixed` | 成员与个人码管理、课程表导入、固定席位申请/考核/收回/豁免 |
| `/audit` | 公开审计记录 |

### 治理规则落地

- 每周日 0 点自动抽取下一周座位，再抽值班；抽卡页只负责展示结果，抽签结果同时写入审计。
- 座位抽签后来改为轮转优先：从没抽到过座位的人排最前，再按"上次拿到座位的周"从旧到新排序，同优先级内随机，避免长期抽不到。
- 值班抽签有冷却与停值周；成员可以按具体时段请假/找替补，空缺席位、no-show、严重违规会进入记录并支持管理员裁定消除。
- 固定席位需要申请、按周/日考核（如每天在线 2 小时、每周 24 小时阈值），不达标会警告、收回或豁免。
- 成员个人码用 PBKDF2 加盐存储，只显示一次；同一 IP + 学号 10 分钟内连续失败 5 次会被限制，会话 30 天，禁用成员立即失效。
- 管理员可以补录历史考勤、绑定固定座位、标记设备类型、处置设备标签等，所有动作写入审计日志。

## 维护记录与故障复盘

- **12-02**：刷 OpenWrt、部署 portal 自动认证与 `labgw` 0.2.0；后端首次部署到 `8710`，后续加入 `/visits`。
- **12-03**：成员登录、值班请假/替补、固定席位、no-show、设备/资产登记等批次上线；合并展示端口，修复"按设备计数导致人名重复"的问题。
- **12-07**：修复"给某人绑定固定座位后整周自动重抽"的问题——原因是抽签已生成时发现固定座变化会重抽整周；改为已抽过就保持不变，并从审计恢复被影响的 12-07 周名单。
- **12-10**：把一台设备加入白名单并修正 `users.tsv` 里几处学号笔误；注意当时脚本误把文件路径当成 IP 字段写进去，之后修正。
- **12-13**：排查"异常重抽总抽不到人"——管理页周日默认显示本周，8 次重抽全打在即将结束的 12-07 周；改为周日默认显示下一周，并改为轮转优先算法。同时修复管理页把"有固定座"和"值班抽签池"混为一谈导致显示错误的问题。
- **12-24**：把路由器工具与平台整理成两个仓库 `PDSU-SLsec/rm2100-tools`、`PDSU-SLsec/galileo-checkin`，先建私有，脱敏成员姓名/学号/Token后推送；同时修正了 git 提交作者邮箱写错成其他 GitHub 用户的意外。

### 经验

- 路由器的 `users.tsv` 是设备标签的源头，重启时会把学号同步回后端；改学号要改这里，不能只改数据库。
- 软路由和主服务器之间的路由、代理软件虚拟网卡都可能劫持内网 IP，排障时先看 `route` 和实际出口。
- 公开审计让每次补录、重抽、设备删除都有据可查，出现"数据不对"时先翻 `/audit` 再改代码。
- 仓库脱敏要覆盖初始种子数据（成员名单、学号、座位绑定）和测试数据，光删 `.env` 不够。
