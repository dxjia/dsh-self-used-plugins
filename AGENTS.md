# 仓库开发约定

## 插件定位

为 DSH 开发独立插件；不在 `code/deepseek-harness` 产生任何改动；插件源码放在本仓库对应目录。

## 自定义组件：中立契约 + adapter（强制）

任何向模型暴露的自定义组件（图表、地图、表格、画布、时间轴……）都必须分三层，缺一不可：

1. **中立契约** — 放在 `src/<domain>/<name>.ts`。只描述"要表达什么"：种类、数据、字段引用、排序、标题等语义。不出现任何渲染库的概念。
2. **adapter** — 放在 `src/client/<domain>/adapters/<lib>.ts`。把中立契约翻译成具体库的配置，只决定结构与编码；视觉样式集中在主题层，不散落到 adapter。
3. **渲染路由** — 消费方按格式识别：带契约标识走中立路径，否则尝试按旧格式渲染。**旧记录必须始终可渲染**，不要求迁移。

硬性要求：

- 模型可见的一切（组件参数 schema、skill 文案、工具描述）**不得出现渲染库名称或概念**（`mark`、`encoding`、`cornerRadius`、`itemStyle` 之类）。
- 组件名、catalog id 同样不得绑定库；库属于实现细节。
- 契约校验必须严格：未知键、库特有键**丢弃而非透传**；缺必需字段要给出明确失败，不要渲染出似是而非的东西。
- 换库或加库只允许新增 adapter + 开关，**不得修改 skill、持久化格式、既有测试**。
- 给 adapter 写测试时，断言"映射结果"而非"库的内部细节"，这样换库只改期望值一处。

### 判定标准

一个改动是否合规，用这个问题检验：**"如果明天把这个组件换成另一个渲染库，模型侧要改一个字吗？"** 要改，说明契约泄漏了，退回去先抽象。
## 客户端构建约束（硬性）

DSH 客户端 loader 用 `window.__ModuleLoader__.load({ id, chunk, factory })` 注册产物，**入口只能同步 require 外部依赖（react 等），不能同步 require 同包的其他 chunk**。

- **禁止**：入口 chunk（`lib/client.js`）导入被懒加载 chunk（`lib/client.SurfaceHost.js`）**共享**的模块。打包器会把该模块拆成独立 chunk（如 `client.spec.js`），并在入口留下 `require("./client.spec.js")`——运行时直接失败，而单元测试与构建都不会报错。
- 判定方法：构建后必须满足

  ```sh
  grep -c 'require("\./client' lib/client.js   # 必须为 0
  ```

- 想共享**常量或类型**：各 chunk 各自定义/内联，注明同源即可。
- 想共享**逻辑**：放进懒加载 chunk（`SurfaceHost` 那一侧），入口不要 import。
- 也不要用动态 `import()` 做跨层懒加载：二层 chunk hop 已被实测证明不可靠。

