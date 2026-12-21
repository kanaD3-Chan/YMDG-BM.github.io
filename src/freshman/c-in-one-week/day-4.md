---
title: 第四天
order: 5
category:
  - 新生专区
  - C语言
---

昨天我们已经能通过 `load_program` 把一段程序装进 `code_mem` 了。接下来你马上会碰到一个绕不开的问题：程序里的 `[` 和 `]` 是用来组成循环、并且**可以多层嵌套**的。执行时一旦遇到 `[` 需要往前跳，或者遇到 `]` 需要往回跳，虚拟机怎么立刻知道对应的另一半在哪？

当然可以每次跳的时候临时扫一遍代码，但这既麻烦又慢；更好的办法是在执行之前**先扫描一遍程序，把每一对 `[` 和 `]` 的下标提前配好对存起来**。

今天我们做两件事：

1. 在 `BrainfuckVM` 里加上存放括号配对表的字段（`BracketPair`、`bracket_mem` 和 `BP`）。
2. 实现 `preprocess` 函数，用**栈**完成嵌套括号的配对检查。

完成这一步，虚拟机就到了 `v0.4`。

## 今天要做什么

假如程序里出现了一段嵌套括号：

```text
下标:  0  1  2  3  4  5  6  7  8
字符:  +  [  >  [  <  -  ]  -  ]
```

肉眼很容易看出来：下标 `3` 的 `[` 和下标 `6` 的 `]` 是一对，下标 `1` 的 `[` 和下标 `8` 的 `]` 是一对——规律就是**后出现的左括号，先遇到对应的右括号**（后进先出，LIFO）。

这恰好是**栈**最拿手的工作。`preprocess` 的核心流程如下：

@startuml preprocess 流程
skinparam shadowing false

start
:初始化 stack[]、sp = 0、vm->BP = 0;
:从 i = 0 扫描到 size - 1;
while (还有未扫描的字节?) is (是)
  if (prog[i] 是 '['?) then (是)
    :检查 bracket_mem 和 stack 是否溢出;
    :在 bracket_mem[BP] 记录左括号位置 i;
    :把编号 BP 压入 stack，BP++;
  elseif (prog[i] 是 ']'?) then (是)
    if (sp == 0?) then (是)
      :goto err（多余的右括号）;
      stop
    endif
    :弹出栈顶编号 pair_idx = stack[--sp];
    :在 bracket_mem[pair_idx] 记录右括号位置 i;
  endif
endwhile (否)
if (sp > 0?) then (是)
  :goto err（有左括号未闭合）;
  stop
endif
:预处理完成，返回;
stop
@enduml

顺着上面的 `+[>[<-]-]` 走一遍，你会瞬间看懂：

| `i` | `prog[i]` | 动作 | `stack`（存的是配对表编号） | `sp` | `BP` | `bracket_mem` |
| ---: | :---: | --- | --- | ---: | ---: | --- |
| 1 | `[` | 新开 `pair 0`，记左括号 `1`，编号 `0` 入栈 | `[0]` | 1 | 1 | `0: (1, ?)` |
| 3 | `[` | 新开 `pair 1`，记左括号 `3`，编号 `1` 入栈 | `[0, 1]` | 2 | 2 | `0: (1, ?)`, `1: (3, ?)` |
| 6 | `]` | 弹栈得到 `1`，补上 `pair 1` 右括号 `6` | `[0]` | 1 | 2 | `0: (1, ?)`, `1: (3, 6)` |
| 8 | `]` | 弹栈得到 `0`，补上 `pair 0` 右括号 `8` | `[]` | 0 | 2 | `0: (1, 8)`, `1: (3, 6)` |

扫描结束时 `sp == 0`，说明所有括号都严丝合缝地配对了。

## 按需补一点 C 语法

### 1. 结构体数组与嵌套访问

我们先把“一对括号”打包成一个小结构体 `BracketPair`：

```c
typedef struct BracketPair {
  uint16_t lbracket_ptr;
  uint16_t rbracket_ptr;
} BracketPair;
```

再把它作为数组塞进 `BrainfuckVM`，并加一个 `BP`（Bracket Pointer）记录目前已经存了多少对括号：

```c
#define VM_BRACKET_MEM_SIZE (16u * 1024u)
```

- 既然程序区最大只有 `32 KB`，理论上最多也就 `16 K` 对括号（每对至少占 2 个字节）。
- 访问时，`vm` 是指针所以用 `->`，`bracket_mem[i]` 已经是具体的 `BracketPair` 结构体变量所以用 `.`，连起来就是：

```c
vm->bracket_mem[vm->BP].lbracket_ptr = (uint16_t)i;
```

### 2. 用数组手搓一个栈：`sp++` 与 `--sp`

C 标准库没有现成的栈类型，但只需要一个数组加一个栈顶下标 `sp`：

```c
uint16_t stack[VM_BRACKET_MEM_SIZE];
uint16_t sp = 0;
```

这里约定 `sp` 永远指向“**下一个空位**”：

- **入栈**：`stack[sp++] = vm->BP++;`
  - 后缀 `++` 是**先使用当前值，再加 1**。
  - 也就是先执行 `stack[sp] = vm->BP`，再让 `sp` 和 `vm->BP` 各自加 `1`。
- **出栈**：`uint16_t pair_idx = stack[--sp];`
  - 前缀 `--` 是**先减 1，再使用新值**。
  - 因为 `sp` 指向空位，必须先退回一格才能读到真正的栈顶元素。

### 3. `switch`、`case` 和花括号作用域

匹配单个字符时，`switch` 比一长串 `if ... else if ...` 更直观：

```c
switch (prog[i]) {
case '[':
  ...
  break;
case ']': {
  if (sp == 0) {
    goto err;
  }
  uint16_t pair_idx = stack[--sp];
  vm->bracket_mem[pair_idx].rbracket_ptr = (uint16_t)i;
  break;
}
default:
  break;
}
```

两个初学者很容易踩的坑：

- **别漏掉 `break;`**，否则代码会继续往下“穿透”执行下一个 `case`。
- **为什么 `case ']':` 后面加了一对 `{}`？** 因为在 C11 标准里，`case` 标签后面不能紧跟变量声明（比如 `uint16_t pair_idx = ...;`）。用花括号包出一个小作用域，既符合 C11 规范，也限制了 `pair_idx` 的可见范围。

### 4. `goto err;`：统一错误出口

你可能听过“不要乱用 `goto`”——乱跳确实会把代码搞成意大利面。但在 C 语言里，**函数内部把多处相同错误集中跳到末尾的 `err:` 标签**是非常常见、也非常干净的写法。

这里有两种不同的括号错误：

1. 遇到 `]` 时栈是空的（右括号多出来了）。
2. 全部扫完后 `sp > 0`（左括号没闭合）。

两处都 `goto err;`，共用末尾同一段报错与退出逻辑，不用把相同的 `fprintf` 和 `exit` 复制两遍。

## 动手实现

接下来更新三个文件，把虚拟机推进到 `v0.4`。

### `include/vm.h`

加入 `VM_BRACKET_MEM_SIZE`、`BracketPair`、`BP`、`bracket_mem`，以及 `preprocess` 的声明：

```c
#ifndef BRAINFUCK_VM_H
#define BRAINFUCK_VM_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#define VM_CODE_MEM_SIZE (32u * 1024u)
#define VM_DATA_MEM_SIZE (32u * 1024u)
#define VM_BRACKET_MEM_SIZE (16u * 1024u)

typedef struct BracketPair {
  uint16_t lbracket_ptr;
  uint16_t rbracket_ptr;
} BracketPair;

typedef struct BrainfuckVM {
  uint16_t IP;
  uint16_t DP;
  uint16_t BP;
  uint8_t code_mem[VM_CODE_MEM_SIZE];
  uint8_t data_mem[VM_DATA_MEM_SIZE];
  BracketPair bracket_mem[VM_BRACKET_MEM_SIZE];
  uint16_t code_size;
} BrainfuckVM;

BrainfuckVM init_bf_vm(void);
void load_program(BrainfuckVM *vm, const uint8_t *prog, size_t size);
void preprocess(BrainfuckVM *vm, const uint8_t *prog, size_t size);

#endif
```

::: note 现在的虚拟机有多大？
新增的 `bracket_mem` 有 `16384` 个 `BracketPair`，每个占 `4` 字节，一共 `64 KB`。加上原本的 `code_mem`（32 KB）、`data_mem`（32 KB）和 4 个 `uint16_t`（8 字节），整台 `BrainfuckVM` 现在是 **131080 字节**（约 128 KB）。`preprocess` 里的局部数组 `stack` 占 **32 KB**。在现代桌面的默认栈大小下都没问题。
:::

### `src/vm.c`

在 `load_program` 后面加上 `preprocess`：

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

void preprocess(BrainfuckVM *vm, const uint8_t *prog, size_t size) {
  uint16_t stack[VM_BRACKET_MEM_SIZE];
  uint16_t sp = 0;

  if (vm == NULL || (prog == NULL && size > 0) || size > VM_CODE_MEM_SIZE) {
    fprintf(stderr, "Error: invalid program for preprocessing.\n");
    exit(EXIT_FAILURE);
  }

  vm->BP = 0;

  for (size_t i = 0; i < size; i++) {
    switch (prog[i]) {
    case '[':
      if (vm->BP >= VM_BRACKET_MEM_SIZE || sp >= VM_BRACKET_MEM_SIZE) {
        fprintf(stderr, "Error: bracket table overflow.\n");
        exit(EXIT_FAILURE);
      }
      vm->bracket_mem[vm->BP].lbracket_ptr = (uint16_t)i;
      stack[sp++] = vm->BP++;
      break;

    case ']': {
      if (sp == 0) {
        goto err;
      }
      uint16_t pair_idx = stack[--sp];
      vm->bracket_mem[pair_idx].rbracket_ptr = (uint16_t)i;
      break;
    }

    default:
      break;
    }
  }

  if (sp > 0) {
    goto err;
  }

  return;

err:
  fprintf(stderr, "Illegal bracket pair, check your brainfuck code.\n");
  exit(EXIT_FAILURE);
}
```

### `src/main.c`

用我们刚才推演过的 `"+[>[<-]-]"` 测试一下，看看配对结果是不是和表格完全一致：

```c
#include <stdio.h>
#include <string.h>

#include "vm.h"

int main(void) {
  BrainfuckVM vm = init_bf_vm();
  const char *sample = "+[>[<-]-]";
  size_t len = strlen(sample);

  load_program(&vm, (const uint8_t *)sample, len);
  preprocess(&vm, vm.code_mem, vm.code_size);

  printf("Loaded %u bytes, found %u bracket pair(s):\n", vm.code_size, vm.BP);
  for (uint16_t i = 0; i < vm.BP; i++) {
    printf("  pair %u: '[' at %u <-> ']' at %u\n", i,
           vm.bracket_mem[i].lbracket_ptr, vm.bracket_mem[i].rbracket_ptr);
  }
  printf("sizeof(vm) = %zu bytes\n", sizeof(vm));

  return 0;
}
```

### 编译并运行

在项目根目录执行：

```bash
make
make run
```

零警告编译通过，输出如下：

```text
Loaded 9 bytes, found 2 bracket pair(s):
  pair 0: '[' at 1 <-> ']' at 8
  pair 1: '[' at 3 <-> ']' at 6
sizeof(vm) = 131080 bytes
```

你还可以顺手把 `sample` 改成 `"+[[>]"` 或 `"+>]<"` 重新编译运行，验证程序能不能正确报出 `Illegal bracket pair, check your brainfuck code.`。

## 小结

今天我们完成了虚拟机 `v0.4`：

- 在 `BrainfuckVM` 中加入了 `BracketPair`、`bracket_mem` 和 `BP`。
- 用数组手搓栈、配合 `switch` 和 `goto err;` 实现了 `preprocess`，提前把嵌套括号全部配对校验完毕。

到这里，运行前的准备工作已经全部到位。明天 Day 5 就是最激动人心的一步：正式认识 Brainfuck 的 8 条指令，写下 `bf_step`，让虚拟机真正“取指-译码-执行”跑起来！
