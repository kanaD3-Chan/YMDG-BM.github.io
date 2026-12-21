---
title: 第六天
order: 6
category:
  - 新生专区
  - C语言
---

昨天我们的虚拟机已经能跑出 `Hello World!` 了，但代码还是写死在 `src/main.c` 里的——每换一段 Brainfuck 程序，都得改 C 源码再重新编译，这显然不算一个真正的解释器。

今天我们**一行都不改 `vm.h` 和 `vm.c`**，只改造 `src/main.c`，让编译出来的 `build/brainfuck` 变成一个能直接跑 `.bf` 文件、也能从标准输入读取代码的命令行工具（`v0.6`）。

## 今天要做什么

让程序支持两种用法：

```bash
./build/brainfuck ./hello.bf   # 用法 1：从文件读入程序并执行
./build/brainfuck              # 用法 2：从标准输入读入一行程序并执行
```

如果传了多余的参数（比如 `./build/brainfuck a b`），就向 `stderr` 打印用法提示并退出。

整个启动流程如下：

@startuml main 启动流程
skinparam shadowing false

start
:calloc 申请 32 KB 缓冲 prog;
if (prog == NULL?) then (是)
  :exit(1);
  stop
endif
if (argc == 1?) then (是)
  :fgets 从 stdin 读取一行到 prog;
  :n = strlen(prog);
elseif (argc == 2 && argv[1]?) then (是)
  :fopen(argv[1], "rb");
  if (fp == NULL?) then (是)
    :exit(1);
    stop
  endif
  :n = fread(prog, 1, VM_CODE_MEM_SIZE, fp);
  :fclose(fp);
else (其他参数数量)
  :打印用法提示到 stderr;
  :exit(1);
  stop
endif
:init_bf_vm -> load_program -> preprocess;
:while (bf_step(&vm)) ;;
:free(prog);
stop
@enduml

## 按需补一点 C 语法

### 1. 命令行参数：`argc` 和 `argv`

还记得 Day 1 提过的吗？今天终于把 `main` 的签名从 `int main(void)` 改成了：

```c
int main(int argc, char *argv[])
```

- `argc`（argument count）：命令行上一共有几个参数（**包括程序名本身**）。
- `argv`（argument vector）：一个字符串数组，存着每个参数的文本。
  - 直接运行 `./build/brainfuck` 时：`argc == 1`，`argv[0]` 是 `"./build/brainfuck"`。
  - 运行 `./build/brainfuck ./hello.bf` 时：`argc == 2`，`argv[1]` 就是 `"./hello.bf"`。

### 2. 动态内存：`calloc` 和 `free`

前面几天的 `BrainfuckVM` 都是直接放在栈上的局部变量。这里读入缓冲 `prog` 我们换一种方式——向**堆（heap）**申请（来自 `<stdlib.h>`）：

```c
char *prog = calloc(VM_CODE_MEM_SIZE, 1);
if (!prog)
  exit(1);
```

- `calloc(数量, 每个元素字节数)` 会向系统申请 `VM_CODE_MEM_SIZE * 1` 字节，并**自动全部清零**（相比之下 `malloc` 不会清零）。
- 申请内存可能失败，失败时返回 `NULL`，所以立刻用 `if (!prog)` 检查一下（`!prog` 等价于 `prog == NULL`）。
- 程序结束前记得 `free(prog);` 把借来的内存还回去。

### 3. 文件读写：`FILE *`、`fopen`、`fread`、`fclose`

这组函数都来自 `<stdio.h>`，用起来就像打开一本书：

```c
fp = fopen(argv[1], "rb");
if (!fp)
  exit(1);

n = fread(prog, 1, VM_CODE_MEM_SIZE, fp);
fclose(fp);
```

- `fopen(路径, 模式)`：打开文件返回一个 `FILE *` 句柄；文件不存在或打不开时返回 `NULL`。
- 为什么模式写 `"rb"`（只读二进制）而不是 `"r"`？因为我们要按**原始字节**读取文件，用 `"rb"` 可以避免在 Windows 下被自动把 `\r\n` 改成 `\n`。
- `fread(缓冲, 每块字节数, 最多读多少块, fp)`：返回**实际读到了多少块**（这里每块 1 字节，所以 `n` 就是读到的字节数）。
- `fclose(fp)`：读完及时关掉文件，释放系统资源。

### 4. 从标准输入读一行：`fgets`

没有传文件名（`argc == 1`）时，从标准输入 `stdin` 读入一行代码：

```c
fgets(prog, VM_CODE_MEM_SIZE, stdin);
n = strlen(prog);
```

`fgets` 最多读取 `VM_CODE_MEM_SIZE - 1` 个字符，遇到换行符 `\n` 或文件结尾也会停下，并且保证在末尾补上字符串结束符 `'\0'`，比老旧危险的 `gets` 安全得多。

## 动手实现

`include/vm.h` 和 `src/vm.c` 保持 Day 5 的内容不变，只需要替换 `src/main.c`：

```c
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "vm.h"

int main(int argc, char *argv[]) {
  /*
   * 用法:
   *   brainfuck ./code.bf   从文件加载代码到 ROM 并执行
   *   brainfuck             从标准输入读取代码并执行
   */
  size_t n = 0;
  FILE *fp;
  char *prog = calloc(VM_CODE_MEM_SIZE, 1);
  if (!prog)
    exit(1);

  if (argc == 1) {
    fgets(prog, VM_CODE_MEM_SIZE, stdin);
    n = strlen(prog);

  } else if (argc == 2 && argv[1]) {
    fp = fopen(argv[1], "rb");
    if (!fp)
      exit(1);

    n = fread(prog, 1, VM_CODE_MEM_SIZE, fp);
    fclose(fp);

  } else {
    fprintf(stderr, "Wrong usage, try: %s ./code.bf or %s \n", argv[0],
            argv[0]);
    exit(1);
  }

  BrainfuckVM vm = init_bf_vm();
  load_program(&vm, (uint8_t *)prog, n);
  preprocess(&vm, vm.code_mem, n);

  while (bf_step(&vm))
    ;

  free(prog);
  return EXIT_SUCCESS;
}
```

### 编译并测试两种模式

1. 编译：

```bash
make
```

2. 在项目根目录新建一个 `hello.bf`，写入：

```text
++++++++[>++++[>++>+++>+++>+<<<<-]>+>+>->>+[<]<-]>>.>---.+++++++..+++.>>.<-.<.+++.------.--------.>>+.>++.
```

3. **文件模式**运行：

```bash
./build/brainfuck ./hello.bf
```

输出：

```text
Hello World!
```

4. **标准输入模式**运行（Windows PowerShell / Linux / WSL 都可以用管道或重定向试一下）：

```bash
./build/brainfuck < ./hello.bf
```

同样会输出：

```text
Hello World!
```

5. 顺手试一下**参数数量不对**的情况：

```bash
./build/brainfuck a b
```

会向 `stderr` 打印：

```text
Wrong usage, try: ./build/brainfuck ./code.bf or ./build/brainfuck 
```

::: note 几个可以继续打磨的边界细节
当前的 `main.c` 已经完全能跑通日常的 `.bf` 程序，不过如果你仔细读代码，会发现还有几处可以做得更严谨：

- `fopen` 失败时直接 `exit(1)`，没有告诉用户“文件打不开”（可以加 `perror(argv[1])` 或 `fprintf(stderr, ...)`）。
- `fread` 最多读 `VM_CODE_MEM_SIZE` 字节，如果某个 `.bf` 文件超过 32 KB，后面会被静默截断。
- `fgets` 读到空输入（EOF）时返回 `NULL`，这里没单独判断；好在 `calloc` 已经把 `prog` 清零，`strlen(prog)` 是 `0`，不会崩。
- 交互模式下 `stdin` 同时承担“读入代码”和后续 `,` 指令的输入，如果代码里有 `,`，会继续从 `stdin` 往下读。

Day 7 整合测试时，你可以挑一两个动手改进。
:::

## 小结

今天我们完成了虚拟机 `v0.6`——它已经是一个货真价实的命令行 Brainfuck 解释器了：

- 学会了 `argc`/`argv`、`calloc`/`free`、`fopen`/`fread`/`fclose` 和 `fgets`。
- 实现了从 `.bf` 文件或标准输入加载代码并执行。

明天是最后一天 Day 7：我们把七天写的代码整体串联回顾一遍，准备几段好玩的 `.bf` 测试程序（包括带输入的程序），再看看常见的报错排查思路。
