---
title: 远程访问与文件流转：SSH、RustDesk、WebDAV
icon: mdi:remote-desktop
order: 7
category:
  - 运维指南
tag:
  - SSH
  - RustDesk
  - WebDAV
  - rsync
---

服务器在校园网内，不同校区的网络策略、内网隔离和代理软件都会影响访问。聊天记录里沉淀了三套稳定的远程访问/传输方式：SSH 密钥、RustDesk 内网中继、WebDAV + rsync。

## SSH 密钥与别名

2026-09-08 从 D 盘的一个 Btrfs 分区里提取了连接 `172.16.173.140` 的密钥：

- 分区位置：磁盘 0 分区 2（约 453 GB 的 Btrfs，Windows 默认不识别）；
- 使用 WSL2 临时挂载读取 `@home/sunsi/.ssh`，把 `btrfs_id_ed25519`、`btrfs_id_rsa` 拷到 Windows 的 `%USERPROFILE%\.ssh\`；
- Windows 原先的 `id_ed25519` 等密钥被服务器拒绝，不要混用；
- 在 `%USERPROFILE%\.ssh\config` 配置别名 `slsec` 和 `172.16.173.140`，指向 `slsec@172.16.173.140`，默认使用 ed25519 密钥。

挂载 Btrfs 时注意：

- 需要管理员权限，通常通过 UAC 提权脚本执行 `wsl --mount`；
- 挂载前要确保 D 盘没有进程占用（当时是 `HelloCTF` 的 `Main.exe` 占用，结束后释放）；
- 操作完成后执行卸载并把磁盘设为 Online，确认 D 盘恢复挂载再清理临时脚本。

如果只是要读文件，尽量用只读挂载。密钥文件不要提交到仓库或贴到聊天记录里。

## RustDesk 自建中转 `hbbs` / `hbbr`

需求是手机在校园网内任意位置远程控制 Windows 主机。服务器 `172.16.173.140` 充当 RustDesk 的中继/ID 服务器：

- 目录：`/home/slsec/rustdesk`，容器 `hbbs` 与 `hbbr`，镜像 `rustdesk/rustdesk-server:latest`；
- 网络模式：`network_mode: host`（UDP 打洞和 NAT 类型判断在 bridge 模式下容易出问题）；
- 端口：`21115` TCP（NAT 类型测试）、`21116` TCP+UDP（注册/心跳/打洞）、`21117` TCP（中继）、`21118`/`21119` TCP（WebSocket，可选）；
- 启动参数用 `-k _` 强制客户端必须携带公钥，`hbbs` 用 `-r 172.16.173.140:21117` 指定中继地址；
- 公钥位置：`~/rustdesk/data/id_ed25519.pub`，写入各客户端后生效，**不要弄丢 `id_ed25519` 私钥**，否则所有客户端都要重配；
- 防火墙/路由器如果启用需放行 21115–21119 TCP 与 21116 UDP；当时服务器没开 firewalld/ufw，靠应用层密钥挡住未授权客户端。

客户端配置：

- 被控端 Windows 在 `RustDesk2.toml` 中配置 `custom-rendezvous-server = '172.16.173.140'`、`key = '<公钥>'`，并设置固定密码、安装为服务；
- 手机端填同样的 ID 服务器与 Key，再输入被控端 ID 与固定密码。

实际验证：手机在 `10.41.x.x`、PC 在 `10.42.x.x`，两个不同校园网段都能注册到 `hbbs`，连接走 `hbbr` 中继（日志显示 `Both are raw`），说明校园网跨网段到服务器的路由是通的。延迟和画质受中继带宽影响，必要时调 `LIMIT_SPEED`。注意 `RustDesk2.toml` 里的 `local-ip-addr` 曾记录成 Clash TUN 地址 `198.18.0.1`，不影响中继，但同局域网直连时可能要改回真实内网地址。

后续又有其他机器（例如 12 月的 Arch 主机）复用这套 RustDesk 中转，说明中继服务被当成了实验室的基础设施。由于服务器在校园网内且中继对校园网开放，建议后续按校园网段加 nftables 白名单，避免被校外或陌生设备白嫖带宽。

## WebDAV 与 rsync 媒体同步

服务器 `172.16.173.140:28080` 上跑着 WebDAV，路径前缀 `/mdav/`，挂载目录是服务器上的 `/mnt/data/.media`。曾用这个服务把本地 `E:\backup\movie` 下的大体积影片迁到服务器：

- WebDAV 地址：`http://172.16.173.140:28080/mdav/`
- 访问账号在聊天记录中出现过，密码与账号不写入文档；
- 用 WebDAV 客户端或脚本 `PUT` 时遇到 `409 Conflict`、单文件 79.6 GB 失败等问题，说明大文件不适合直接走 WebDAV；
- 最终改用 WSL 里的 `rsync` 直接走 SSH 同步到 `/mnt/data/.media/`，参数包括 `-av --partial --inplace --human-readable --info=progress2,stats --timeout=600 --size-only`；
- 首次 SSH 登录服务器报 `Permission denied (publickey)`，原因是 WSL 里没有放密钥；把密钥配上后恢复正常；
- 同步脚本放在 WSL 的 `~/bin/rsync_movies.sh`（及 `.py` 辅助），支持 `--verify` 校验、`--include-top` 指定单个目录、断点续传；最终服务器端 `.media` 有 1,358 个文件，其中一部分是之前通过其他途径传上去的动画。

经验：

- 大量/大文件传输优先 `rsync`，不要依赖 WebDAV 的 `PUT` 大文件支持；
- 用 `--size-only` 可以跳过已传且大小一致的文件，但需要接受"同大小不同内容"的风险；重要文件加 `--verify` 或校验哈希；
- 传输前确保 WSL / Windows 的 SSH 密钥就位，避免长传输跑到一半才发现认证失败；
- 服务器 `/mnt/data` 空间和挂载点要提前 `df -h` 确认。

## 其他远程入口

- **AstrBot WebUI**：`http://172.16.173.140:6185`，见"零散服务"文档。
- **writeup-platform 控制台**：`http://172.16.173.140:3001/login`。
- **SMTP 中继**：Claude Code 的历史记录里出现过 25 端口的邮件中继需求，服务器监听列表里也能看到 `0.0.0.0:25`；具体授权码/转发规则属于敏感配置，施工前先确认服务现状。
