---
title: 第二天
order: 3
category:
  - 新生专区
  - C语言
---

在上一页我们准备好了基础环境之后，我们就可以开始着手设计VM了。VM有一个很经典的执行架构，即“取指-译码-执行”架构。我们的虚拟机也会采用这一经典架构，因为它足够简单，我们用一天的时间完全就能够理解它。

## 在冯·诺伊曼架构之外

冯·诺伊曼架构的计算机我们可能已经比较熟悉，而对于我们的brainfuck虚拟机，由于它有对于数据指针的专门操作指令，而预期上，我们并不太希望它修改自己的代码，所以我们采用另一种经典计算机架构——哈佛架构。它将指令与数据分开存储，很适合我们的brainfuck虚拟机用。

## 今天要做什么

在真正让虚拟机“跑起来”之前，得先把它需要哪些部件定下来，并给它做一个“上电复位”——也就是把所有寄存器和内存都清零，确保它每次启动都处在确定的初始状态。

按哈佛架构的思路，我们的虚拟机第一版只需要下面几样东西：

@startuml BrainfuckVM 架构
skinparam shadowing false

package "BrainfuckVM" {
  package "寄存器 / 元数据" {
    rectangle "IP（指令指针）\nuint16_t" as ip
    rectangle "DP（数据指针）\nuint16_t" as dp
    rectangle "code_size（程序长度）\nuint16_t" as size
  }

  package "两块独立内存（哈佛架构）" {
    rectangle "code_mem\n32 KB 指令存储区（ROM）" as code
    rectangle "data_mem\n32 KB 数据存储区（RAM）" as data
  }
}

ip --> code : 指向下一条指令
dp --> data : 指向当前数据格
size --> code : 标记已载入字节数
@enduml

每一项的职责都很清楚：

- `code_mem`：存放准备执行的程序代码，容量 32 KB。
- `data_mem`：程序运行过程中读写数据的空间，容量也是 32 KB，每一格占 1 字节。
- `code_size`：记录 `code_mem` 里实际载入了多少字节的代码，避免虚拟机执行到没装程序的空白区域。
- `IP`（Instruction Pointer）：指令指针，保存“下一条要执行的指令在 `code_mem` 里的下标”。
- `DP`（Data Pointer）：数据指针，保存“当前正在操作的数据格在 `data_mem` 里的下标”。

至于“取指-译码-执行”的细节和 Brainfuck 具体的指令含义，我们留到后面逐步展开：Day 3 往 `code_mem` 里装程序，Day 4 补上循环跳转所需的结构，Day 5 再写执行循环。**今天只完成两件事：定义这台虚拟机的结构体，以及写一个把它初始化好的函数 `init_bf_vm`。**

## 按需补一点 C 语法

要把上面的示意图翻译成 C 代码，今天只需要认识下面这几个语法点。

### 1. 宏常量 `#define`

```c
#define VM_CODE_MEM_SIZE (32u * 1024u)
#define VM_DATA_MEM_SIZE (32u * 1024u)
```

`#define` 会在编译前做文本替换，以后代码里写到 `VM_CODE_MEM_SIZE`，编译器实际看到的就是 `(32u * 1024u)`，也就是 `32768`。

为什么要这么写，而不是到处直接填 `32768`？

- **可读性更好**：一眼就能看出这是“指令内存大小”。
- **方便修改**：以后想把内存改成 64 KB，只改这一行就行，不用满项目找数字。
- **数字后面的 `u`**：表示这是一个无符号整数（unsigned），和后面要用来存数组大小/下标的无符号类型更匹配。
- **外层的括号**：宏是纯文本替换，加括号能避免以后在表达式里出错。

### 2. 固定宽度整数：`uint8_t` 和 `uint16_t`

Day 1 已经在 `include/vm.h` 里引入了 `<stdint.h>`，今天就派上用场了：

- `uint8_t`：严格占 **1 字节**（8 位）的无符号整数，取值范围 `0 ~ 255`。用来做 `code_mem` 和 `data_mem` 的每个格子非常合适。
- `uint16_t`：严格占 **2 字节**（16 位）的无符号整数，取值范围 `0 ~ 65535`。我们的两块内存都是 `32768` 字节，用 `uint16_t` 来存 `IP`、`DP`、`code_size` 绰绰有余，也不用担心变成负数。

相比之下，普通的 `int` 或 `char` 在不同平台、不同编译器下长度或符号性可能有差异；做虚拟机这类底层程序时，明确宽度能少踩很多坑。

### 3. 数组与结构体 `typedef struct`

数组可以申请一整片连续的同类格子：

```c
uint8_t data_mem[VM_DATA_MEM_SIZE];
```

这行声明了 `32768` 个连续的 `uint8_t` 格子，下标从 `0` 到 `32767`。

但虚拟机同时有寄存器、长度、两块内存，如果零散地放在一堆全局变量里，管理起来会很乱。C 语言用 `struct`（结构体）把相关的数据打包成一个整体，再用 `typedef` 给这个类型起一个简洁的名字：

```c
typedef struct BrainfuckVM {
  uint16_t IP;
  uint16_t DP;
  uint8_t code_mem[VM_CODE_MEM_SIZE];
  uint8_t data_mem[VM_DATA_MEM_SIZE];
  uint16_t code_size;
} BrainfuckVM;
```

有了它，以后只要写 `BrainfuckVM vm;`，就相当于一次性创建了一整台虚拟机实例。访问里面的成员用点号 `.`，比如 `vm.IP`、`vm.DP`、`vm.code_size`。

### 4. 结构体零初始化 `{0}`

在函数内部直接写：

```c
BrainfuckVM bf_vm;
```

C 语言**不会**自动帮你清零里面的内容——`IP`、`DP` 和两块内存里可能全是上一次留在内存中的随机垃圾值。

只要加上 `= {0}`：

```c
BrainfuckVM bf_vm = {0};
```

C 标准保证：显式只给第一个成员赋 `0`，其余所有成员（包括整个 `code_mem` 和 `data_mem` 数组）都会自动被初始化为 `0`。

### 5. 声明放头文件，实现放源文件

Day 1 搭好的目录结构今天第一次真正配合起来：

- `include/vm.h` 里放**类型定义**和**函数声明**（告诉其他 `.c` 文件：“有 `BrainfuckVM` 这个类型，也有 `init_bf_vm` 这个函数可以调用”）。
- `src/vm.c` 里放**函数定义**（具体怎么把虚拟机初始化出来）。
- `src/main.c` 只要 `#include "vm.h"`，就能创建并初始化虚拟机。

## 动手实现

接下来我们逐个更新 Day 1 建好的三个文件，完成虚拟机的 `v0.2`。

### `include/vm.h`

把 `include/vm.h` 改成下面这样：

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

#endif
```

说明：

- `BrainfuckVM init_bf_vm(void);` 是一条**函数声明**，末尾有分号。`void` 表示不接收参数，返回值类型是 `BrainfuckVM`，也就是直接把初始化好的虚拟机“交还”给调用者。
- 这里暂时只声明今天要用的 `init_bf_vm`。`load_program`、`preprocess`、`bf_step` 等到后面几天真正实现它们时再逐个往这里加。

### `src/vm.c`

把 `src/vm.c` 改成下面这样：

```c
#include "vm.h"

BrainfuckVM init_bf_vm(void) {
  BrainfuckVM bf_vm = {0};
  return bf_vm;
}
```

非常简洁，只有三行：

1. 定义一个局部的 `BrainfuckVM` 变量 `bf_vm`，用 `= {0}` 把所有寄存器、长度和两块 32 KB 内存全部清零。
2. `return bf_vm;` 把它返回给调用方。

::: tip 为什么这里不用指针？
你可能会在别的 C 代码里看到 `void init_bf_vm(BrainfuckVM *vm)` 这种传指针的写法。今天先用值返回，是为了先把注意力放在结构体本身上，不提前把指针扯进来。明天写 `load_program` 时，我们就会正式开始用指针操作虚拟机。
:::

### `src/main.c`

把 `src/main.c` 改成下面这样，用来测试虚拟机是否正常创建、清零：

```c
#include <stdio.h>

#include "vm.h"

int main(void) {
  BrainfuckVM vm = init_bf_vm();

  printf("VM initialized!\n");
  printf("IP=%u, DP=%u, code_size=%u\n", vm.IP, vm.DP, vm.code_size);
  printf("sizeof(vm) = %zu bytes\n", sizeof(vm));

  return 0;
}
```

这里有三个新面孔：

- `#include "vm.h"`：引进我们自己的头文件，这样 `main.c` 才知道 `BrainfuckVM` 和 `init_bf_vm`。
- `%u`：告诉 `printf` 按无符号十进制整数打印（对应 `IP`、`DP`、`code_size`）。
- `sizeof(vm)` 和 `%zu`：`sizeof` 可以在编译期算出这个变量占多少字节，它的结果类型是 `size_t`（来自 `<stddef.h>`），对应的 `printf` 格式符是 `%zu`。

::: note 关于虚拟机占用的栈空间
算一下账：`code_mem`（32768）+ `data_mem`（32768）+ 3 个 `uint16_t`（6）= **65542 字节**（约 64 KB）。在 `main` 函数里局部变量放在栈上，普通系统默认栈大小通常在 1 MB（Windows）到 8 MB（Linux）之间，放一台虚拟机完全没问题，但不要在深层递归函数里反复创建这么大的局部变量。
:::

### 编译并运行

在项目根目录执行：

```bash
make
make run
```

如果一切正常，编译应该没有任何警告和报错，运行输出如下：

```text
VM initialized!
IP=0, DP=0, code_size=0
sizeof(vm) = 65542 bytes
```

`IP`、`DP`、`code_size` 全部是 `0`，整台虚拟机占 `65542` 字节——和我们算出来的完全一致。

## 小结

今天我们完成了虚拟机 `v0.2`：把哈佛架构下的寄存器和两块独立内存定义成了 `BrainfuckVM` 结构体，并实现了上电清零的 `init_bf_vm`。

不过现在的虚拟机还是一台“空壳”，`code_mem` 里什么都没有。明天我们来写 `load_program`，把程序装进去——到时候也会顺理成章地认识 C 语言里最重要的概念之一：**指针**。
