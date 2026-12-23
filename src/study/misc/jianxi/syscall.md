---
title: Linux 系统调用与文件 I/O
order: 3
icon: mdi:file-document-cog-outline
category:
  - 专业见习
  - Linux
tag:
  - Linux
  - C
  - 系统调用
---

网络服务软件的底层离不开 Linux 系统调用。这一节先跟着课堂代码 `系统调用(1).c` 把“一切皆文件”和文件描述符搞明白，再写一个真正的小程序验证 `open` / `read` / `write` / `close`。

## 系统调用与 C 标准库

**系统调用（System Call）** 是操作系统内核向用户态程序开放的受控接口层，用户代码通过它间接访问磁盘、网卡、终端等硬件资源。

查手册时按章节区分：

```bash
man 1 printf   # 系统命令
man 2 open     # 系统调用函数（open、read、write、close）
man 3 fopen    # C 标准库函数
```

以创建文件为例，C 标准库的 `fopen("./Stu.txt", "w")` 最终还是要调用内核提供的 `open` 才能真的在磁盘上建文件。可以把它类比成餐厅：

- `fopen` 像前台点单的服务员：在用户态做封装、维护缓冲区；
- `open` 像后厨的厨师：真正陷入内核态完成硬件操作。

在用户态和内核态之间频繁切换有性能开销，所以普通文件读写优先用带缓冲的标准库函数。比如 `printf("hello world");` 后面如果直接 `while(1){}`，屏幕上什么都不会输出——数据还在缓冲区里，没有触发底层 `write`。只有在这些时机才会刷新缓冲区：

- 遇到换行符 `\n`（行缓冲）；
- 缓冲区写满（全缓冲）；
- 程序 `return` 退出；
- 手动调用 `fflush`。

## 文件描述符

Linux 遵循“一切皆文件”：普通文件、目录、设备乃至后面网络编程里的 Socket 套接字，都通过一个非负整数——**文件描述符（fd）**统一操作。

每个进程都有一个从 0 到 1023 的文件描述符表，程序启动时默认打开三个：

| 宏 | 数值 | 含义 |
| --- | --- | --- |
| `STDIN_FILENO` | 0 | 标准输入 |
| `STDOUT_FILENO` | 1 | 标准输出 |
| `STDERR_FILENO` | 2 | 标准错误 |

之后每次 `open` 打开或创建文件，内核返回表中**最小且可用**的描述符编号，通常从 3 开始。关闭描述符只是释放表项，并不会把变量本身清零。

## 核心 I/O 函数

| 函数 | 头文件 | 说明 |
| --- | --- | --- |
| `int open(const char *pathname, int flags[, mode_t mode])` | `<fcntl.h>` 等 | 打开或创建文件。`flags`：`O_RDONLY` 只读 / `O_WRONLY` 只写 / `O_RDWR` 读写 / `O_CREAT` 不存在则创建；成功返回最小可用 fd，失败返回 `-1` |
| `ssize_t read(int fd, void *buf, size_t count)` | `<unistd.h>` | 从 `fd` 最多读 `count` 字节到 `buf`；成功返回实际字节数（`0` 表示到达文件尾），失败返回 `-1` |
| `ssize_t write(int fd, const void *buf, size_t count)` | `<unistd.h>` | 把 `buf` 中最多 `count` 字节写入 `fd`；成功返回写入字节数，失败返回 `-1` |
| `int close(int fd)` | `<unistd.h>` | 关闭文件描述符，释放内核文件表项 |

`mode` 只有在 `flags` 带了 `O_CREAT` 时才生效，它是一组八进制权限位，例如 `0664` 表示拥有者 `rw-`（6）、同组 `rw-`（6）、其他人 `r--`（4）。

## 课堂代码片段

### open：打开 / 创建文件

```c
#include <sys/types.h>
#include <sys/stat.h>
#include <fcntl.h>
#include <stdio.h>
#include <unistd.h>

int main(int argc, const char *argv[])
{
    // 只读打开 Stu.txt；不存在则创建，权限 0664
    int fd = open("./Stu.txt", O_RDONLY | O_CREAT, 0664);
    if (fd == -1) {
        perror("open error");
        return 0;
    }

    printf("fd=%d\n", fd);  // 通常是 3：描述符表里最小且可用的位置
    close(fd);
    printf("fd=%d\n", fd);  // 变量的值还在，只是该描述符已经关闭
    return 0;
}
```

### write 与 printf 缓冲区的区别

```c
int fd = open("./Stu.txt", O_WRONLY);
if (fd == -1) {
    perror("open error");
    return 0;
}

char buff[] = "今天周三，明天周四，后天周五，然后放假，V我50";
write(fd, buff, sizeof(buff) - 1);

printf("hello world");  // 不遇到刷新时机就不会真正输出
```

### read：连续读两次

```c
char buff[128] = {0};
int ret = read(fd, buff, sizeof(buff) - 1);
printf("ret=%d\n", ret);
printf("buff的内容：%s\n", buff);

ret = read(fd, buff, sizeof(buff) - 1);  // 已到文件尾，返回 0
printf("ret=%d\n", ret);
printf("buff的内容：%s\n", buff);
```

### main 外部传参

```c
#include <stdio.h>

int main(int argc, const char *argv[])
{
    for (int i = 0; i < argc; i++) {
        printf("第%d个参数值为：%s\n", i, argv[i]);
    }
    return 0;
}
```

`argc` 是参数个数，`argv[0]` 通常是程序自身路径，`argv[1]` 起是外部传入的实参。这样执行：

```bash
./a hello world
# 第0个参数值为：./a
# 第1个参数值为：hello
# 第2个参数值为：world
```

写接收配置参数或命令行调试工具时经常用这种方式。

## 运行验证：a.c 读取 Stu.txt

在 `~/jianxi/syscalling/` 下放一个内容为 `ciallo~`（7 字节）的 `Stu.txt`，再写 `a.c`：

```c
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/stat.h>
#include <sys/types.h>
#include <unistd.h>

int main(void) {
  int fd = open("./Stu.txt", O_RDWR);
  if (fd == -1) {
    perror("open error");
    return EXIT_FAILURE;
  }
  char buf[128] = {0};
  int ret = read(fd, buf, sizeof(buf) - 1);
  printf("ret=%d\n", ret);
  printf("buf=%s\n", buf);
  close(fd);
  return EXIT_SUCCESS;
}
```

`sizeof(buf) - 1` 是为了给字符串结尾的 `\0` 留位置。编译运行：

```bash
$ cd ~/jianxi/syscalling
$ gcc -Wall -Wextra -o a a.c && ./a
ret=7
buf=ciallo~
```

返回 7 正好是 `ciallo~` 的字节数，验证通过。
