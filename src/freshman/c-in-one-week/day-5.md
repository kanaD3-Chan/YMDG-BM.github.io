---
title: 第五天
order: 5
category:
  - 新生专区
  - C语言
---

前四天我们把虚拟机的“骨架”和“上场前准备”都做好了：初始化（`init_bf_vm`）、载入程序（`load_program`）、预处理括号（`preprocess`）。今天终于轮到主角登场——正式认识 Brainfuck 的 8 条指令，并实现 `bf_step`，让 Day 2 提到的**“取指-译码-执行”**真正跑起来。

完成今天之后，你的虚拟机就能亲手跑出 `Hello World!` 了（`v0.5`）。

## Brainfuck 的 8 条指令

Brainfuck 一共只有 8 个有效指令字符。对照我们虚拟机里的 `DP`、`data_mem` 和 `IP`，每一条的含义都非常直白：

| 指令 | 含义 | 对应的 C 操作 |
| :---: | --- | --- |
| `>` | 数据指针右移一格 | `vm->DP++` |
| `<` | 数据指针左移一格 | `vm->DP--` |
| `+` | 当前格子数值加 1 | `vm->data_mem[vm->DP]++` |
| `-` | 当前格子数值减 1 | `vm->data_mem[vm->DP]--` |
| `.` | 把当前格子的值当作 ASCII 字符输出 | `putchar(vm->data_mem[vm->DP])` |
| `,` | 从标准输入读一个字符存入当前格子 | `int ch = getchar(); ...` |
| `[` | 若当前格子为 `0`，跳到配对 `]` 的**下一条**指令 | 查 `bracket_mem` 改写 `vm->IP` |
| `]` | 若当前格子不为 `0`，跳回配对 `[` 的**下一条**指令 | 查 `bracket_mem` 改写 `vm->IP` |

除此以外，空白字符（空格、制表符 `\t`、回车 `\r`、换行 `\n`）会被直接忽略，遇到 `\0` 或 `IP >= code_size` 就停机。

::: tip 为什么 Brainfuck 的 “Hello World” 那么长？
因为没有“直接给变量赋值 72（`'H'`）”的指令，只能靠 `+` 一下一下加，或者先用 `[ ... ]` 循环做乘法凑出字符的 ASCII 码，再用 `.` 输出。
:::

## 取指 - 译码 - 执行

我们把虚拟机“**执行一条指令**”封装成 `bool bf_step(BrainfuckVM *vm)`：如果成功执行了（或跳过了空白），返回 `true`；如果已经执行完、遇到 `\0` 或 `vm == NULL`，返回 `false`。

外面的主循环就只有一句：

```c
while (bf_step(&vm))
  ;
```

每一次调用 `bf_step`，都在重复经典的三个步骤：

@startuml 取指-译码-执行循环
skinparam shadowing false

start
while (bf_step(&vm) 返回 true?) is (是)
  :检查 vm != NULL 且 IP < code_size;
  :取指 (Fetch)\ncur_ip = vm->IP++\nopcode = vm->code_mem[cur_ip];
  :译码 (Decode)\nswitch (opcode);
  :执行 (Execute)\n读写 data_mem / 移动 DP /\nIO / 改写 IP;
endwhile (否)
:程序停机;
stop
@enduml

这里有一个很精巧的细节：

```c
uint16_t cur_ip = vm->IP++;
uint8_t opcode = vm->code_mem[cur_ip];
```

我们在“取指”阶段就**先把当前位置存到 `cur_ip`，同时顺手把 `vm->IP` 加 1**：

- 对于 `>` `<` `+` `-` `.` `,` 这类普通指令，执行完后 `vm->IP` 已经指向下一条指令了，不用再操心。
- 对于 `[` 和 `]`，查 `bracket_mem` 时用 `cur_ip` 去比对原本的括号下标；一旦满足跳转条件，就直接把 `vm->IP` 覆盖成目标括号位置的 `+ 1u`。

## 按需补一点 C 语法

### 1. `bool`、`true`、`false` 与 `while` 空循环体

Day 1 提前引入的 `<stdbool.h>` 今天用上了：`bf_step` 返回 `bool`，让 `while (bf_step(&vm))` 读起来非常像自然语言——“只要还能再走一步，就继续走”。

分号 `;` 单独放在下一行，表示这个 `while` 循环没有额外的循环体，所有工作都在条件 `bf_step(&vm)` 里做完了。

### 2. `getchar()` 为什么用 `int` 接收？

```c
case ',': {
  int ch = getchar();
  vm->data_mem[vm->DP] = (ch == EOF) ? 0u : (uint8_t)ch;
  break;
}
```

- `getchar()` 成功读到字符时返回 `0 ~ 255`，读到输入结束或出错时返回特殊值 `EOF`（通常是 `-1`）。
- 如果用 `uint8_t` 或 `char` 接收，可能会分不清 `EOF` 和某个合法字节，所以**必须用 `int` 接收**。
- 后面的 `条件 ? 值A : 值B` 是**三目运算符**：如果 `ch == EOF`，就存 `0u`；否则转成 `(uint8_t)ch` 存进去。

### 3. `switch` 的多标签合并

```c
case ' ':
case '\t':
case '\r':
case '\n':
  break;
```

前面说过漏写 `break;` 会往下穿透；这里正好反过来**利用**穿透，让四个空白字符共用同一个空操作和 `break;`。

### 4. `uint8_t` 自然回绕与十六进制打印

- `data_mem` 的每个格子是 `uint8_t`（`0 ~ 255`）。执行 `+` 到 `255` 再加 1 会自然回到 `0`；执行 `-` 到 `0` 再减 1 会自然回到 `255`。这正好符合大多数 Brainfuck 程序的预期。
- 对于不认识的字节，`default:` 分支用 `0x%02x` 按**至少 2 位、不足补 0 的十六进制**打印警告，方便你排查程序里混进了什么奇怪字符。

::: note 关于括号查找和非法字符警告
- 目前 `[` 和 `]` 是通过 `for` 循环遍历 `bracket_mem[0..BP-1]` 找到配对位置的。逻辑非常直观，小到中型程序完全够快；如果你学完后感兴趣，可以自己想想怎么把它改成 `O(1)` 查表。
- 当前参考实现遇到非空白、非 8 指令的字符会在 `stderr` 打印 `Warning: Illegal opcode ...`，而不是静默忽略。后面跑带注释的 `.bf` 文件时如果看到这类警告，不用慌。
:::

## 动手实现

更新下面三个文件，虚拟机就进入 `v0.5` 了。

### `include/vm.h`

在末尾补上 `bf_step` 的函数声明：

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
bool bf_step(BrainfuckVM *vm);

#endif
```

### `src/vm.c`

引入 `<stdbool.h>`（其实 `vm.h` 已包含，这里显式写上也清晰），并在末尾加上 `bf_step`：

```c
#include "vm.h"

#include <stdbool.h>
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

bool bf_step(BrainfuckVM *vm) {
  if (vm == NULL || vm->IP >= vm->code_size) {
    return false;
  }

  uint16_t cur_ip = vm->IP++;
  uint8_t opcode = vm->code_mem[cur_ip];

  switch (opcode) {
  case '>':
    if (vm->DP + 1u >= VM_DATA_MEM_SIZE) {
      fprintf(stderr, "Error: data pointer overflow at IP=%u.\n", cur_ip);
      exit(EXIT_FAILURE);
    }
    vm->DP++;
    break;

  case '<':
    if (vm->DP == 0u) {
      fprintf(stderr, "Error: data pointer underflow at IP=%u.\n", cur_ip);
      exit(EXIT_FAILURE);
    }
    vm->DP--;
    break;

  case '+':
    vm->data_mem[vm->DP]++;
    break;

  case '-':
    vm->data_mem[vm->DP]--;
    break;

  case '.':
    putchar(vm->data_mem[vm->DP]);
    break;

  case ',': {
    int ch = getchar();
    vm->data_mem[vm->DP] = (ch == EOF) ? 0u : (uint8_t)ch;
    break;
  }

  case '[':
    if (vm->data_mem[vm->DP] == 0) {
      for (uint16_t i = 0; i < vm->BP; i++) {
        if (vm->bracket_mem[i].lbracket_ptr == cur_ip) {
          vm->IP = (uint16_t)(vm->bracket_mem[i].rbracket_ptr + 1u);
          break;
        }
      }
    }
    break;

  case ']':
    if (vm->data_mem[vm->DP] != 0) {
      for (uint16_t i = 0; i < vm->BP; i++) {
        if (vm->bracket_mem[i].rbracket_ptr == cur_ip) {
          vm->IP = (uint16_t)(vm->bracket_mem[i].lbracket_ptr + 1u);
          break;
        }
      }
    }
    break;

  case ' ':
  case '\t':
  case '\r':
  case '\n':
    break;
  case '\0':
    return false;

  default:
    fprintf(stderr, "Warning: Illegal opcode 0x%02x at IP=%u\n", opcode,
            cur_ip);
    break;
  }

  return true;
}
```

顺便看一下 `>` 和 `<` 里的边界保护：

- `vm->DP + 1u >= VM_DATA_MEM_SIZE`：防止数据指针向右越过 `data_mem` 末尾（`32767`）。
- `vm->DP == 0u`：防止无符号数 `0` 再减 `1` 绕成 `65535`（下溢）。

### `src/main.c`

把一段经典的 Brainfuck `Hello World!` 喂给我们的虚拟机：

```c
#include <stdio.h>
#include <string.h>

#include "vm.h"

int main(void) {
  BrainfuckVM vm = init_bf_vm();
  const char *hello =
      "++++++++[>++++[>++>+++>+++>+<<<<-]>+>+>->>+[<]<-]"
      ">>.>---.+++++++..+++.>>.<-.<.+++.------.--------.>>+.>++.";
  size_t len = strlen(hello);

  load_program(&vm, (const uint8_t *)hello, len);
  preprocess(&vm, vm.code_mem, vm.code_size);

  while (bf_step(&vm))
    ;

  return 0;
}
```

### 编译并运行

在项目根目录执行：

```bash
make
make run
```

零警告编译通过，终端会印出：

```text
Hello World!
```

那串看起来像天书的符号，已经被你自己亲手写的 C 语言虚拟机执行出来了！

## 小结

今天我们完成了虚拟机 `v0.5`，**虚拟机的核心引擎已经全部完工**：

- 认识了 Brainfuck 的全部 8 条指令。
- 用 `bf_step` 实现了完整的“取指-译码-执行”单步函数，并用 `while (bf_step(&vm)) ;` 驱动执行。
- 跑通了第一段真正的 Brainfuck 程序 `Hello World!`。

不过现在的程序还是写死在 `main.c` 里的。明天 Day 6，我们把 `main.c` 改造成真正的命令行工具，让它既能运行指定的 `.bf` 文件，也能直接从标准输入读入代码。
