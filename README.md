# dsh-batch-delete

后台定时清理 DSH **已归档会话**的插件。无手动界面。

## 行为

- 启动后开启定时器，**默认每 15 分钟**清理一次（插件页可设置，1–1440 分钟）；**首轮在一个间隔之后执行**，不在启动时立即动手，以免打扰 DSH 自身的启动操作。
- 每轮用宿主原生永久删除 `workspaceRegistry.deleteSession` 删除所有已归档会话：先停止工作、持有写锁再删，连带删除子代理与侧边对话后代，并广播官方 `workspace/session-deleted` 事件。晚到的写入无法复活已删会话。
- 仍被运行中的程序保留（占用写锁）的会话**本轮跳过、下轮重试**，后台静默，不打扰你。
- 每轮结束**清扫孤儿投影缓存**：会话已不存在的投影缓存文件会被删掉，不留残留。搜索/查询索引由宿主通过删除事件自行清理。

## 设置（插件页）

| 字段 | 默认 | 说明 |
| --- | --- | --- |
| `autoClean` | `true` | 定时清理开关；关闭后不再自动删除。 |
| `intervalMinutes` | `15` | 清理间隔（分钟），1–1440。修改后重启插件生效。 |

## 语义

**归档 = 待删除**：已归档会话会在后续定时清理中被永久删除，不可恢复。想保留的会话请不要归档。

## 安装

### 通过插件索引（推荐）

1. 在 DSH 打开「插件」，在「实验性插件」中启用 **Custom plugin indexes**；
2. 打开 **Discover**，添加索引源：`https://github.com/gaoyiping/dsh-batch-delete`；
3. 找到「归档会话定时清理」安装。

### 直接从 GitHub 安装

```text
git+https://github.com/gaoyiping/dsh-batch-delete.git#<commit>
```

（commit 见 [`index.json`](index.json) 中对应版本的 `source.commit`。）

### 本地目录安装

在「插件」页面选择本地目录安装。

## 开发与测试

```powershell
pnpm install
node --check index.js
node --check client.js
node test/host-smoke.mjs
node test/manifest-smoke.mjs
```

宿主测试使用临时 `DSH_HOME`，不会触碰真实会话数据。
