---
title: 实训总结：踩过的坑与后续改进
order: 7
icon: mdi:clipboard-check-outline
category:
  - 专业见习
  - Linux
tag:
  - 总结
---

## 做了什么

围绕“环境搭建 → Shell 编程 → C 网络编程与 Boa CGI 接入”这条主线，三天里完成了从底层环境到上层服务的完整链路：

1. 在 WSL2 Ubuntu 26.04.1 LTS 上配齐 GCC 15.2、Bash 5.3、bison、flex 和 Git 仓库 `~/jianxi`；
2. 写了 Shell 交互与流程控制脚本 `bb.sh`、`bash.sh`、`fina.sh`；
3. 验证 `open` / `read` / `close` 系统调用：`a.c` 读取 `Stu.txt` 得到 `ret=7`、`buf=ciallo~`；
4. 完成 Boa 0.94.13 源码适配、部署与静态站点验证，服务稳定运行 10664 秒，返回 HTTP 200 / 304；
5. 厘清 CGI 工作机制、`ScriptAlias` 配置偏差，并写出 C 语言 CGI 接入方案。

## 踩过的坑

| 遇到的问题 | 原因 | 解决方式 |
| --- | --- | --- |
| Bash 函数 `return` 求和结果不对 | `return` 只能返回 0~255 的退出状态码，超出会回绕 | 改用 `echo` 输出，用 `$(func)` 捕获结果 |
| `make` 提示找不到 `yacc` | 系统没装兼容的语法分析器命令 | 安装 `bison` 并软链到 `/usr/bin/yacc` |
| `TIMEZONE_OFFSET` 编译报错 | 旧宏与现代 glibc 头文件差异 | 修改 `src/compat.h` 的宏分支 |
| 80 端口被占用 / 绑定无权限 | nginx 默认占用，且 1024 以下端口需要特权 | 停掉 nginx，并用 `setcap` 给 boa 授权 |
| root 启动报 `icky Linux kernel bug!` | `boa.c:226` 的 `setuid(0)` 检查触发退出 | 用普通用户 + 能力位启动 |
| `ScriptAlias` 路径不存在 | 误配成 `boa/cgi-bin` 目录 | 改为 `/home/sunsi/boa/www/cgi-bin/` |

## 还能怎么改进

- 执行 `sudo systemctl disable nginx`，并给 Boa 写一个 systemd 服务单元，开机自启和日志管理都规范起来；
- 修正 `ScriptAlias` 后，把真正的 C 语言 CGI 程序部署上线，并补齐输入校验和 HTML 转义；
- 在 `fina.sh` 里加上空输入和非法路径校验，让边界情况更稳妥；
- 给长期运行的 Boa 日志配置定时轮转（logrotate），防止日志文件无限膨胀。
