---
title: 手写一个 Brainfuck 虚拟机
icon: mdi:brain
order: 2
category:
  - 杂七杂八
tag:
  - C/C++
  - Brainfuck
  - 虚拟机
  - 解释器
---

好久没手写过C代码了，于是写了一个brainfuck虚拟机练练手。

## 架构设计

直接从Brainfuck的ISA开始分析。因为brainfuck的`<` `>`这两个指令会移动一个数据指针位，所以我们需要一个`DP`。而执行代码需要指令指针，所以还需要一个`IP`。又因为brainfuck有一个特有的括号跳转，所以需要有个专门的`BP`（bracket pointer，方括号指针）用于记录括号映射表中已经使用的元素数量。

基于此，我们不用冯诺依曼架构的虚拟机，我们用哈弗架构的虚拟机，它天生就是指令和数据分开存储，实现brainfuck虚拟机特别简单。不过为了括号跳转，我专门多加了一个括号栈内存。

## 数据结构设计

出于各种考虑，这里限制内存大小如下：

```c
#define VM_CODE_MEM_SIZE (32u * 1024u)
#define VM_DATA_MEM_SIZE (32u * 1024u)
#define VM_BRACKET_MEM_SIZE (16u * 1024u)
```
基于上面，设计出这样的VM数据结构。
```c
typedef struct BrainfuckVM {
  uint16_t IP;
  uint16_t DP;
  uint16_t BP;
  uint8_t code_mem[VM_CODE_MEM_SIZE];
  uint8_t data_mem[VM_DATA_MEM_SIZE];
  BracketPair bracket_mem[VM_BRACKET_MEM_SIZE];
  uint16_t code_size;
} BrainfuckVM;
```

因为正常的brainfuck程序中括号是成对出现的，所以我定义了一个BracketPair专门用来存成对的括号指针，指向括号在程序中的位置。

```c
typedef struct BracketPair {
  uint16_t lbracket_ptr;
  uint16_t rbracket_ptr;
} BracketPair;
```

## 虚拟机行为设计

虚拟机的行为很简单，只有四个函数，分别是初始化，加载程序，预处理和虚拟机步进。

### 初始化

```c
BrainfuckVM init_bf_vm(void) {
  BrainfuckVM bf_vm = {0};
  return bf_vm;
}
```

直接初始化全0.

### 读入程序

```c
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

### 预处理

这里是全文第二值得说道的地方。预处理阶段，我让一个指针从头跑到末尾，遇到一个`[`就往栈里压，遇到成对好的`]`就凑成一对，这样就标记好了括号跳转位置。

```c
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

### 虚拟机步进

这里是虚拟机的核心，是经典的取指-译码-执行循环结构。不过循环体不在这个函数里，在哪里？后面会说。

```c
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

相信你注意到了，步进函数返回的布尔值。它会在main里派上大用。

## 组装与执行

前面我们准备好了虚拟机的必需四件套函数，接下来就可以去main里组装起虚拟机了。预期程序有两种用法：直接执行并输入brainfuck代码，或者是读入.bf文件，也就是写好的brainfuck代码文件。

先定义文件大小和文件描述符，然后分配程序内存块：

```c
  size_t n = 0;
  FILE *fp;
  char *prog = calloc(VM_CODE_MEM_SIZE, 1);
  if (!prog)
    exit(1);
```

之后做参数条件分支判断：

```c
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
```

然后组装虚拟机：

```c
  BrainfuckVM vm = init_bf_vm();
  load_program(&vm, (uint8_t *)prog, n);
  preprocess(&vm, vm.code_mem, n);

  while (bf_step(&vm))
    ;
```

bf_step返回布尔值的原因就在这里体现出来了。直接用它返回的值类型来决定是否继续执行，不需要在bf_step里套一个巨大的while循环了，不优雅且没有必要，因为step本身就只是虚拟机走一步做的事情。

跑完最后兜个底：

```c
  free(prog);
  return EXIT_SUCCESS;
```

总共两百多行代码，就实现了一个简单的 Brainfuck 虚拟机。从指令集分析、内存布局设计，到括号预处理和单步执行，算是把一个小型解释器从头到尾手搓了一遍。

好久没手写 C 了，这次练手的目的也算达到了。