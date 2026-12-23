---
title: Boa 0.94.13 源码编译与部署
order: 5
icon: mdi:web
category:
  - 专业见习
  - Linux
tag:
  - Boa
  - HTTP
  - 编译
---

Boa 是一款小巧、高效、支持 HTTP/1.1 的单任务事件驱动式开源 Web 服务器，专为内存和存储空间受限的嵌入式 Linux、物联网设备以及教学环境设计。和 Apache、Nginx 这些面向高并发生产环境的大型服务器相比，Boa 二进制体积只有 120 KB 左右（本机编译产物 123,512 字节），配置简单，原生支持 CGI 动态脚本和基本 HTTP 认证。

## 源码结构

真正解压出来的源码在 `~/jianxi/boa-0.94.13/boa-0.94.13/src/`，主要模块：

| 文件 | 职责 |
| --- | --- |
| `boa.c` | 初始化配置、绑定端口并进入主事件循环 |
| `request.c` / `read.c` / `get.c` / `response.c` | HTTP 请求解析、静态文件读取与响应发送 |
| `cgi.c` / `cgi_header.c` | CGI 进程派生与响应头解析 |
| `alias.c` / `config.c` | 路径映射与 `boa.conf` 配置解析 |
| `log.c` | 访问日志与错误日志 |
| `util.c` | 通用工具函数 |

## 编译：现代环境下的源码适配

Boa 0.94.13 是 2002 年的代码，在 Ubuntu 26.04 + GCC 15 下直接编译会遇到缺工具、旧宏不兼容的问题，一共改了三处。

### 1. 安装 bison / flex 并把 yacc 映射过去

Boa 的 Makefile 需要 `yacc` 命令生成语法解析器：

```bash
sudo apt install bison flex
sudo ln -s /usr/bin/bison /usr/bin/yacc
yacc --version
```

不装的话 `make` 会报 `yacc: 命令未找到`。

### 2. 修复 `src/compat.h` 的 `TIMEZONE_OFFSET` 宏

现代 glibc 对 `tm_gmtoff` 和 `timezone` 的定义有差异，需要把 `compat.h` 中对应的宏分支改好：

```c
#ifdef HAVE_TM_GMTOFF
#define TIMEZONE_OFFSET(foo) (foo)->tm_gmtoff
#else
#define TIMEZONE_OFFSET(foo) timezone
#endif
```

### 3. 修改 `src/defines.h` 的默认根目录

```c
#define SERVER_ROOT "/home/sunsi/boa"
```

然后编译：

```bash
cd ~/jianxi/boa-0.94.13/boa-0.94.13/src
./configure && make
```

成功后在 `src/` 下生成可执行文件 `boa`。

## 运行目录与 boa.conf

在 `/home/sunsi/boa` 下搭一个干净的运行目录：

```text
/home/sunsi/boa/
├── boa/                 # 可执行文件 boa、配置文件 boa.conf、mime.types
├── www/                 # DocumentRoot 网站根目录
│   ├── index.html
│   └── cgi-bin/         # CGI 程序目录
└── log/                 # error_log、access_log
```

把 `src/` 里的 `boa.conf` 和 `mime.types` 复制到 `boa/` 下，再按自己的路径改 `boa.conf`：

| 配置项 | 默认模板值 | 本次配置值 | 作用 |
| --- | --- | --- | --- |
| `Port` | 80 | 80 | 监听 HTTP 默认端口 |
| `User` / `Group` | `nobody` / `nogroup` | `sunsi` / `sunsi` | 以普通用户身份运行 |
| `ErrorLog` | `/var/log/boa/error_log` | `/home/sunsi/boa/log/error_log` | 错误日志 |
| `AccessLog` | `/var/log/boa/access_log` | `/home/sunsi/boa/log/access_log` | 访问日志 |
| `DocumentRoot` | `/var/www` | `/home/sunsi/boa/www` | 静态网页根目录 |
| `MimeTypes` | `/etc/mime.types` | `/home/sunsi/boa/boa/mime.types` | 扩展名 MIME 映射 |
| `ScriptAlias` | `/cgi-bin/ /usr/lib/cgi-bin/` | 见下方说明 | CGI 目录映射 |

> **注意**：本次配置里 `ScriptAlias /cgi-bin/` 一开始写成了 `/home/sunsi/boa/boa/cgi-bin/`，这个目录并不存在；实际预留的 CGI 目录是 `/home/sunsi/boa/www/cgi-bin/`，上线 CGI 程序前要改成：
>
> `ScriptAlias /cgi-bin/ /home/sunsi/boa/www/cgi-bin/`

## 启动排错实录

启动 Boa 的过程基本把新手能踩的坑踩了一遍，`/home/sunsi/boa/log/error_log` 里记得清清楚楚：

| 现象 | 原因 | 解决 |
| --- | --- | --- |
| 无法绑定 80 端口 | WSL 里 `nginx.service` 默认开机自启，占用了 80 | `sudo systemctl stop nginx` 释放端口 |
| `boa.c:194 - unable to bind: Permission denied` | Linux 规定 1024 以下端口是特权端口，普通用户无权绑定 | 给可执行文件加能力位：`sudo setcap cap_net_bind_service=+ep /home/sunsi/boa/boa/boa`，搭配 `boa.conf` 里的 `User sunsi` / `Group sunsi` 启动 |
| `boa.c:226 - icky Linux kernel bug!: Success` | 直接用 root 启动时，`boa.c` 第 226 行 `if (setuid(0) != -1) DIE("icky Linux kernel bug!")` 检测退出 | 不要用 root，使用普通用户 + 能力位方式启动 |

启动时必须用 `-c` 参数**显式指向存放 `boa.conf` 的目录**：

```bash
sudo setcap cap_net_bind_service=+ep /home/sunsi/boa/boa/boa
cd /home/sunsi/boa/boa && ./boa -c /home/sunsi/boa/boa
```

`error_log` 关键记录：

```text
[23/Dec/2026:03:37:10 +0000] boa.c:194 - unable to bind: Permission denied
[23/Dec/2026:03:38:24 +0000] boa.c:226 - icky Linux kernel bug!: Success
[23/Dec/2026:03:38:43 +0000] boa: server version Boa/0.94.13
[23/Dec/2026:03:38:43 +0000] boa: starting server pid=301427, port 80
[23/Dec/2026:06:36:27 +0000] exiting Boa normally (uptime 10664 seconds)
```

静态页面验证：在 `/home/sunsi/boa/www/index.html` 放上“SLsec · 网络安全实验室”主页，分别用 `curl` 和 Edge 访问 `http://127.0.0.1/`，访问日志里都能看到正常响应：

```text
127.0.0.1 - - [23/Dec/2026:06:20:33 +0000] "GET / HTTP/1.1" 200 111638 "-" "curl/8.23.0"
127.0.0.1 - - [23/Dec/2026:06:20:58 +0000] "GET / HTTP/1.1" 304 0 "-" "... Edg/159.0.0.0"
```

服务稳定运行了 10664 秒（约 3 小时），静态站点访问验证通过。
