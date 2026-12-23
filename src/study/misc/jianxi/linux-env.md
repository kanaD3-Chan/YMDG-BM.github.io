---
title: 环境搭建：WSL2 + Ubuntu 26.04
order: 1
icon: mdi:laptop
category:
  - 专业见习
  - Linux
tag:
  - Linux
  - WSL2
  - Ubuntu
---

Linux 是嵌入式开发、物联网网关和服务器后端里最常用的操作系统。这次见习的第一件事，就是在 Windows 上把 Linux 环境跑起来，并配好后续写 Shell、做系统调用实验、编译 Boa 要用的工具链。

## 虚拟机还是 WSL2？

在 Windows 上搭 Linux 环境常见有两种方式：

- **VMware Workstation / VirtualBox 虚拟机**：完整独立的 Linux 桌面，适合需要图形界面、测试内核引导流程或者做快照回滚的场景；
- **WSL2（Windows Subsystem for Linux 2）**：基于轻量级 Hyper-V 架构运行真实 Linux 内核，启动快、磁盘占用小，文件系统和宿主机互通方便。

这次见习实际用的是 **WSL2 + Ubuntu 26.04.1 LTS**，全部脚本、C 源码和 Boa 配置都放在 `~/jianxi` 下并用 Git 管理。

## 通用虚拟机安装 Ubuntu 流程

没有 WSL 环境、或者需要独立桌面时，可以在 VMware Workstation 里按下面的步骤安装：

1. **准备镜像与创建虚拟机**：从 Ubuntu 官网下载 LTS 版本 ISO；打开 VMware 选择“创建新的虚拟机”，载入 ISO。
2. **分配硬件资源**：建议至少 2 核 CPU、4 GB 内存、30~40 GB 虚拟磁盘；网络适配器选 NAT，共享宿主机上网且保持内网隔离。
3. **系统初始化安装**：依次选择语言、键盘布局、安装类型、磁盘分区（学习环境自动分区即可）、时区（`Asia/Shanghai`），并创建普通用户。
4. **安装增强工具与快照**：首次重启后安装 `open-vm-tools`，让剪贴板共享和分辨率自适应生效，并打一个初始快照，方便后面实验挂了回滚。

## 本机 WSL2 + Ubuntu 实际安装

在 Windows 终端里启用 WSL2 并安装 Ubuntu，然后进入系统核对发行版、内核和编译工具链：

```bash
# Windows PowerShell 启用并安装 WSL2 Ubuntu
wsl --set-default-version 2
wsl --install -d Ubuntu

# 进入 Ubuntu 后核对系统发行版、内核与编译工具链
$ lsb_release -a
Distributor ID: Ubuntu
Description:    Ubuntu 26.04.1 LTS
Release:        26.04
Codename:       resolute

$ uname -a
Linux HUAWEI-NOVA-11SE 6.18.33.2-microsoft-standard-WSL2 #1 SMP PREEMPT_DYNAMIC ...

$ gcc --version | head -n 1
gcc (Ubuntu 15.2.0-16ubuntu1) 15.2.0

$ bash --version | head -n 1
GNU bash, version 5.3.9(1)-release (x86_64-pc-linux-gnu)
```

## 初步环境配置

系统装好之后，依次做软件包更新、编译工具安装、确认 Shell 环境和整理工作目录。

### 1. 更新软件源并安装开发依赖

除了 C/C++ 编译链和 Make，Boa 构建还需要词法/语法分析器 `bison` 和 `flex`，顺手把网络调试用的 `curl`、`git`、`iproute2` 也装上：

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y build-essential gcc make bison flex git curl
```

### 2. 确认默认 Shell 与自动加载文件

执行 `echo $SHELL`，确认当前默认解释器是 `/bin/bash`。Linux 登录和打开终端时会自动调用两个脚本文件：

| 文件 | 作用范围 | 调用时机 |
| --- | --- | --- |
| `/etc/profile` | 对所有用户生效（当前用户、组用户、访客） | 用户登录时自动执行 |
| `~/.bashrc` | 只对当前用户生效 | 每次打开新终端时自动加载 |

`~/.bashrc` 适合放别名（`alias`）、`PATH` 和自定义环境变量。

### 3. 建立见习目录与 Git 仓库

在用户主目录下建 `~/jianxi` 作为见习练习仓库，按模块划分：

```text
~/jianxi/
├── bash.sh / bb.sh / fina.sh     # Shell 练习脚本
├── syscalling/                   # 系统调用 C 练习（a.c、Stu.txt 等）
├── boa/                          # Boa 运行目录（配置、网站根目录、日志）
└── boa-0.94.13/                  # Boa 源码
```

用 `.gitignore` 忽略编译生成的二进制文件（如 `syscalling/a`）和运行日志，形成清晰的提交历史。

### 4. 检查端口占用

后面 Boa 要监听 TCP 80 端口，先看谁占着：

```bash
ss -ltnp
```

WSL 里 `nginx.service` 默认开机自启并占用了 80 端口，部署 Boa 前需要先执行 `sudo systemctl stop nginx` 把端口释放出来。
