---
title: HACKER OF THE CRYPTO 靶场交付
icon: mdi:currency-btc
order: 5
category:
  - 运维指南
tag:
  - Rust
  - PostgreSQL
  - Redis
  - Docker
---

HACKER OF THE CRYPTO（HOC）是 2026 年 12 月 5 日至 6 日交付的另一个金融靶场，形态是"真实中心化虚拟币交易所"，和 STOCK GOD 是两个独立项目，最终部署在 `http://172.16.173.140:3000`。

## 架构与端口

服务器目录：`/home/slsec/hoc-exchange`。Docker Compose 启动四个容器：

| 容器 | 作用 | 端口/暴露方式 |
| --- | --- | --- |
| `hoc-frontend-1` | 前端静态站点 + Nginx 入口 | 宿主机 `0.0.0.0:3000->80/tcp` |
| `hoc-backend-1` | Rust（Axum + Tokio）后端 API | 仅绑定 `127.0.0.1:${HOC_API_PORT}`，默认 8080 |
| `hoc-db-1` | PostgreSQL | 仅绑定 `127.0.0.1:${HOC_DB_PORT}`，默认 5432 |
| `hoc-redis-1` | Redis | 仅绑定 `127.0.0.1:${HOC_REDIS_PORT}`，默认 6379 |

- `.env` 中的端口变量：`HOC_API_PORT=8080`、`HOC_WEB_PORT=3000`、`HOC_DB_PORT=5432`、`HOC_REDIS_PORT=6379`。
- 数据库、Redis、后端都只监听本机回环地址，对外只暴露 Nginx 的 `3000` 端口。验收时检查健康接口 `GET http://172.16.173.140:3000/api/health`，返回 `{"status":"ok","db":true,"redis":true}`。

## 交付流程

这个项目在 Windows 本地开发、用 Docker Desktop 构建镜像，再通过 tar 包传到服务器：

```bash
# 本地打包源码（排除 target、node_modules、dist、.git、日志、截图和 .env）
tar -czf hoc-deliver-final.tar.gz --exclude=backend/target --exclude=frontend/node_modules \
  --exclude=frontend/dist --exclude=.git --exclude=*.log --exclude=shot-*.png \
  --exclude=./hoc-* --exclude=.env .

scp hoc-deliver-final.tar.gz slsec@172.16.173.140:/home/slsec/
ssh slsec@172.16.173.140 'tar -xzf /home/slsec/hoc-deliver-final.tar.gz -C /home/slsec/hoc-exchange'

# 本地导出镜像、服务器加载（服务器拉镜像不稳定时的常用方式）
docker save -o hoc-backend-final.tar hoc-backend:latest
scp hoc-backend-final.tar slsec@172.16.173.140:/home/slsec/
ssh slsec@172.16.173.140 'docker load -i /home/slsec/hoc-backend-final.tar'
```

部署后做了一轮完整的交付清理：

- 删除所有演示账号、演示社区代币与前端里的演示凭证；
- 前端默认进入"注册账户"，账号只能由用户自己注册产生；
- 系统做市账户标记为 `system`，不可登录，只用于提供盘口流动性；
- 运营管理员密码交接前随机重置，不写入仓库或文档；
- `docker compose down -v` 清掉旧数据后重新拉起，保证交付数据库为干净的 **Season 01 — Genesis** 种子：4 个系统用户（1 个运营 + 3 个 system 做市）、4 个市场、192 笔历史成交等；
- 用 `grep` 扫描源码和构建产物，确认没有残留 `alice@hoc`、`bob@hoc`、`HOC-demo`、`HOC-admin`、`演示账户` 等字样。

交付文档位于 `docs/range-description.md`、`docs/ctf-listing.md`，并同步到 `/home/slsec/hoc-exchange/docs/`。

## 性能验证

后端采用 Rust + Tokio 多线程、按市场/用户/池子/仓位分片锁，数据库 `synchronous_commit=off`，Nginx 开多 worker。2026-12-05 晚在 32 核服务器上做的远程压测结果：

- 48 个并发交易者：**1,695.8 ops/s**，约 **11.9 核等效**；
- 32 个逻辑核全部负载超过 20%；
- p95 延迟约 40 ms；
- 账本对账通过，全栈冒烟测试 61/61 通过。

## 踩坑记录

- 3000 端口此前在 6 月由 `slsec-forum` 使用，HOC 部署前先确认端口空闲，避免 compose 启动时冲突。
- 交付时把 `docs/`、镜像 tar、清理脚本分别通过多个压缩包同步，每次改完都要重新打包上传；注意 `--exclude=./hoc-*` 只排除临时镜像 tar，别把 `docs/hoc-*` 误删。
- 前后端两套镜像的构建与加载是分开的，`docker load` 后要用 compose 重建对应容器，否则仍在跑旧镜像。
- 数据库/Redis/后端端口在 compose 里显式绑定 `127.0.0.1`，否则 Docker 默认的 `0.0.0.0` 映射会把内部服务暴露到校园网。
