---
title: STOCK GOD 金融攻防沙盒的部署与运维
icon: mdi:chart-line
order: 4
category:
  - 运维指南
tag:
  - Rust
  - Docker
  - ModSecurity
  - SQLite
---

STOCK GOD（股神）是 2026 年 12 月初上线的金融模拟攻防沙盒，一套 Rust 写的交易与结算系统，对外只有一个入口 `http://172.16.173.140:9000`，内部包含应用容器和旁路 WAF 容器。真正麻烦的不是写代码，而是**不能停服务、不能清用户数据**的在线更新。

## 部署结构

目录在服务器的 `~/stockgod`，`docker-compose.yml` 描述了两个服务：

| 容器 | 镜像 | 作用 |
| --- | --- | --- |
| `stockgod-app` | 自建 `stockgod-app:<版本>`（Alpine + 静态 musl 二进制） | 交易、结算、API 与 Web 页面，内部监听 `9000` |
| `stockgod-waf` | `owasp/modsecurity-crs:nginx-alpine` | 入口反向代理，同时用 OWASP CRS 做旁路审计 |

- 对外发布 `0.0.0.0:9000->8080/tcp` 到 `stockgod-waf`，由它转发到 `app:9000`。
- WAF 配置为 `MODSEC_RULE_ENGINE=DetectionOnly`、`MODSEC_AUDIT_LOG_FORMAT=JSON`，只记录攻击特征不拦截；命中日志通过共享卷 `/waf/audit.log` 被应用读取为 `security_events`，用于触发"黑客"类成就。
- 应用数据目录 `./data` 挂载到容器 `/data`，核心文件是 SQLite 数据库 `stockgod.db`（WAL 模式）。
- 资源限制：应用 `cpus: 8`、`mem_limit: 4g`；WAF `cpus: 2`、`mem_limit: 1g`。早期应用是 4 核/2G，性能问题后在 compose 里调高并随重建生效。
- 健康检查接口：`GET /api/health`；基础信息接口：`GET /api/meta`（账户数、初始资金、规则等）。

部署流程是本地构建再传镜像：

```bash
# 本地（Windows）交叉编译 x86_64-unknown-linux-musl 静态二进制
cargo zigbuild --release --target x86_64-unknown-linux-musl

# 传到服务器并构建运行时镜像
scp target/x86_64-unknown-linux-musl/release/stockgod slsec:~/stockgod/stockgod-<版本>
ssh slsec 'cd ~/stockgod && docker build -q -f Dockerfile.runtime -t stockgod-app:<版本> .'
```

镜像版本在记录里出现过 `1.0`、`1.1`、`1.1.1`。`docker-compose.yml` 里必须明确写 `image: stockgod-app:<版本>`，不要把 `latest` 或旧 tag 留在 compose 里，否则重建时可能悄悄回退到旧镜像。

## 在线更新与数据保护

项目提供了 `deploy/autopatch.sh` 和 `deploy.sh`。踩过的关键坑是：**更新脚本默认不能清库**。

- `deploy/autopatch.sh apply` 默认保留数据库，只切换镜像、等待健康检查，失败时回滚旧镜像；
- 只有显式执行 `CONFIRM_RESET=1 ./deploy/autopatch.sh apply --reset` 才会清空数据，未确认时脚本会拒绝；
- `schedule` 定时任务同样默认保留数据；
- 每次 `apply` 前会自动把数据备份到 `~/stockgod/backups/pre-*.tgz`。

一次真实升级（`1.0` → `1.1.1`）时出现过两个插曲：

1. 脚本在 Windows 编辑后带了 CRLF，远程执行报 `env: 'bash\r': No such file or directory`；执行 `sed -i 's/\r$//' deploy/autopatch.sh` 转成 LF 后正常。
2. compose 文件里镜像标签没同步更新，重建后容器回到 `1.0`，CPU 又被打满；修正 `image:` 为 `1.1.1` 并 `docker compose up -d --force-recreate app` 后才真正切到新镜像。

所以每次更新后不要只看 `docker compose ps` 显示 Up，还要核对 `docker inspect` 里的镜像与资源限制，并访问 `/api/health` 和 `/api/meta`。

## 性能故障：成就引擎把单核打满

12 月 5 日服务上线一段时间后，容器 CPU 长期 100%，即便把 CPU 限额从 4 核提到 8 核也没用。根因在成就评估：

- 每 10 秒遍历所有账户（当时约 2,300–2,400 个）逐个查询、逐账户做全表审计关联；
- SQLite 是单写连接，撮合又是单线程，堆核数不会变快，反而让单核持续满载。

修复方案（`1.1.1`）：

- 用一条聚合 SQL 一次性算出全量排名与净资产，不再每账户查一次；
- 成就评估每轮只处理 32 个账户，轮转覆盖全部账户；
- 把"按 IP + 时间窗把匿名事件归因到账户"的审计关联从每账户一次移出，改为每轮做一次。

验证方式值得保留：先复制生产库到 `/tmp/sg-exp111`，在副本上起一个映射到 `9002` 的临时容器 `sg-exp111`，测 10 秒 CPU 用量，确认 CPU 从 100% 降到个位数、`/api/meta` 账户数保持不变，再原地升级生产。升级后 2,358 个账户和原有数据全部保留，CPU 用时降到约 9%。

## 对抗期间的容量与故障

- 12 月 5 日晚平台遭到持续攻击和并发请求，出现过 `502 Bad Gateway`，服务重启/恢复后延迟正常（health 约 0.2s，排行榜约 0.03s）。
- 实测该架构（SQLite 单写 + 单线程撮合）应用层上限大约 **200–300 tx/s**；有脚本用 4,096 并发打 API 直接把排行榜接口打成 502，降到 256 并发后稳定。堆客户端并发不会提高吞吐，只会变成自伤。
- 限流当时按请求头 `X-Forwarded-For` 取来源 IP，留下可绕过的问题，已记录为下一版修复项：改用 TCP 真实来源地址。类似问题在运维上要记住，**任何基于 `X-Forwarded-For` 的限流/审计都必须确认最外层代理是否正确覆写了该头**。
- 数据库里曾出现 2,357 个账户、9,753 条账本记录、3,690 笔转账、20,576 条审计记录，说明对抗期间注册和交易量都很大，备份与健康检查不能省。

## 维护要点

- 改代码后先在副本容器验证，再走 `autopatch.sh apply`；不要直接在运行中的生产容器里替换二进制。
- 保留 `backups/pre-*.tgz` 与旧镜像标签，出问题时可快速回滚。
- 要清理库必须由管理员显式加 `CONFIRM_RESET=1`，日常更新严禁顺手删 `data/stockgod.db*`。
- WAF 是旁路为成就服务，不是安全边界；真正的防护仍靠应用自身鉴权、资源限制与限流修复。
