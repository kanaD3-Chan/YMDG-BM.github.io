---
title: CTF 出题容器、私有仓库与动态端口
icon: mdi:docker
order: 6
category:
  - 运维指南
tag:
  - Docker
  - CTF
  - Registry
---

出题不只是写 Dockerfile。题目最终要变成服务器上的一个运行实例：镜像怎么传、flag 怎么注入、端口谁分配、长连接题怎么防止被人占着茅坑——这些都在聊天记录里踩过一遍。

## 私有镜像仓库 `:30310`

服务器上有一个 HTTP 明文 Docker Registry，地址是 `172.16.173.140:30310`。镜像名称通常带赛事或题目命名空间，例如：

- `172.16.173.140:30310/yu_wang_bei_zu_dui_yu_xun_lian_sai_.../hustoj-ctf:latest`
- `172.16.173.140:30310/slctf_2026_xin_sheng_ru_men_xue_xi_sai_.../kana_kernel:latest`

Windows 上的 Docker Desktop 直接 `docker pull` 会报：

```text
http: server gave HTTP response to HTTPS client
```

因为 Docker 默认要求 HTTPS。解决方法是在 `C:\Users\<用户>\.docker\daemon.json` 中加入：

```json
{
  "insecure-registries": [
    "172.16.173.140:30310"
  ]
}
```

然后重启 Docker Desktop，再执行 `docker pull 172.16.173.140:30310/...`。在 Linux 客户端上同理修改 `/etc/docker/daemon.json` 并重启 dockerd。

## 题目镜像的基本约定

从多个出题会话中反复确认的交付约定：

- flag 一律通过环境变量 `FLAG`（不同平台也可能用 `DASFLAG`、`A1CTF_FLAG` 等）在容器启动时注入，不能 `COPY` 进镜像；
- 容器内部监听端口用 `PORT` 环境变量配置，平台对外映射由平台或部署脚本决定；
- 交付物是 `docker save` 出来的 tar/tar.gz，平台用 `docker load` 导入后动态编排；
- 需要给选手的附件从容器里 `docker cp` 抠出来，不要直接打包整个镜像；
- 出题文档里写清楚容器内部端口、flag 路径和连接方式。

启动脚本里的 flag 注入示例：

```sh
if [ -n "$FLAG" ]; then
  echo "$FLAG" > /flag
  chmod 444 /flag
  unset FLAG
fi
```

注意作用域：只 `unset` 环境变量不够，如果进程本身能被读写 `/proc/self/environ` 或启动脚本把 flag 写进了可读文件，仍可能泄露。2026-09-07 的 `kana_kernel` 题就踩过这个问题——镜像启动脚本没有处理注入的 `FLAG` 环境变量，`KERNEL.ELF` 里还是 placeholder；拉下镜像后需要修脚本、重新打包再上传。

## 平台动态端口

Ret2Shell 平台会给每个题目容器动态分配宿主机端口（常见在 30000–32767 区间），题面里直接写 `172.16.173.140:<端口>`。聊天记录里出现过的实例：

| 题目/用途 | 地址/端口 | 说明 |
| --- | --- | --- |
| 链接预览（PHP） | `172.16.173.140:32419` | 平台拉起后的临时端口，部署后实测 `/?url=...` |
| 某 pwn 容器 | `172.16.173.140:30092` 等 | 随平台分配变化，不是固定服务 |
| Web 题群 | `30004`、`30024` 等 | 动态端口，重启/重出题后会变 |
| AWDP 攻击靶机 | `30001–30030` | 2026 年 6 月课程设计题面使用的一组约定端口，对应 20+10 道 Flask 题 |

因此排查题目连不上时，先在平台/容器侧确认当前映射端口，不要拿旧题面里的端口当固定值。题目容器一般只对外暴露一个端口，内部服务仅监听 `0.0.0.0:<port>`。

## Lean 4 kernel pwn 题：手动部署的长连接例子

`lean2pwn` 是为校赛出的 Lean 4 kernel pwn 题，没有走纯平台动态端口，而是直接在服务器上跑了一个常驻容器：

- 目录：`/home/slsec/lean2pwn`
- 容器名：`lean-challenge`
- 端口：`0.0.0.0:1337->1337/tcp`
- 资源限制：`--memory 2g --cpus 2 --pids-limit 256 --security-opt no-new-privileges`
- 重启策略：`--restart unless-stopped`
- flag 文件：`/home/slsec/lean2pwn/flag` 挂载进容器 `/home/ctf/flag`（只读）
- 部署脚本：`/home/slsec/lean2pwn/deploy.sh`，支持参数配置端口、资源、flag 与连接限制

题目规则是"全局同一时刻只允许一个连接作答，单次最长 10 分钟，其余按 FIFO 排队"。实现时遇到一个 Docker 网络细节：

- 原本 `ONE_TICKET_PER_IP=1` 按源 IP 限制，但 Docker 端口映射/NAT 会把所有客户端来源折叠成同一个 IP，第二个玩家会被误判为重复连接直接拒绝；
- 最终在运行容器与 `deploy.sh` 中把 `ONE_TICKET_PER_IP` 设为 `0`（全局仍然只放行一个连接，队列逻辑不变）。

如果以后做按 IP 限制的题目，记得这条：**经过 Docker bridge/NAT 后，应用看到的 `remote_addr` 常常是网关地址**，需要真实来源 IP 时得用 `externalIPs`、hostnetwork、proxy protocol 或应用层令牌区分。

## 题目容器排障清单

1. `docker ps` 看不到容器：看 `docker compose ps -a` 或 `docker ps -a`，确认是退出还是根本没创建。
2. 容器在跑但端口不通：确认平台分配/映射的宿主机端口，`ss -ltnp | grep <port>` 看监听地址是不是 `0.0.0.0`。
3. 502/超时：先在服务器 `curl http://127.0.0.1:<内部端口>` 排除应用问题，再看 Nginx/WAF/平台代理日志。
4. 题目逻辑本地能打、远程不能打：检查 `FLAG` 是否注入、启动脚本是否在正确路径写入 flag、是否 `chmod` 可读、是否被 `unset` 前已经写进文件。
5. 重新打包前记得 `docker rm -f` 测试容器，别把运行时数据卷进镜像。
