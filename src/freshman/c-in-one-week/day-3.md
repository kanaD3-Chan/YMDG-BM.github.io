---
title: 第三天
order: 4
category:
  - 新生专区
  - C语言
---

昨天我们把虚拟机 `v0.2` 造出来了，也通过 `init_bf_vm` 把它初始化成了一台干干净净的机器。不过现在的 `code_mem` 里全是 `0`，还没装进任何程序。

今天我们只解决一件事：**写一个 `load_program` 函数，把一段字节序列安全地载入虚拟机的指令存储区 `code_mem`**。完成这一步，虚拟机就到了 `v0.3`。

## 今天要做什么

把“装程序”这件事拆开看，其实只有四步：

1. **检查参数是否合法**：虚拟机指针是不是空的？程序缓冲是不是空的？
2. **检查程序大小**：会不会超过 `code_mem` 的容量（32 KB）？
3. **拷贝字节**：把程序数据原封不动地放进 `code_mem`。
4. **更新状态**：记录实际载入了多少字节（`code_size`），并把指令指针 `IP` 复位到 `0`，确保下次从头开始执行。

画成流程图就是这样：

@startuml load_program 流程
skinparam shadowing false

start
:接收 (vm, prog, size);
if (vm == NULL 或 (prog == NULL && size > 0)?) then (是)
  :打印错误到 stderr 并退出;
  stop
endif
if (size > VM_CODE_MEM_SIZE?) then (是)
  :打印超限错误到 stderr 并退出;
  stop
endif
if (size > 0?) then (是)
  :memcpy(vm->code_mem, prog, size);
endif
:vm->code_size = (uint16_t)size;
:vm->IP = 0;
stop
@enduml

你先不用管装进去的字符具体代表什么——它们现在只是一串等待被保存的字节。至于这些字节里怎么配对括号、怎么执行，分别留给 Day 4 和 Day 5。

## 按需补一点 C 语法

今天的 `load_program` 会把 C 语言里最核心的一批概念正式请出场。

### 1. 指针、`&` 和 `->`

昨天 `init_bf_vm` 直接返回了一个 `BrainfuckVM` 值。那 `load_program` 能不能也这么写：

```c
void load_program(BrainfuckVM vm, ...);  /* 不行！ */
```

不行。C 语言默认是**按值传递**：你把 `vm` 传进去，函数拿到的只是一份**复印件**。函数里改了 `vm.code_mem` 和 `vm.code_size`，外面的原件纹丝不动；而且每次调用都复印一份 64 KB 的结构体，也非常浪费。

解决办法是传**地址**，也就是指针：

```c
void load_program(BrainfuckVM *vm, const uint8_t *prog, size_t size);
```

- `BrainfuckVM *vm`：读作“指向 `BrainfuckVM` 的指针”，里面存的不是整台虚拟机，而是它在内存里的门牌号。
- 调用时用取地址符 `&`：写 `load_program(&vm, ...)`，意思就是“把 `vm` 的地址传进去”。
- 在函数内部，手里拿的是**结构体变量**时用点号 `.`（比如 `vm.IP`）；手里拿的是**结构体指针**时用箭头 `->`（比如 `vm->IP`、`vm->code_size`）。

### 2. `const`：承诺“只读不改”

第二个参数写成了 `const uint8_t *prog`。

这里的 `const` 告诉编译器和读者：`load_program` **只会读取** `prog` 指向的数据，不会去修改它。如果不小心在函数里改了 `prog[0]`，编译器会直接报错拦住你。

### 3. `NULL`、`if` 与错误处理

Day 1 在 `include/vm.h` 里引入的 `<stddef.h>` 提供了 `NULL`（空指针，表示“谁也不指向”）和 `size_t`（用来表示内存大小/字节数的无符号整数类型）。

一旦函数开始接收指针，就得先确认对方没有传个 `NULL` 进来：

```c
if (vm == NULL || (prog == NULL && size > 0)) {
  fprintf(stderr, "Error: invalid program buffer.\n");
  exit(EXIT_FAILURE);
}
```

这里有三个小细节：

- `||` 是逻辑“或”，`&&` 是逻辑“且”。注意 `(prog == NULL && size > 0)`：如果程序长度为 `0`（空程序），`prog` 就算传了 `NULL` 也不算错误；只有**说好了有数据，却没给地址**才报错。
- `fprintf(stderr, ...)`（来自 `<stdio.h>`）：平时 `printf` 默认输出到**标准输出 `stdout`**，报错信息写到**标准错误 `stderr`**，这样以后 Day 5/6 把程序运行结果和错误提示分开看时会更清爽。
- `exit(EXIT_FAILURE)`（来自 `<stdlib.h>`）：直接结束程序，并向操作系统返回非零状态码，表示“出错退出”。

### 4. `memcpy` 与 `strlen`

这两个函数都来自 `<string.h>`：

- `memcpy(目标地址, 源地址, 字节数)`：把一段内存原封不动地拷贝到另一段内存。
- `strlen(字符串)`：统计字符串开头到结束符 `'\0'` 之前有多少个字符。

::: tip 为什么要先判断 `if (size > 0)` 再调 `memcpy`？
按 C11 标准的规定，哪怕拷贝长度 `size` 是 `0`，只要传给 `memcpy` 的源指针是 `NULL`，也属于未定义行为。加上 `if (size > 0)` 就能干净地绕开这个坑。
:::

### 5. 强制类型转换

在 `load_program` 末尾可以看到：

```c
vm->code_size = (uint16_t)size;
```

`size` 的类型是 `size_t`，`vm->code_size` 的类型是 `uint16_t`。因为前面已经检查过 `if (size > VM_CODE_MEM_SIZE)`，此时 `size` 一定不超过 `32768`，放进 `uint16_t`（上限 `65535`）完全安全。写上 `(uint16_t)` 是明确告诉编译器“我知道自己在收窄类型，这是确认过范围的”。

同理，测试代码里把字符串 `const char *` 传给 `const uint8_t *` 参数时，也会写一次 `(const uint8_t *)sample`。

## 动手实现

接下来更新三个文件，把虚拟机推进到 `v0.3`。

### `include/vm.h`

在 `init_bf_vm` 下面加上 `load_program` 的函数声明：

```c
#ifndef BRAINFUCK_VM_H
#define BRAINFUCK_VM_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define VM_CODE_MEM_SIZE (32u * 1024u)
#define VM_DATA_MEM_SIZE (32u * 1024u)

typedef struct BrainfuckVM {
  uint16_t IP;
  uint16_t DP;
  uint8_t code_mem[VM_CODE_MEM_SIZE];
  uint8_t data_mem[VM_DATA_MEM_SIZE];
  uint16_t code_size;
} BrainfuckVM;

BrainfuckVM init_bf_vm(void);
void load_program(BrainfuckVM *vm, const uint8_t *prog, size_t size);

#endif
```

### `src/vm.c`

引入 `<stdio.h>`、`<stdlib.h>`、`<string.h>`，并实现 `load_program`：

```c
#include "vm.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

BrainfuckVM init_bf_vm(void) {
  BrainfuckVM bf_vm = {0};
  return bf_vm;
}

void load_program(BrainfuckVM *vm, const uint8_t *prog, size_t size) {
  if (vm == NULL || (prog == NULL && size > 0)) {
    fprintf(stderr, "Error: invalid program buffer.\n");
    exit(EXIT_FAILURE);
  }
  if (size > VM_CODE_MEM_SIZE) {
    fprintf(stderr, "Error: program size (%zu) exceeds code memory (%u).\n",
            size, VM_CODE_MEM_SIZE);
    exit(EXIT_FAILURE);
  }
  if (size > 0) {
    memcpy(vm->code_mem, prog, size);
  }
  vm->code_size = (uint16_t)size;
  vm->IP = 0;
}
```

### `src/main.c`

Day 6 才会接上真正的命令行和 `.bf` 文件读取。今天我们先用一段硬编码的字符串 `"++>+.<-"` 当作测试数据，验证 `load_program` 确实把字节装进了 `code_mem`：

```c
#include <stdio.h>
#include <string.h>

#include "vm.h"

int main(void) {
  BrainfuckVM vm = init_bf_vm();
  const char *sample = "++>+.<-";
  size_t len = strlen(sample);

  load_program(&vm, (const uint8_t *)sample, len);

  printf("Loaded %u bytes, IP=%u\n", vm.code_size, vm.IP);
  printf("code_mem: ");
  for (uint16_t i = 0; i < vm.code_size; i++) {
    putchar(vm.code_mem[i]);
  }
  putchar('\n');

  return 0;
}
```

顺便认识一下这里的两个小东西：

- `for (uint16_t i = 0; i < vm.code_size; i++)`：一个最常用的计数循环，从下标 `0` 走到 `vm.code_size - 1`。
- `putchar(...)`（来自 `<stdio.h>`）：一次输出一个字符，后面 Day 5 实现输出指令时还会再见到它。

::: note 为什么不用 `printf("%s", vm.code_mem)`？
因为 `code_mem` 里存的是按 `code_size` 计算长度的原始字节，并不保证结尾一定带字符串结束符 `'\0'`。如果直接当 C 字符串打印，碰巧在 `init_bf_vm` 清零时没问题；但如果以后重新加载了一段更短的程序，后面还残留着旧程序的字节，就会把旧内容也打出来。按 `code_size` 逐个输出才是最稳的。
:::

### 编译并运行

在项目根目录执行：

```bash
make
make run
```

零警告编译通过，输出如下：

```text
Loaded 7 bytes, IP=0
code_mem: ++>+.<-
```

说明 `7` 个字节已经完整地躺在 `vm.code_mem[0..6]` 里，`IP` 也被复位到了 `0`。

## 小结

今天我们完成了虚拟机 `v0.3`：

- 认识了指针、`&`、`->`、`const`、`NULL`、`fprintf(stderr, ...)`、`exit`、`memcpy` 和 `strlen`。
- 实现了带参数与边界检查的 `load_program`，能够把一段程序字节安全地载入 `code_mem`。

明天进入 Day 4：等我们往程序里加上成对的 `[` 和 `]`，虚拟机怎么知道跳过或跳回哪里？到时候我们会把括号配对表加进 `BrainfuckVM`，并写一个 `preprocess` 函数提前算好每一对括号的位置。
