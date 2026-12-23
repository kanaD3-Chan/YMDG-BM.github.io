---
title: Boa CGI 接入原理与实现
order: 6
icon: mdi:code-braces
category:
  - 专业见习
  - Linux
tag:
  - CGI
  - Boa
  - C
---

静态页面只能返回固定内容，但在物联网终端监控、远程控制这类场景里，网页往往要动态读取设备状态，或者把参数传给底层 C 程序。**CGI（Common Gateway Interface，通用网关接口）**就是 Web 服务器和外部可执行程序之间交换数据的标准协议。

![Boa 服务器处理静态请求与 CGI 动态请求架构](./cgi/boa-cgi-arch.png)

## Boa 怎么处理 CGI 请求

当客户端请求的 URL 以 `/cgi-bin/` 开头时，Boa 内部 `alias.c` 和 `cgi.c` 会按下面流程执行：

1. 调用 `fork()` 创建子进程；
2. 通过环境变量（`REQUEST_METHOD`、`QUERY_STRING`、`CONTENT_LENGTH` 等）把 GET 参数和请求元信息传给子进程，POST 请求体则通过管道导入子进程标准输入 `stdin`；
3. 调用 `execve()` 执行对应的 C 语言 CGI 程序；
4. 把 CGI 程序的标准输出 `stdout` 重定向回 HTTP 响应通道。

也正因为 CGI 程序的 stdout 直接作为 HTTP 响应，输出内容时必须**先打印合法的 HTTP 响应头**（例如 `Content-Type: text/html; charset=utf-8`），紧跟一个空行（`\r\n\r\n`），然后才是 HTML 正文。

## 修正 ScriptAlias

前面提过，核查 `boa.conf` 时发现 `ScriptAlias /cgi-bin/` 还指向不存在的 `/home/sunsi/boa/boa/cgi-bin/`，而实际预留的 CGI 目录是 `/home/sunsi/boa/www/cgi-bin/`。上线前先改成：

```text
ScriptAlias /cgi-bin/ /home/sunsi/boa/www/cgi-bin/
```

## 写一个 C CGI 示例

下面这个 `hello.c` 读取 `REQUEST_METHOD` 和 `QUERY_STRING` 环境变量，动态返回请求方法与查询参数：

```c
#include <stdio.h>
#include <stdlib.h>

int main(void) {
  const char *method = getenv("REQUEST_METHOD");
  const char *query  = getenv("QUERY_STRING");

  printf("Content-Type: text/html; charset=utf-8\r\n\r\n");
  printf("<!DOCTYPE html><html lang=\"zh-CN\"><head>");
  printf("<meta charset=\"utf-8\"><title>Boa CGI 测试</title></head><body>");
  printf("<h2>Boa C CGI 动态响应成功</h2>");
  printf("<p>请求方法: %s</p>", method ? method : "UNKNOWN");
  printf("<p>查询参数: %s</p>", (query && *query) ? query : "(无)");
  printf("</body></html>\n");
  return 0;
}
```

编译部署到 CGI 目录并赋可执行权限：

```bash
gcc -O2 -Wall -o /home/sunsi/boa/www/cgi-bin/hello.cgi hello.c
chmod +x /home/sunsi/boa/www/cgi-bin/hello.cgi
curl "http://127.0.0.1/cgi-bin/hello.cgi?name=test&id=1"
```

> 说明：仓库里还没有放线上 CGI 程序，这一部分是标准的接入实现方案，完整流程按上图走即可。

## 安全提醒

把用户输入原样拼进 HTML 响应会带来跨站脚本（XSS）风险。后续如果上线可交互的 CGI 表单，对 `QUERY_STRING` 和 POST 负载里的 `<`、`>`、`&`、`"` 等特殊字符要做 HTML 实体转义，并严格限制输入长度，避免缓冲区溢出。
