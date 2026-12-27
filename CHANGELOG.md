# Changelog

## 0.3.4

- 修复后台清理后侧栏“未分组”幽灵行：冷删除不产生 `session/disposed`，清理成功后由宿主补发 `api-session/removed`（含后代与已删项），连接页面立即掉行，无需刷新。

## 0.3.3

- 修复设置“暂不可用”：宿主设置表单只暴露含 `volatile` 字段的 schema，将 `autoClean` / `intervalMinutes` 标记为 volatile。
- 配置改为活引用读取，定时器自重排（`setTimeout`）；间隔与开关的修改于下一周期生效，无需重启。

## 0.3.2

- 加回最小客户端半区：在插件页注册 `plugins.bundle.config` 设置表单（`autoClean` 开关 + `intervalMinutes` 数字），通过 `ctx.configForms` 从宿主 Config schema 派生并写回。修复“插件页没有地方设置”。
- 清理器本体仍在宿主后台运行，无手动操作界面。

## 0.3.1

- 修复激活失败：cordis 以第二个参数向函数式插件传入配置（`apply(ctx, config)`），改为从该参数读取，不再访问受守卫的 `ctx.config`。

## 0.3.0

- 改为纯后台定时清理：启动后开定时器，默认每 15 分钟（插件页可设，1–1440）用原生 `deleteSession` 清理已归档会话；首轮在一个间隔后执行，不在启动时立即动手。
- 仍被运行程序保留的会话本轮跳过、下轮重试；每轮清扫孤儿投影缓存（会话已不存在的缓存文件），不留残留。
- 移除侧栏手动按钮、弹窗与宿主批量路由（不再需要手动操作），删除客户端半区。
- 新增 Config schema（`autoClean` / `intervalMinutes`），插件页可设置；新增依赖 `@deepseek-ai/schemastery`。
- 显示名更新为“归档会话定时清理 / Scheduled archived-session cleanup”。

## 0.2.1

- 宿主端删除前检查会话存储：仍被页面保留的活会话返回专门原因 `open`（“还在页面里开着，请先关闭”），不再误报“另一个进程正在使用”。
- 客户端批量删除成功后调用 `ctx.sessions.refresh()`：冷会话删除不产生 `api-session/removed` 推送，主动重读宿主目录，侧栏立即掉行，无需手动刷新（修复“未分组”幽灵行）。
- 双语文案与两个冒烟测试同步更新。

## 0.2.0

- 删除改走宿主原生永久删除 `workspaceRegistry.deleteSession`：先停止会话工作、持有写锁再删，晚到的写入无法复活已删会话（修复“删了又冒出来”）。
- 连带删除会话的子代理与侧边对话后代；宿主广播 `workspace/session-deleted`，其他所有者同步清理；侧栏掉行由宿主 `session/disposed → api-session/removed` 自动完成。
- 移除直接删文件、注册表 detach/unarchive 兜底、手动广播 `api-session/removed`，以及投影缓存延时清扫（`DSH_BATCH_DELETE_SWEEP_DELAYS` 不再生效）。
- 保留插件自身策略：仅归档可删、投影缓存显示运行中则跳过、逐项结果与失败重试。
- 新增逐项失败原因：子代理不可单独删（origin）、存储后端不支持（unsupported）、其他进程占用（owned）；释放超时归入 running。
- `engines.dsh` 提升到 `^0.4.0-rc.1`。

## 0.1.0

- 首个版本：侧栏底部「批量删除归档」入口、已归档会话多选列表、批量删除进度与逐项结果。
- 宿主路由 `POST /dsh-batch-delete/batch` 只处理已归档会话，跳过运行中会话，兼容新旧两种会话 ID。
- 删除后更新工作区注册表并广播 `api-session/removed`，侧栏立即移除对应行。
- 弹窗通过插槽系统提供的 document portal 挂到 `document.body`，避免窄屏侧栏抽屉遮挡；补齐焦点循环、焦点回收、Escape 和焦点可见样式。
- 删除阶段提供「停止等待」和两分钟超时，请求可中止；结果页支持重试失败项。
- 运行中的会话显示为「运行中」并禁用勾选；列表加载失败与空列表分开提示；英文单复数文案区分。
- 使用自绘 Modal / Checkbox / Button 样式，只引用 DSH 主题 token，不导入 Harness Client 包。
- 修复勾选框渲染时直接调用 `CheckIcon()` 导致弹窗崩溃的问题；图标组件改为通过 `createElement` 传参渲染。
- 移除二次确认：点击「删除所选」后立即开始删除，不再进入确认页。
- 归档列表改为按所属工作区 A–Z 排序，同一工作区内仍按更新时间倒序，未分组项排在最后。
- 发布到 GitHub 仓库，并在仓库根目录提供 `index.json` 插件索引；README 补充通过 Discover 索引和 Git 地址安装的说明。
