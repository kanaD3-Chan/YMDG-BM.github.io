---
title: Shell 编程：从语法到三个练习脚本
order: 2
icon: mdi:console-line
category:
  - 专业见习
  - Linux
tag:
  - Shell
  - Bash
---

Shell 既指用户与 Linux 内核交互的命令解释器（常见的有 `sh`、`bash`、`ash`），也指基于解释器编写的脚本语言。和 C/C++ 这种需要预处理、编译、汇编、链接生成可执行文件再运行的编译型语言不同，Shell 脚本由解释器逐行分析并执行，适合文件检查、批量处理、环境配置和服务运维。

## 基础语法

### 脚本编写与执行方式

标准的 Bash 脚本以 Shebang 行开头，指明使用的解释器：

```bash
#!/bin/bash
echo "hello world"
```

执行脚本有三种常见方式：

| 方式 | 说明 |
| --- | --- |
| `./script.sh` | 需要先 `chmod +x`，按脚本首行的 Shebang 指定的解释器执行 |
| `bash script.sh` | 显式调用 Bash 解释器，不要求执行权限 |
| `source script.sh` / `. script.sh` | 在当前 Shell 进程中加载执行，脚本里修改或 `export` 的变量会保留在当前终端 |

### 变量与引号

- 定义变量时等号两侧**不能有空格**，如 `num=10`；引用时用 `$num` 或 `${num}`。
- `readonly timer=15` 声明只读变量；`unset num` 清除变量。
- `export` 把自定义变量导出为环境变量（`env` 可查看）；想让它留在当前终端，需要 `source` 执行脚本。
- 三种引号/括号要分清：

```bash
echo "num=$num"   # 双引号：解析变量
echo 'num=$num'   # 单引号：按纯字符串输出
date=`ls`         # 反引号 / $()：把命令输出替换进来
num=10
{ num=1000; echo "{}内 num=$num"; }  # {} 在当前 Shell 执行，会影响外部
echo "{}外 num=$num"
```

`echo` 要解析 `\n`、`\t` 等转义字符时需要加 `-e`：`echo -e "hello\nworld"`。

### 预设变量与条件测试

| 类别 | 符号 / 选项 | 含义 |
| --- | --- | --- |
| 预设变量 | `$#` / `$*` | 传给脚本的参数个数 / 全部参数 |
| 预设变量 | `$0` / `$1, $2…` | 当前脚本名 / 第 1、2… 个位置参数 |
| 预设变量 | `$$` / `$?` | 当前进程 PID / 上一条命令的退出状态（0 为成功） |
| 文件测试 | `-e` / `-d` / `-f` | 路径存在 / 是目录 / 是普通文件 |
| 文件测试 | `-r` / `-w` / `-x` / `-s` | 可读 / 可写 / 可执行 / 非空 |
| 字符串测试 | `=` / `!=` / `-z` / `-n` | 相等 / 不相等 / 空串 / 非空串 |
| 数值测试 | `-eq` `-ne` `-gt` `-ge` `-lt` `-le` | 等于 / 不等 / 大于 / 大于等于 / 小于 / 小于等于 |
| 复合测试 | `&&` `||` `-a` `-o` `!` | 逻辑与 / 逻辑或 / 两侧全成立 / 任一成立 / 取反 |

> 条件测试的中括号 `[ ]` 内侧**必须保留空格**，例如 `[ -e "$filename" ]`。

字符串还支持参数扩展：

```bash
str="hehe:haha:xixi:lala"
echo "${#str}"        # 长度
echo "${str:3}"       # 从下标 3 开始截取
echo "${str:3:6}"     # 从下标 3 开始截取 6 个字符
echo "${str/:/#}"     # 替换第一个冒号
echo "${str//:/#}"    # 替换所有冒号
echo "${num:-100}"    # num 未定义或为空时返回默认值 100
echo "${num:=100}"    # 未定义时还会把 num 赋值为 100
```

## 流程控制与函数

### 条件分支：文件检测脚本 bb.sh

`bb.sh` 从键盘读入文件名，判断文件是否存在：存在就 `cat` 输出内容；不存在就 `touch` 创建，再读一行内容写进去：

```bash
#!/usr/bin/bash
read -p "enter a filename>>> " filename
if [ -e "$filename" ]; then
  cat -- "$filename"
else
  touch -- "$filename"
  read -p "file not exist, enter your content>>> " content
  echo "$content" > "$filename"
  echo "file created."
fi
```

几个细节：变量加双引号、命令后面加 `--` 结束参数解析，可以避免文件名带空格或以 `-` 开头时出问题。在 `~/jianxi/syscalling` 下执行 `bash ~/jianxi/bb.sh` 输入 `Stu.txt`，能正常输出 `ciallo~`。

### 循环与函数：bash.sh

`bash.sh` 把三类结构放在一起练了：

```bash
# 1. 扫描当前目录并按类型分类
for filename in $(ls -a); do
  if [ -d "$filename" ]; then
    echo "a directory-> $filename"
  elif [ -f "$filename" ]; then
    echo "a file-> $filename"
  else
    echo "unknown filetype -> $filename"
  fi
done

# 2. while 循环输出 1~100
i=0
while [ $i -lt 100 ]; do
  i=$((i + 1))
  echo "i=$i"
done

# 3. 带整型声明的求和函数
declare -i num1=0; declare -i num2=0
function my_add() {
  declare -i sum
  sum=$num1+$num2
  return $sum
}
read -p "enter 2 nums >>> " num1 num2
my_add $num1 $num2
echo "result: $?"
```

除了 `for` / `while`，Shell 里还有 `until`（条件为真时退出）和 `case` 多分支：

```bash
read -p "请输入 yes or no：" ans
case $ans in
  y* | Y*) echo "输入的是 yes" ;;
  n* | N*) echo "输入的是 no" ;;
esac
```

函数也可以分文件写：`01-fun.sh` 里定义 `my_add()`，在 `01-sh.sh` 里用 `source 01-fun.sh` 引入后直接调用。

> **踩坑：Bash 函数的 return 是 0~255 的退出状态码。**
> 两数之和超过 255 时 `$?` 会对 256 取模回绕。工程脚本里要返回大整数或字符串，更稳妥的做法是在函数里 `echo` 输出，调用方用 `res=$(my_add 100 200)` 捕获。

## 综合任务：目录检查与文件创建脚本

任务要求如下：

1. 检查当前家目录下是否存在 `$HOME/test` 文件夹；
2. 若不存在，提示输入 `Y` 创建并进入该目录，输入 `N` 退出；
3. 若已存在，进入该目录并提示输入文件名；如果文件已存在，提示剩余次数并要求重新输入，最多重复 3 次，满 3 次自动退出；不存在则调用函数创建后退出。

![fina.sh 综合脚本执行流程图](./shell-prog/fina-flow.png)

```bash
#!/usr/bin/bash
function create_file() {
  touch -- "$1"
  exit 0
}

if [ -d "$HOME/test" ]; then
  cd "$HOME/test"
  for i in 1 2 3; do
    read -p "enter a filename that is not exist>>> " filename
    if [ -e "$filename" ]; then
      echo "$((3 - i)) times left. try another filename."
    else
      create_file "$filename"
    fi
  done
  exit 1
else
  read -p "$HOME/test not exist. create this dir? [y/n]> " op
  case $op in
    y* | Y*) mkdir "$HOME/test"; cd "$HOME/test" ;;
    n* | N*) exit 0 ;;
    *)       exit 1 ;;
  esac
fi
```

回头再看这个脚本，还有两个可以改进的边界细节：

- 脚本进程里 `cd "$HOME/test"` 只改变脚本自身的工作目录，不会影响父终端；想保留目录切换得用 `source` 执行。
- 如果用户直接回车输入空串，`[ -e "" ]` 判假后会执行 `touch -- ""` 报错，应增加 `[ -z "$filename" ]` 判空保护。
