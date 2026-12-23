---
title: 专业见习：Linux、Shell 与 Boa 部署
icon: mdi:notebook-edit-outline
index: true
order: 3
dir:
  order: 3
  link: true
category:
  - 专业见习
  - Linux
tag:
  - Linux
  - WSL2
  - Shell
  - C
  - Boa
---

槽点满满的“专业见习”三天课程期间的一些杂记。

三天里从在 Windows 上装 Linux 开始，写了几个 Shell 脚本，摸了一遍 Linux 系统调用，最后从源码编译并部署了一个 Boa 0.94.13 服务器，还研究了一下怎么接 C 语言 CGI。内容不算深，但把“环境搭建 → 脚本 → 系统调用 → 网络编程 → Web 服务器”这条链路完整走了一遍。

## 环境与工具

| 项目 | 版本 / 参数 |
| --- | --- |
| 宿主机 | Windows 11（x86_64） |
| Linux 环境 | WSL2 + Ubuntu 26.04.1 LTS（resolute） |
| 内核 | 6.18.33.2-microsoft-standard-WSL2 |
| 编译器 | GCC 15.2.0 |
| Shell | GNU Bash 5.3.9（`/bin/bash`） |
| Web 服务器 | Boa 0.94.13（源码编译） |
| 版本管理 | Git 仓库 `~/jianxi` |

## 笔记目录

1. [环境搭建：WSL2 + Ubuntu 26.04](./linux-env.md)
2. [Shell 编程：从语法到三个练习脚本](./shell-prog.md)
3. [Linux 系统调用与文件 I/O](./syscall.md)
4. [网络编程基础：从主机内通信到 TCP/IP](./network-basics.md)
5. [Boa 0.94.13 源码编译与部署](./boa.md)
6. [Boa CGI 接入原理与实现](./cgi.md)
7. [实训总结：踩过的坑与后续改进](./summary.md)

<Catalog />
