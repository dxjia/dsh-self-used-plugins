# dsh-file-details

给 DeepSeek Harness 右侧边栏增加一个**文件详情**页签：在会话工作区里按「名称 / 大小 / 修改时间 / 类型」浏览文件，目录优先，点表头排序，面包屑逐级进入。

它是“独立页签”方案（不动内置的 `文件` 页签）：内置文件树保持原样，本插件注册自己的页签类型 `file-details`，因此没有接管、没有回归风险。

## 为什么需要 Host 半

DSH 的目录列表接口（`workspaceFiles.list`）返回 `name/type/size`，**没有修改时间**；`fs` 服务只暴露不透明的 `version` 且明确禁止解析。因此本插件自带一个 `fileDetails` Remote 命名空间，由 Host 直接 `lstat` 每个子项，一次请求返回整目录的 `size` 与 `mtimeMs`。

工作区根来自 `ctx.workingDirectory.get(session)`，与内置文件树同源；路径按会话工作区做 realpath 包含校验（`file-details/outside-workspace`），符号链接目录无法走出工作区。

## 从哪打开

安装并重启 DSH 后有四个入口，都在右侧边栏：

1. **内置「文件」页签的头部**：`刷新` 右侧多了一个「浏览」图标按钮（悬停提示“打开文件详情”）。正在看文件树时，这是最顺手的入口。该按钮由内置 Files 页签的 `sidebar.right.tab.files.actions` 槽位提供，只有内置 Files 页签挂着时才显示。
2. **侧栏标签栏的 `+`（新标签页）→ 引导页卡片「文件详情」**：引导页列出所有页签类型，卡片上带 `⌘⌥D` 快捷键提示。
3. **快捷键 `Cmd/Ctrl+Alt+D`**：任意会话页内直接打开（未选会话时命令不可用）。
4. **引导页的「更多」菜单**：若你把该卡片取消固定，可从那里重新打开。

打开后的页签内：
   - **点目录进入下一级**（目录行尾有 ▸ 提示）；点文件在预览页签打开；点面包屑或左箭头回到上级。
   - 点表头切换排序列；再点一次切换升降序；目录始终排在文件前。
   - 眼睛按钮切换是否显示以 `.` 开头的隐藏项。
   - **自动刷新**：当前目录的直接子项一有变化就自动重读（一连串变更合并 150ms 后读一次）。旧行在重读期间保持绘制并略微变淡，不闪烁、不跳滚动位置。
   - 刷新按钮与侧栏刷新命令走同一路径：保留当前行重读；只有读失败时才切换成失败说明（带重试）。
   - 观察只针对“当前列出的目录的直接子项”，与内置文件树一致；进入子目录后父目录的后续变化不在本页体现。
   - 右键行沿用 DSH 的上下文菜单（打开方式、复制路径等）。

## 安装

在本仓库根目录：

```sh
dsh plugin --profile desktop add ./dsh-file-details
```

Web profile 用 `--profile web`。安装后重启 DSH。移除：

```sh
dsh plugin --profile desktop remove dsh-file-details
```

## 开发

```sh
cd dsh-file-details
pnpm install
pnpm test        # 23 个用例：host 列表、路径包含、排序/格式化、页签渲染、注册与卸载
pnpm typecheck
pnpm build       # lib/index.js（Host）与 lib/client.js（浏览器模块）
```

## 结构

```text
src/
├── remote.ts          # fileDetails Remote 的 wire 契约（zod + Typert 描述符），Host 与浏览器共用
├── listing.ts         # 列一个目录：realpath 包含校验、每子项 lstat、名称排序、条目上限
├── index.ts           # Host service：注册 Remote 描述符，按会话工作区解析根目录
└── client/
    ├── index.ts       # 注册页签类型、引导入口、快捷键、页签 body；挂载 Remote 命名空间
    ├── DetailsBody.tsx # 容器：读取、导航、排序状态，传给纯展示组件
    ├── DetailsView.tsx # 纯展示：面包屑、表头、行（大小/时间/类型）
    ├── view.ts        # 排序、隐藏项过滤、大小/时间格式化、路径运算
    ├── address.ts     # dsh-resource://file/session/<id>/<path> 地址
    ├── face.ts        # 注入给 body 的读取回调
    ├── locales.ts     # fileDetails 命名空间（zh/en，其余语言回退英文）
    └── styles.ts      # 插件自有样式表（--dsw-* 令牌），随插件生命周期注入
```

## 性能

- **按页绘制**：行列表一次画 200 行，滚动接近底部时追加下一页；上千条目的目录首屏也只画 200 行。
- **行列表 memo**：行列表是独立的 memo 组件，切会话 / 切页签导致的列布局重渲染只要目录数据与排序没变，就不重画行。
- **隐藏不干活**：页签不可见时不读目录、不建立 watch；切回可见时才重新读取，因此切换会话不会为看不见的页签做功。
- **读取上限**：单目录最多 2000 条（Host 侧），实测 2000 条约 20 ms；超出会提示“只显示一部分”。

## 已知限制

- 与内置「文件」页签是两套视图：内置树（含文件预览旁的导航树）不会显示新列。这是“独立页签”方案的取舍。
- 修改时间取 `lstat`：符号链接显示链接自身的时间；时间列同一年只显示 `MM-DD HH:mm`，悬停显示完整时间。
- 自动刷新依赖 Host 的目录 watch（`workspaceFiles.changes`）：观测不可用或流结束时静默退化为手动刷新，页面不报错。
- 会话工作目录被移动时：已有子目录的相对路径若在新根下不存在，会显示读取失败；点面包屑根或重新打开页签即可。
- 单目录最多 2000 条，超出会提示“只显示一部分”。
- 大小按 1024 进制换算（`1.5 KB` = 1536 字节）。
- 不解析 `.gitignore`；隐藏项按 `.` 前缀判断。
- Host 半直接读取本地文件系统（与 `dsh-git-branch` 起子进程同理），只读、只列目录，且限定在会话工作区内。

## 兼容性

DSH 插件 API 仍是预发布状态。本插件针对 `>=0.2.2-rc.5 <0.3.0` 开发与测试；升级 Harness 后请重跑 `pnpm test` 与 `pnpm typecheck`，并在实机上确认页签仍能打开。
