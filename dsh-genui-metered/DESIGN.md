# dsh-genui-metered 设计文档

> 为 DeepSeek Harness（DSH）集成 A2UI generative UI 能力的独立插件设计。
> 状态：**设计稿（未实现）**。目标 harness 版本：`0.2.2-rc.5`（`engines.dsh: >=0.2.2-rc.5 <0.3.0`）。
> 约束：不修改 `code/deepseek-harness` 任何源码；插件全部落在本仓 `dsh-genui-metered/` 目录。

---

## 1. 目标与非目标

### 1.1 目标

- **按需混合回答**：AI 在会话中自行判断何时用 UI 视图辅助回答（表单、对比表、仪表盘、状态卡片、图表、可交互选择器等），**绝大多数回答仍是纯文本**；UI 以"内联卡片"形式出现在消息流中工具调用的位置，前后仍是正常散文。
- **独立插件**：一个 npm 包 + `cordis.patch.yml`，经 `dsh plugin --profile web add ./dsh-genui-metered` 安装，server/client 双入口，不改 harness。
- **可交互**：UI 上的按钮/表单动作可回传会话，驱动下一轮模型回答（可配置 新turn / 插话 / 仅本地）。
- **DFX 一等公民**：精确计量并可视化 genui 引入的**额外输入/输出 token**与**额外 AI 交互轮次**，区分"实测（adapter usage）"与"估算（tokenMeter 启发式）"，支持离线重放与 A/B 对照。

### 1.2 非目标（v1 不做，见 §9 演进）

- 不做"单条 assistant 消息内部"的哨兵块内联渲染（需接管原生 Markdown 渲染器，风险高）；v1 的混合粒度是**消息流级**：散文消息 + UI 工具卡片交替。
- 不做跨工具调用的 surface 原地更新（`updateComponents` 指向历史卡片）；v1 每次调用产生独立 surface，历史卡片保持重放一致性。
- 不做 `callRendererFunction`/`callAgentFunction` 双向 RPC、McpApp（可执行 HTML）catalog、流式逐 token 渲染。
- 不做 LLM-judge 质量评测（仅借鉴 A2UI eval 的度量方法，见 §7.6）。

---

## 2. 调查结论摘要（设计依据）

### 2.1 A2UI 侧（仓库：`01_reference/02_A2UI`，HEAD 2026-11-25，Apache-2.0）

| 事实 | 证据 | 对设计的影响 |
|---|---|---|
| 仓库自带 `skills/a2ui/SKILL.md`（618 词 ≈ 0.8–1k tokens）是**开发者集成指导** skill，不是"生成 UI" skill | `skills/a2ui/SKILL.md` | 不能直接拿来注入；生成 skill 需由 SDK SkillGenerator 产出或手工改编自黄金样例 |
| 真正的生成 skill 黄金样例：Express core 696 词 ≈1.2k tok；basic catalog 签名 2,881 词 ≈4.6k tok；单体 3,557 词 ≈6k tok | `conformance/test_data/skills/express_*.skill.md` | 插件内嵌 skill 的内容基线与 token 预算 |
| 官方 eval 的 `skill_mode` 策略：系统提示只放 skill 索引，给模型按需加载工具 | `eval/a2ui_eval/strategies/skill_mode.py` | 与 DSH 原生 skill 机制（目录常驻小、body 按需 load）同构，直接采用 |
| **Express DSL**：`<a2ui>` 哨兵块内的位置参数构造式，与散文共存；服务端编译为 wire JSON | `specification/inference_formats/express/Express.g4`、`docs/site/.../inference-formats.mdx` | 官方原生支持"文本+UI 混合"，选 Express 为模型输出格式 |
| 官方 54 样本对照（core_v1_0）：Direct JSON 输入中位 10,980 / 输出 807 tok；Express 输入 6,000（**−45.4%**）/ 输出 297（**−63.2%**）；Pass@1 均 98.1% | `inference-formats.mdx` L290-299 | Express 是本设计的 token 预算基线 |
| 协议 v1.0（current）：单键信封；`createSurface`（可内嵌 components+dataModel）/`updateComponents`/`updateDataModel`/`deleteSurface`；扁平 adjacency list + id 引用；`@path` 数据绑定；renderer→agent `action` 事件；**传输无关** | `specification/v1_0/docs/a2ui_protocol.md`、`json/*.json` | 回传通道可完全走 DSH 会话通道，无需新 HTTP 端点 |
| catalog：basic v1 = 41,967 B / 18 组件；minimal = 6,371 B / 5 组件；vegachart = 1,349 B / 1 组件（Vega-Lite）；mcp = McpApp（沙箱 iframe HTML，**禁用**） | `catalogs/*/catalog.json` | 默认 basic + 可配置裁剪；图表可选 vegachart |
| TS Agent SDK `@a2ui/agent@0.2.1`：`A2uiGenerator`/`CatalogConfig`/`promptSnippet`/`parseResponse`/`RendererState`/`SkillGenerator` + 完整错误类型 | `typescript/agents/a2ui_agent/src/index.ts` | server 侧编译/校验直接复用，不手写解析器 |
| 渲染器：`@a2ui/react@0.16.1`（`<A2uiSurface>`，peer react 17/18/19）与 `@a2ui/lit@0.16.0`（`<a2ui-surface>` 自定义元素）；核心 `@a2ui/web_core@0.16.1` 的 `MessageProcessor(catalogs, actionHandler, {outboundListener})` | `typescript/renderers/*/README.md`、`core/web_core/src/processing/message-processor.ts` | DSH GUI 是 React 18.3 → **选 React 渲染器**；全部包已于 2026-11-23 发布 npm（已验证） |
| eval 度量方法：逐样本记录 duration + input/output/reasoning/cache tokens；`validation_retries_used`、pass@1 | `eval/a2ui_eval/shared/utils.py`、`eval/DESIGN.md` | DFX 指标体系直接借鉴（§7） |

### 2.2 DSH 侧（源码：`code/deepseek-harness`，只读调查）

四项能力全部有官方 seam 或插件仓先例，**独立插件可行**：

| 能力 | 扩展点 | 证据 |
|---|---|---|
| 注册模型可调用工具 | `ctx.tools.register(defineTool({...}))`；`output.render` 决定模型可见结果；`output.presentationMeta` 持久化到 `tool/result.meta` 供 Web 卡片重放 | `packages/core/tools`、`docs/cookbook/adding-a-tool.md` L46-49 |
| 按需注入生成知识 | `ctx.skills.register({name, description, content, ...})` 内嵌 skill；目录 section 常驻小成本，body 经原生 `skill` 工具按需 load；另有 `ctx.systemPrompt.section` 短指路 | `packages/skill/skill/src/index.ts:442`、`packages/core/system-prompt` |
| 消息流内渲染自定义 UI | keyed slot **`tool.call.toolview`**（`key: '<wire tool name>'`，注释明确"including custom tools"）；props = `ToolCallViewProps`（callId/phase/block/args 惰性读取/result.meta）；先例：`present`、`skill` 行 | `packages/client/ui-tool/src/client/contract/slots.ts:15-25`、`ui-deliverables/src/client/index.ts:85` |
| 用户交互回传会话 | client→host 自有 Typert Remote（先例 `dsh-git-branch`）；host 侧 `agent.followup()`（新 turn 并唤醒）/`steer()`（当前 turn 插话）/`inject()`（下轮上下文，不唤醒）；均落会话日志（Model-visible ⟺ logged） | `docs/cookbook/adding-a-remote-api.md`、`packages/core/agent/src/runtime-types.ts:252-271` |
| token/轮次计量 | `assistant/message` 事件携带 `usage?: TokenUsage`（inputTokens=未缓存输入、cacheRead/Write、output、reasoning）；`turn/start|end`、`step/start|end`、`tool/call`（name/callId/arguments）、`tool/result`；`ctx.tokenMeter.measure/estimateMessage` 估算；`sessionStats` projection 现成聚合；`~/.dsh/sessions` JSONL 可离线重放 | `packages/core/session/src/types.ts:345-359`、`packages/llm/token-meter`、`packages/session/session-stats` |

关键约束（设计必须遵守）：

- `tool/result` 是**不可变**持久事件 → 交互后的 UI 状态不能改写历史卡片；模型感知的新状态必须走新事件（followup/steer/inject → 新工具调用 → 新卡片）。
- Web 卡片**只能**从原始 `tool/call`/`tool/result` 事件 + `result.meta` 派生；host 的 `presentCall/presentResult` 不进 Web；malformed 数据必须回退 generic 卡片。
- 客户端纪律：组件不见 ctx；props 来自五份派生份额；共享交互态走 `createXXXStore()` 声明 store；inject 返回 plain data + callbacks；文案走 locale 字典；样式 CSS Modules + `--dsw-alias-*` token；feature 插件间禁 runtime import；第三方库（A2UI 渲染器）可私有 bundle。
- 插件自定义会话事件如需持久化必须 `ignorable: true`（本设计**不新增会话事件**，DFX 记录走插件自有存储，规避该风险）。
- 外部插件 client 代码改动需自行 rebuild `lib/client.js`（`tsdown --watch`）；HMR 自动热替换依赖从 harness checkout 运行 `pnpm run dev:web` 的 watcher，否则重启/刷新。

---

## 3. 关键设计决策

### D1：UI 以"工具调用卡片"进入消息流，而非接管 assistant 消息渲染

模型写散文 → 调用 `genui_render` 工具（参数为 Express DSL）→ 卡片内联出现在调用位置 → 模型继续写散文。这正是 DSH 官方工具卡片 seam 的形状，天然实现"文本+UI 混合、按需使用"。

- 备选（否决）：模型在 assistant 文本里直接写 `<a2ui>` 哨兵块、client 解析内联渲染。需要覆盖原生 assistant-message 节点渲染器并重写 Markdown 管线，违反"Web 层纯呈现、卡片由事件派生"的架构红线，且流式半截 DSL 的容错复杂。列为 v2 候选（§9）。
- 推论：**混合粒度 = 消息流级**。一个 turn 内可多次调用工具产生多张卡片，卡片之间/前后都是普通文本。

### D2：模型输出格式 = Express DSL（默认），Direct JSON 预留

- Express 官方数据：输入 −45.4%、输出 −63.2%、Pass@1 持平（§2.1）。工具参数 `express: string` 携带 DSL 程序（无需哨兵标签，工具边界即定界；server 包装 `<a2ui>` 后交 SDK 解析）。
- server 用 `@a2ui/agent` 编译为 v1.0 wire JSON 并做 `RendererState` 校验 + 拓扑检查；失败抛 `HarnessError`（code `GENUI_INVALID_SPEC`，附**有界**诊断），模型可自纠（重试轮次被 DFX 计数，连续失败超预算后建议回退纯文本）。
- config 预留 `format: 'express' | 'direct-json'`（v1 只实现 express；direct-json 供 A/B 与调试）。

### D3：知识注入 = 短常驻 section + 内嵌按需 skill（官方 skill_mode 同构）

三层成本结构：

| 层 | 内容 | 常驻成本（估算） | 何时付费 |
|---|---|---|---|
| 工具 schema | `genui_render` name/description/parameters，description 内嵌"何时用/何时不用"策略 | ~180–260 tok/step | 插件启用即常驻（ToolRuntime 自动注入） |
| 指路 section | `ctx.systemPrompt.section`：一句策略 + "首次使用前 load skill `a2ui-genui`" | ~90–140 tok/step | 同上；`promptPolicy: 'tool-only'` 可关闭 |
| skill 目录条目 | name + description（whenToUse） | ~40–60 tok/step | 同上 |
| skill body | Express core 契约 + basic catalog 18 组件位置签名 + DSH 工具用法 + 精简 few-shot（改编自官方黄金样例） | **~6k tok，一次性** | 模型首次决定用 UI 时经原生 `skill` 工具 load；之后随上下文缓存（cache-read 价） |

- 纯文本会话（多数情况）只付 ~310–460 tok/step 常驻开销，**不付 6k body**。
- skill body 由构建期脚本从 A2UI 黄金样例 + catalog 生成并裁剪（`allowedComponents` 配置可进一步压缩），作为字符串内嵌 `ctx.skills.register`，不落文件系统、不依赖外部 URL。
- 备选（否决）：全量 promptSnippet 常驻（≈6–11k tok/step）——违背"按需"与 token 目标；仅工具 description 内嵌迷你速查（~300 tok）可作后续低成本模式实验。

### D4：渲染器 = `@a2ui/react`（React 18 匹配），私有 bundle + 动态 chunk 懒加载

- `<A2uiSurface surface={...}/>` 与 GUI React 18.3 直接匹配；`@a2ui/web_core` + `@a2ui/markdown-it`（markdown-it + dompurify）随之私有内联（非 baseline 自动 bundle，符合客户端依赖规则）。
- 渲染器经 `import()` 拆为包内动态 chunk（`require.async`），首张卡片到达才物化，boot 零负担；chunk 自包含（遵守 package-local dynamic chunk 规则）。
- 每张卡片从 `result.meta.messages` 本地构造 `MessageProcessor`（组件内行为态，不订阅外部 ctx 源，符合纪律），surface 状态组件本地持有；**不建跨卡片业务 store**（业务数据来自事件，object layer 原则）。
- 主题：v1 用容器卡片（CSS Modules + `--dsw-alias-*` 边框/圆角/背景）包裹渲染器默认主题；深度主题桥接列 v2。
- 备选 Lit 路线（`<a2ui-surface>` 自定义元素）保留为 fallback：若 React 包与 GUI 样式/事件冲突，Lit 元素可嵌入 React 容器，代价是 lit3 运行时。

### D5：交互回传 = 自有 Typert Remote → host 决策 followup/steer/silent

- client `actionHandler` 收到 A2UI `action`（name/surfaceId/sourceComponentId/context/timestamp）→ inject callback → `remote.genui.action(sessionId, action)`。
- host 按 config `interaction` 决策：
  - `followup`（默认）：`agent.followup()` 注入结构化用户消息（source kind `genui-action`，经 MessageSourceMap declaration merging 声明），**新 turn**，模型可见、落日志；
  - `steer`：当前 turn 插话（适合"补充参数"类动作）；
  - `silent`：仅本地 dataModel 更新，不进模型（适合纯浏览态交互）。
- `sendDataModel: true`：action 附带全量表单数据，模型一次拿全上下文，省追问轮次。
- 动作后的 UI 更新 = 模型新一轮 `genui_render` 新卡片（历史卡片不可变，重放一致）。
- 回传消息格式（模型可见，故落会话日志）：`[genui-action] surface=<id> action=<name> context=<bounded JSON>`，context 超限时截断并标注。

### D6：DFX = 事件归因 + 双轨计量（实测/估算）+ 自有存储 + 设置面板

详见 §7。原则：**不新增会话事件、不新增模型可见工具**；DFX 数据走 `ctx.storage` JSONL + Typert Remote 暴露给 GUI；计费级数字以 session JSONL 离线重放为准。

### D7：安全边界

- 仅声明式 catalog（basic/minimal/vegachart），**禁用 McpApp**（可执行 HTML）；v1 禁用双向函数 RPC。
- server 侧编译 + 校验通过才持久化 meta；DSL 长度、组件数、编译时长、连续失败次数全部有界（config `limits`）。
- Text 组件 markdown 经 `@a2ui/markdown-it`（dompurify）净化；action context 只作为数据注入，不作为指令拼接（防 prompt injection 的包装前缀 + 长度上限）。
- 渲染器 chunk 私有 bundle，不请求 `dsh.client.external`（feature 插件红线）。

### D8：配置化（无硬编码 tunables）

`Config`（cordis.yml 可改，加载期校验，misconfiguration fails loud）：

```ts
{
  enabled: boolean,                 // 默认 true
  format: 'express',                // v1 仅 express；'direct-json' 预留
  catalog: 'basic' | 'minimal',     // 默认 basic
  allowedComponents?: string[],     // catalog 裁剪（压缩 skill body 与校验面）
  charts: boolean,                  // 追加 vegachart catalog，默认 false
  promptPolicy: 'section+skill' | 'tool-only',  // 默认 section+skill
  interaction: 'followup' | 'steer' | 'silent', // 默认 followup
  limits: { maxDslChars: 8000, maxComponents: 64,
            maxConsecutiveFailures: 2, compileTimeoutMs: 5000 },
  dfx: { enabled: true, panel: true }
}
```

---

## 4. 架构与数据流

### 4.1 组件图

```mermaid
flowchart LR
  subgraph Model["LLM 会话"]
    M["模型：散文 + 按需调用工具"]
  end
  subgraph Host["Host 半（src/index.ts）"]
    T["genui_render 工具<br/>defineTool + @a2ui/agent 编译校验"]
    S["内嵌 skill a2ui-genui<br/>ctx.skills.register"]
    P["短 section<br/>ctx.systemPrompt"]
    A["genui Host 服务<br/>TypertRemoteService"]
    D["DFX 记录器<br/>session/event 归因 + ctx.storage"]
  end
  subgraph Client["Client 半（src/client/index.ts）"]
    V["toolview 卡片<br/>keyed slot tool.call.toolview"]
    R["@a2ui/react 渲染器<br/>动态 chunk 懒加载"]
    X["DFX 面板<br/>settings.section"]
  end
  M -->|"skill 工具按需 load"| S
  M -->|"express DSL 参数"| T
  T -->|"canonical 值 + presentationMeta"| V
  V --> R
  R -->|"action"| A
  A -->|"followup / steer / inject"| M
  D -->|"genui/dfxSummary Remote"| X
  P -.->|"常驻指路"| M
```

### 4.2 渲染流（首次使用 UI 的完整轮次）

```mermaid
sequenceDiagram
  participant U as 用户
  participant M as 模型
  participant T as genui_render 工具(Host)
  participant W as Web GUI(Client)
  U->>M: 提问（如"帮我对比这三款航班"）
  M->>M: step1 调用 skill 工具 load a2ui-genui（+1 轮）
  M->>T: step2 散文 + genui_render(express DSL, title)
  T->>T: 包装哨兵 → parseResponse 编译 → RendererState 校验
  T-->>M: 极简结果文本（~40 tok，不回显 JSON）
  T-->>W: tool/result + meta{surfaceId, catalogId, messages}
  W->>W: toolview 命中 key → 懒加载渲染器 chunk → MessageProcessor → A2uiSurface
  M->>U: step3 散文总结（指向卡片，不复述内容）
```

### 4.3 交互流

```mermaid
sequenceDiagram
  participant U as 用户
  participant R as A2uiSurface(Client)
  participant G as genui Host 服务
  participant M as 模型
  U->>R: 点击 Button / 提交表单
  R->>G: remote.genui.action(sessionId, action + dataModel)
  G->>G: 按 config 决策 + 有界包装 + DFX 计数
  G->>M: agent.followup（source kind genui-action，落日志，新 turn）
  M->>U: 新 turn 回答（可再调 genui_render 产生新卡片）
```

### 4.4 重放流（冷加载/历史会话）

Web 卡片完全由持久化的 `tool/call.arguments` + `tool/result.meta` 派生：重启、换设备、历史会话打开时，client 重新 `processMessages(meta.messages)` 即恢复 UI，无需 host 瞬态服务在线。meta  malformed → 回退 generic 卡片 + 错误提示（客户端硬规则）。

---

## 5. 插件工程结构

```text
dsh-genui-metered/
├── package.json            # engines.dsh、dsh.bundle.patch、dsh.client{inject,platform:web}
├── cordis.patch.yml        # - insert: [{id: a2ui-genui, name: dsh-genui-metered, config: {...}}]
├── tsdown.config.ts        # 双产物：lib/index.js(ESM,node) + lib/client.js(CJS,browser,模块工厂 banner)
├── tsconfig.json
├── DESIGN.md               # 本文档
├── README.md               # 安装/配置/Model Experience/DFX 说明（实现期补全）
├── scripts/
│   ├── build-skill.mjs     # 从 A2UI 黄金样例+catalog 生成裁剪版 skill body（构建期，产物内嵌 src/skill-content.ts）
│   └── dfx-replay.mjs      # 离线重放 ~/.dsh/sessions JSONL，产出计费级 DFX 报告（§7.5）
├── src/
│   ├── index.ts            # Host apply：inject ['tools','skills','systemPrompt','typert','storage','sessions']
│   ├── tool.ts             # defineTool genui_render（编译/校验/limits/HarnessError）
│   ├── skill-content.ts    # 构建期生成的内嵌 skill body（~6k tok）
│   ├── service.ts          # genui Host 服务（TypertRemoteService）：action 决策 + DFX 查询
│   ├── remote.ts           # createTypertRemoteInfo：genui/action、genui/dfxSummary、genui/dfxExport
│   ├── dfx.ts              # session/event 归因折叠 + JSONL 落盘 + 聚合（§7）
│   └── client/
│       ├── index.ts        # Client apply：slots.inject toolview(key genui_render) + settings.section + locale + remote.$mount
│       ├── GenuiToolRow.tsx    # 三阶段卡片：preparing/start 紧凑行；result 渲染 surface；error 回退
│       ├── SurfaceHost.tsx     # 动态 import 渲染器 chunk；MessageProcessor 本地构造；actionHandler→inject callback
│       ├── DfxPanel.tsx        # 会话级开销面板 + 导出
│       ├── locales.ts          # zh/en 字典（全部产品文案）
│       └── styles.module.css   # --dsw-alias-* token，无字面颜色
└── tests/
    ├── tool.spec.ts        # 黄金 DSL 编译/校验/limits/错误码（fixtures 取自 A2UI conformance 样例）
    ├── dfx.spec.ts         # 事件序列→归因/聚合（含 usage 缺席、取消 step、重试、action turn）
    └── client/*.spec.tsx   # toolview 三阶段、malformed 回退、action 回调（jsdom，realistic props）
```

package.json 关键点（沿用插件仓先例）：

- `main: lib/index.js`；exports `.`/`./client`/`./src/*`/`./package.json`；`files` 封闭覆盖产物。
- `dsh.client.inject`：`@deepseek-ai/dsh-client-locale`、`-store`、`-ui-slots`、`-ui-primitives`、`-ui-settings`、`-ui-tool`、`-ui-renderer`（信息性边）；`platform: 'web'`。
- **零运行时依赖**：全部第三方库（`@a2ui/agent`、`@a2ui/web_core`、`@a2ui/react`、`@a2ui/markdown-it`、antlr4ng、zod 等）放 devDependencies，构建期内联进产物（§5.1）；react 18.3、cordis、dsh-client-* 共享库按 baseline external，由 GUI/profile 提供。
- peerDependencies：`@deepseek-ai/cordis ^4.1.0`。
- 安装：`dsh plugin --profile web add ./dsh-genui-metered` → 重启 DSH；`dsh --profile web --dump-config` 验证层叠。

### 5.1 自闭环打包：零运行时依赖（用户无需单独安装任何 A2UI 依赖）

**问题**：`dsh plugin add ./dsh-genui-metered` 对本地目录走 pnpm `link:` 协议（`packages/boot/plugin-manager/src/install-spec.ts`），而 `link:` **不会**为被链接包安装其 `dependencies`。若把 `@a2ui/*` 声明为运行时依赖，用户必须先在插件目录手动 `pnpm install`——违背自闭环。

**策略**：沿用插件仓先例（`dsh-floating-note/tsdown.config.ts`：host 侧 `neverBundle: ['@deepseek-ai/cordis']`，其余全内联），把一切第三方运行时**构建期内联**，产物零依赖：

| 资产 | 自闭环手段 | 用户是否需要额外动作 |
|---|---|---|
| Host 运行时（@a2ui/agent + web_core + antlr4ng + zod…） | tsdown 全内联进 `lib/index.js`（ESM，仅 cordis external，由 profile 提供） | 否 |
| Client 渲染器（@a2ui/react + web_core + markdown-it + dompurify + lit…） | 私有内联进 `lib/client.js` + 自包含异步 chunk（`require.async`）；react/cordis/dsh-client-* 走 shell 共享模块表 | 否 |
| 生成 skill body（~6k tok） | **构建期生成、产物提交进源码**（`src/skill-content.ts`）；维护者用 npm 版 `@a2ui/agent` 的 SkillGenerator 重生成，**不依赖 A2UI 参考仓** | 否 |
| basic catalog | `@a2ui/web_core` 内置 `basicCatalog` 导出，随包内联；无外部 catalog 文件/URL | 否 |
| 测试 fixtures | 少量黄金 DSL 样例 vendor 进 `tests/fixtures/`（Apache-2.0 署名），测试不依赖 A2UI 仓 | 否 |
| 运行时网络 | **零**：不拉 llms.txt/CDN/远程 schema；编译、校验、渲染全部进程内/浏览器内完成 | 否 |
| 外部进程/服务 | **零**：无 Python、无 MCP server、无独立渲染服务；A2UI SDK 是纯 TS 库 | 否 |

**安装体验**（三种分发形态，均无 A2UI 专属步骤）：

1. **源码仓安装**（本仓约定）：`cd dsh-genui-metered && pnpm install && pnpm build`（标准插件构建，devDeps 从 npm 自动拉取，无需 A2UI 仓）→ `dsh plugin --profile web add ./dsh-genui-metered` → 重启。
2. **预构建 tarball**（推荐分发）：维护者 `npm pack`（`files` 含 `lib/`）→ 用户 `dsh plugin --profile web add ./dsh-genui-metered-0.3.0.tgz` → 重启。**安装期零网络、零依赖解析**。
3. **npm registry**（若发布）：`dsh plugin --profile web add dsh-genui-metered`（install-spec 支持 registry 名）。

**代价与门禁**：

- 产物体积：host bundle 含 antlr4ng/zod/web_core，client chunk 含渲染器全链——构建期输出 size 报告（min+gzip）进 README，超预算触发裁剪（§7.4）。web_core 在 host/client 两个平面各内联一份（进程隔离，无法共享，属预期代价）。
- 许可证：内联 Apache-2.0 代码随包分发 `NOTICE`/`licenses/`（`files` 覆盖），满足再分发署名。
- **自闭环验收门禁（M0）**：干净 profile + 断网（pnpm offline）安装 tarball → 启动 → 黄金 fixture 渲染成功；证明产物不依赖任何未声明资源。
- 升级路径：A2UI 包版本钉死在 devDependencies，升级 = 维护者重构建 + 重跑 fixtures/size 门禁，用户侧仍是单命令换包。

---

## 6. Model Experience（模型可见面，全部常驻成本在此）

### 6.1 工具 schema（草案）

```text
name: genui_render
description:
  Render an interactive UI view inline in the conversation when a visual or
  interactive presentation materially helps the answer: forms, comparisons,
  dashboards, status cards, charts, pickers. Prefer plain text for most answers;
  never use UI for simple factual replies. Load the a2ui-genui skill before
  first use. The user sees the rendered card; refer to it in prose instead of
  repeating its content as text.
parameters:
  express: string (required)   # A2UI Express DSL program, e.g. root = Card(Column([...]))
  title: string (optional)     # short card label
  surfaceId: string (optional) # stable id; host prefixes callId to guarantee uniqueness
output.schema: { surfaceId: string, componentCount: number, title?: string }
output.render:
  Rendered UI surface "<id>" (<n> components). It is visible to the user inline.
output.presentationMeta:
  { version: "1.0", surfaceId, catalogId, messages: [...wire JSON...], title }
```

要点：`output.render` **绝不回显编译后 JSON**（否则后续每步重复支付数千 input tok）；完整 wire JSON 只进 `presentationMeta`（GUI 专用，持久化但模型不可见）。错误路径抛 `HarnessError('GENUI_INVALID_SPEC', 有界诊断)`，诊断只含首个错误 + 位置，不回显整段 DSL。

### 6.2 skill body 结构（~6k tok，构建期生成）

1. Express core 契约（改编 `express_core.skill.md`，~1.2k tok）：`root = Component(...)` 位置参数、`$/path` 绑定、`Event(name, context)`、dataModel 分离。
2. basic catalog 18 组件位置签名（改编 `express_basic_catalog.skill.md`，按 `allowedComponents` 裁剪，~4.6k tok 满配）。
3. DSH 用法段（~300 tok）：调用 `genui_render` 工具而非直接输出哨兵块；一次调用一个完整 surface；保持 UI 精简（组件数上限）；失败时按诊断修正或回退纯文本。
4. 1–2 个精简 few-shot（~400 tok）：对比卡片 + 表单提交（含 Event 回传）。

### 6.3 轮次成本（用户关心的"多花了几次来回"）

| 场景 | 纯文本回答 | 启用 genui | 额外 step/turn |
|---|---|---|---|
| 会话首次用 UI | 1 step | skill load step + render step + 总结 step = 3 | **+2 step** |
| 同会话再次用 UI（skill 已在上下文） | 1 step | render step + 总结 step = 2 | **+1 step** |
| 校验失败自纠 | — | 每次失败 +1 step | **+1 step/次**（预算 maxConsecutiveFailures=2） |
| 用户点击 UI 动作（followup 模式） | — | 新 turn（≥1 step） | **+1 turn/次** |
| 纯文本会话（多数） | 1 step | 1 step | **+0**（仅常驻 ~310–460 tok/step） |

---

## 7. DFX 设计：token 与交互开销计量

### 7.1 指标体系

**计数器（实测，事件精确）**

| 指标 | 定义 | 来源事件 |
|---|---|---|
| `renders` | 成功的 genui_render 调用数 | tool/result（无 error） |
| `renderSteps` | 含 genui_render 调用的 step 数 | tool/call(name) + step 锚点 |
| `skillLoads` / `skillLoadSteps` | a2ui-genui skill 加载次数/所在 step | tool/call(name=skill, args.name=a2ui-genui) |
| `validationFailures` | GENUI_INVALID_SPEC 等失败数 | tool/result(error) |
| `retrySteps` | 同 turn 内失败后再次调用的 step | tool/call 序列归因 |
| `actionFollowups` / `actionSteers` / `silentActions` | 交互回传分类计数 | genui 服务自身记录 |
| `actionTurns` | source kind = genui-action 的 turn 数 | turn/start + followup 记录 |
| `extraSteps` | renderSteps + skillLoadSteps + retrySteps（相对纯文本反事实的额外模型调用） | 派生 |
| `renderCompileMs` / `toolWallMs` | 编译耗时 / 工具墙钟 | tools/execute 包裹计时 |

**token 量（双轨）**

| 指标 | 轨道 | 方法 |
|---|---|---|
| 每 step 实际 usage（input/cacheRead/cacheWrite/output/reasoning） | **实测** | `assistant/message.usage`（adapter 报告；缺席则标记 missing） |
| `residentOverheadPerStep`（section+工具 schema+skill 目录条目） | 估算 | `ctx.tokenMeter.estimateMessage` 对三段文本各测一次，随 request/header 变化重测 |
| `skillBodyTokens`（一次性注入，之后每步 cache-read） | 估算 | tokenMeter 测 skill body；load step 起计入上下文直至 compaction |
| `dslOutputTokens`（每次渲染的 Express 参数） | 估算 | tokenMeter 测 tool/call.arguments 中 express 字段 |
| `resultRenderTokens` | 估算 | tokenMeter 测 output.render 文本 |
| `actionMessageTokens` | 估算 | tokenMeter 测 followup 包装消息 |
| `grossExtraOutput` | 派生 | dslOutputTokens + retrySteps 的实测 output + actionTurns 的实测 output |
| `netExtraInput` | 派生 | residentOverhead×总步数 + skillBody×load后步数 + resultRender×renders + actionMessage×回传数 + 重试诊断反馈 |

** honesty 原则**：反事实（"不用 UI 时这些内容会以多少文本 token 表达"）不可知，故报告**分量清单**而非单一伪造精确 delta；每个数字带 `measured|estimated` 标记。usage 缺席的 step 用 tokenMeter 兜底并降级标记。

### 7.2 归因算法（host `dfx.ts`）

```text
ctx.on('session/event', (session, event) => {
  tool/call   name=genui_render        → 标记 (turn,step) 为 renderStep；记 callId、express 估算
  tool/call   name=skill & args.name=a2ui-genui → skillLoadStep
  tool/result callId∈genui & error     → validationFailure；同 turn 后续 genui call → retryStep
  assistant/message (usage)            → 按 (turn,step) 挂 usage，分类 stepKind
  turn/start  source=genui-action      → actionTurn（与 genui 服务记录配对）
  request/header 变化                  → 重测 residentOverhead
})
```

- 每会话一个折叠状态机；记录 append 到 `ctx.storage` 下插件命名空间 JSONL（`genui-dfx/<sessionId>.jsonl`），**不写会话日志**（不新增会话事件，规避 ignorable/格式版本风险）。
- compaction 不影响计数（全事件流折叠）；skillBody 在上下文中的存续以 compaction 事件为界修正估算。
- 聚合 `summarize(sessionId)`：计数器 + 双轨 token + 每 turn 明细；经 `genui/dfxSummary` Remote 供面板，`genui/dfxExport` 导出 JSON。

### 7.3 可视化（client）

- `settings.section` "GenUI 开销"面板：会话选择 → 汇总卡（renders / extraSteps / actionTurns / 估算额外 input/output / 实测 usage 合计 / 重试数），measured 与 estimated 分列徽标；每 turn 明细表；导出按钮。
- v1 不做每 turn 内联 chip（`conversation.chat.turnTail` 留 v2），避免消息流噪声。
- 面板自身成本为零模型 token（纯 client + Remote 查询）。

### 7.4 预算与告警（DFX 的"设计约束"面）

| 预算项 | 目标 | 强制点 |
|---|---|---|
| 常驻开销 | ≤ 500 tok/step | skill/section 文案构建期 tokenMeter 断言（测试门禁） |
| 单次 DSL 输出 | 中位 ~300 tok，上限 maxDslChars=8000 字符 | 工具参数校验（超限 HarnessError） |
| 单 surface 组件数 | ≤ 64 | 编译后校验 |
| 首次 UI 额外轮次 | ≤ +2 step（skill+render） | skill_mode 结构保证；重试预算 2 次后建议文本回退 |
| client 渲染器 chunk | 构建期测量并记录（web_core 含 lit/signals 依赖，需实测 min+gzip）；目标 ≤ 600 KB min，超标的降级预案 = Lit 路线或裁剪 catalog 构建 | tsdown 产物 size 报告进 README |

### 7.5 离线重放与 A/B（借鉴 A2UI eval 方法论）

- `scripts/dfx-replay.mjs`：折叠 `~/.dsh/sessions/<id>/*.jsonl`，以 adapter usage 为准重算计费级数字，校验在线估算偏差（输出 estimated vs measured 偏差率）。
- A/B 协议：同一任务集（建议 ≥20 条：事实问答/对比/表单/图表/纯代码解释各若干）分别在 ①插件禁用 ②启用 express ③启用 direct-json（预留）下运行；对比 `sessionStats`（turns/steps/llmMs/toolMs）+ usage 合计 + 渲染成功率（pass@1 = 首次编译校验通过率）+ `validation_retries_used`。
- 质量护栏：渲染成功率 < 95% 或重试率 > 10% 时视为 skill/格式回归，触发 skill body 修订（参照 A2UI `iterative_format_optimizer` 的 KEEP/REVERT 循环）。

### 7.6 与官方基线的对照锚点

官方 Express vs Direct JSON（54 样本）：输入 6,000 vs 10,980、输出 297 vs 807、Pass@1 均 98.1%。本插件的 skill_mode 在此基础上再省"常驻全量 prompt"部分（官方 skill_mode 策略同源），DFX 报告应能复现该量级关系作为 sanity check。

---

## 8. 实施计划与验收

| 里程碑 | 内容 | 验收 |
|---|---|---|
| M0 骨架 | package.json/cordis.patch.yml/tsdown 双产物（零运行时依赖全内联）/空 apply；安装进 web profile | `dsh plugin add` 成功、`--dump-config` 含插件行、GUI 启动无错、generic 卡片可见（注册一个最小 genui_render）；**干净 profile + 断网安装 tarball 冒烟通过（§5.1 自闭环门禁）** |
| M1 Host 生成链路 | @a2ui/agent 编译校验 + limits + HarnessError；build-skill 脚本 + ctx.skills.register + section | 黄金 DSL fixtures（取自 A2UI conformance）编译通过；非法 DSL 返回有界诊断；skill 经原生 skill 工具可 load；tokenMeter 断言常驻 ≤500 tok |
| M2 Client 渲染与交互 | toolview keyed 注册 + 动态 chunk + @a2ui/react + locale/styles；genui Remote + followup/steer/silent | 会话中散文+卡片混合呈现；冷加载重放恢复；点击按钮触发新 turn 且日志含 genui-action 消息；malformed meta 回退 generic；HMR/重启后卡片仍在 |
| M3 DFX | dfx.ts 归因 + storage JSONL + Remote + 设置面板 + dfx-replay 脚本 | 面板数字与手工折叠一致；usage 缺席/取消/重试/action 场景单测覆盖；A/B 跑通一轮并产出报告；估算 vs 实测偏差率输出 |

测试纪律：插件仓内 `pnpm test / typecheck / build`；client 组件测试 jsdom + realistic props；注册 disposal（HMR 安全）测试；不触碰 harness 仓任何文件。

---

## 9. 风险、限制与演进

| 项 | 说明 | 处置 |
|---|---|---|
| `@a2ui/agent` 0.2.1 早期 | KNOWN_GAPS：Express 流式对丢开标签块不恢复等 | v1 用整段 parse（非流式），避开已知缺口；钉版本 + 升级复测 |
| 渲染器 bundle 体积 | web_core 依赖 lit/@preact/signals（即使 React 路线），unpacked 11MB 含测试/映射，实际 runtime 需构建实测 | 动态 chunk + size 门禁；超标降级 Lit 或裁剪构建 |
| PTC（run_code）嵌套调用无卡片 | presentationMeta 对 nested Code dispatch 跳过（官方规则） | 文档声明：genui_render 须直接调用；PTC 会话内 UI 不渲染为已知限制 |
| pre-stable API | 0.2.2-rc.5 钉线；升级 harness 需复测全部 seam | engines.dsh 范围 + 插件仓 README 兼容性表 |
| 主题一致性 | A2UI 默认主题 vs DSW token | v1 容器卡片包裹；v2 主题变量桥接 |
| usage 缺席 | 部分 adapter 不报 usage | tokenMeter 兜底 + estimated 标记；离线重放校准 |
| v2 候选 | 单消息内哨兵内联渲染；跨调用 surface 原地更新；turnTail 开销 chip；direct-json 格式；迷你速查低成本模式；vegachart 默认开启评估 | 逐项独立设计评审 |

---

## 10. 参考索引

- A2UI：`specification/v1_0/docs/a2ui_protocol.md`、`specification/v1_0/json/*.json`、`catalogs/basic/v1/catalog.json`、`conformance/test_data/skills/express_*.skill.md`、`docs/site/src/content/docs/concepts/inference-formats.mdx`、`eval/DESIGN.md`、`typescript/agents/a2ui_agent/README.md`、`typescript/renderers/react/README.md`、`samples/agent/node/restaurant_finder/`
- DSH：`docs/cookbook/adding-a-tool.md`、`docs/cookbook/adding-a-remote-api.md`、`docs/capability-seams.md`、`packages/client/ui-tool/src/client/contract/slots.ts`、`packages/skill/skill/src/index.ts`、`packages/core/session/src/types.ts`、`packages/llm/token-meter`、`packages/session/session-stats`、`docs/user/develop/basic/publish.md`
- 插件仓先例：`dsh-git-branch`（Typert Remote 全链路）、`dsh-floating-note`（双产物构建/client 注入）、`dsh-im-chat-mockup`（反面参照：DOM 装饰不是消息流渲染的正确路线）
---

## 11. 实施状态（v0.1.0，2026-11-29）

M0–M3 已实现于本目录，`pnpm build / typecheck / test` 全绿（21 项单测：编译/工具/DFX 归因与重放/meta 回退/工具视图分支/token 预算门禁）。已执行 `dsh plugin --profile web add`（profile 清单含 link: 依赖与 bundle 行）；**激活需重启 DSH**，dump-config 与 GUI 端到端验证留待重启后执行。

### 与设计的偏差（均已验证可行）

| 项 | 设计 | 实现 | 原因 |
|---|---|---|---|
| zod 版本 | 未预见冲突 | **zod 双版本方案**：插件直依赖 zod 3.25.76（供 @a2ui peer 解析）+ `zod4: npm:zod@4.6.6`（Typert 用）；共享 remote.ts 经构建期别名 `zod-typert`（host→zod4，client→shell zod）；tsdown external 回调按解析路径区分 zod@3（内联）/zod@4（external），`outputOptions.paths` 映射回裸 specifier | @a2ui/react 的 peer zod 会从父包解析到 zod4，与 web_core 的 zod3 类型/运行时冲突；pnpm overrides 对 peer 无效 |
| DFX 存储 | `ctx.storage` | 插件自有 `~/.dsh/genui-dfx/<sessionId>.jsonl`（node:fs，best-effort） | storage seam 是 form/schema 挂载制，v1 用透明 JSONL 更简；不新增会话事件的原则不变 |
| Config | catalog/allowedComponents/charts/format/compileTimeoutMs | v0.1.0 实现 enabled/promptPolicy/interaction/maxDslChars/maxComponents/maxConsecutiveFailures/dfxEnabled/dfxPanel；其余字段延后 | 同步编译无法中止，尺寸上限即代理；basic 之外 catalog 延后（README 已声明） |
| 渲染器 chunk | 目标 ≤600KB min | 实测主 chunk 33.6KB（gzip 7.1KB）+ 懒加载渲染器 chunk 1.20MB（未 minify）；host 1.95MB | tsdown 未开 minify；开 minify 后复测并设门禁 |
| skill 生成 | 构建期脚本 | `scripts/build-skill.mjs` 从 A2UI 黄金样例生成并提交 `src/skill-content.ts`（3,785 词）；sentinel 段替换为工具用法 + DSH 示例 | 与设计一致 |

### 验证证据

- 编译管线 Node 实测：Express → v1.0 wire JSON（createSurface 扁平组件表），错误路径 `A2uiCompilationValidationError` → `GENUI_INVALID_SPEC` 有界诊断。
- 预算门禁测试：常驻 ≤500 est tok；skill body 3k–8k est tok。
- bundle 外部依赖面：client 仅 require react/react-jsx-runtime/zod（shell 基线）+ 自有懒 chunk；host 仅 import @deepseek-ai/*（profile 运行时）+ zod4 + node 内置。
- 安装：`~/.dsh/profiles/web/package.json` 含 `dsh-genui-metered: link:...` 与 bundles 行。

### 重启后验收清单（用户执行）

1. 重启 DSH（web profile）→ 设置页出现 "GenUI 开销"。
2. 会话提问触发 UI（如"用卡片对比两款产品并让我选择"）→ 模型 load skill → genui_render → 散文+卡片混合；`~/.dsh/genui-dfx/` 出现记录。
3. 点击卡片按钮 → 新 turn 含 `[genui-action]` 消息；DFX 面板 actionFollowups +1。
4. 历史会话重开 → 卡片由 meta 重放恢复。
5. `dsh --profile web --dump-config` 含 a2ui-genui 行。

### 追加：措辞 v2 与图示能力（2026-11-29，源于 session-80e87a4a 分析）

**问题**：用户在 PTC preset 会话中问"三角形内角和为什么是 180°"，模型纯文本+ASCII 图作答。日志证据：`agentPreset: ptc`、`request/header.tools = [run_code]`、guidance 在场、0 次工具调用。三层原因：① PTC 嵌套 dispatch 无卡片（渲染链路不可用，主因）；② 策略枚举偏数据组件、"factual replies" 排除了解释型问题；③ basic catalog 无绘图原语。

**已落地（②③）**：

- 触发枚举扩展：forms/comparisons/dashboards/status cards/pickers **+ diagrams, step-by-step visual explanations**；"simple factual replies" 收窄为 "simple factual lookups"；guidance 增加"图示/对比表/多步推导视觉布局更清晰时考虑卡片"判据。常驻预算门禁仍 ≤500 est tok（测试通过）。
- skill 新增 "Diagrams with inline SVG" 章节 + 三角形证明 few-shot（`Image("data:image/svg+xml,…)`，percent-encode < > #）。安全依据：`sanitizeMediaUrl` 显式放行 data: scheme；SVG 在 `<img>` 上下文不执行脚本。skill body 4,022 词（预算带内）。
- 新增测试：三角形 SVG 卡片端到端编译（5 组件、data URL 完整），共 23 项。

**延后（①）**：PTC 渲染通道（插件自有 ignorable 会话事件 + ConversationNodeDefinition + keyed conversation.chat.node）单独立项设计评审。短期指引：问答会话用 standard preset（README 已载）。

### 追加：措辞 v3（2026-11-29，两次复测归因）

复测证据：尝试一（56ce2ae7）仍为 `ptc` preset（用户环境默认），tools=[run_code]，渲染链路不可用；尝试二（2397cb53）为 standard，tools 含 `genui_render`、v2 措辞已在系统提示中，但 `deepseek-v4.1-flash` 仍 0 工具调用、纯文本+ASCII 图作答。结论：环境链路已通，剩余为轻量模型的策略驱动力不足（"consider" 式许可太弱，埋于 ~56KB 系统提示）。

v3 改动：guidance 由许可改为指令——"When the answer needs a figure or diagram … render a card with an inline SVG image **instead of drawing ASCII art**"，并附三角形证明具体示例（拦截模型实际发生的 ASCII 行为）；tool description 同步加 "Render needed figures as cards … not ASCII art"。常驻实测 ~440 est tok，门禁 ≤500 仍通过；23/23 测试绿。

若 v3 仍不触发的后续杠杆（按序）：① 工具 description 内嵌迷你速查（免除首次 skill load 的 +1 轮摩擦）；② 用更强模型对照以隔离模型能力因素；③ PTC 渲染通道（用户默认 preset 为 ptc，治本）。

### 追加：渲染链路修复（2026-11-29，session-addcbf76 归因）

**症状**：v3 措辞生效，模型正确 load skill + 调用 `genui_render`（8 组件三角形 SVG 卡），tool/result 成功且 meta 完整落盘，但 GUI 无卡片。Host 侧全链路正常，故障定位在 client 构建产物。

**根因（两个 tsdown 配置缺陷，仅影响懒加载 chunk 场景）**：

1. `outputOptions.banner` 作用于**所有 chunk**：懒 chunk `client.SurfaceHost.js` 以入口 id 注册，而内核 `importChunk` 期望 `id + chunk` 字段（chunkId = owner/fileName）→ "loaded without registering" → React.lazy 失败。
2. rolldown CJS 输出把 `import()` 编译为 `Promise.resolve().then(() => require(...))`（同步 require，chunk 尚未入模块表 → 抛 missed the module table）。官方 `tsdown.client` preset 用 renderChunk 插件重写为 `require.async(...)`。

**修复**：per-chunk banner（入口 id；非入口追加 `chunk: fileName`）+ `asyncChunkRequire` renderChunk 插件（RolldownMagicString 重写，与官方 preset 同构）；新增 `SurfaceBoundary` 错误边界，懒加载失败降级为文本回退而非崩溃；清理陈旧 chunk。

**验证**：jsdom 集成测试用真实编译消息渲染 SurfaceHost 通过；产物核验 chunk 注册字段与 require.async 均正确；24/24 测试绿。

**教训**：独立插件 client 构建必须对齐 harness `tsdown.client` preset 的工厂注册与异步 chunk 契约；插件仓既有先例均为单 chunk，未覆盖懒加载场景。设置面板此前正常恰因它由入口直接注册、不走懒 chunk。

### 追加：折叠根因与顶层卡片节点（2026-11-29，用户截图确认）

**真根因**：卡片渲染一直正常（用户展开"已调用工具"后可见完整 SVG 证明卡）。DSH 产品行为是 turn 结束后默认折叠思考+工具过程组，genui 卡片被当作"过程"一起隐藏——此前所有 bundle 修复均正确但非用户所见症状的根因。

**修复（架构正路）**：卡片提升为顶层会话节点，不再依赖过程组展开：

- 新增 `genuiCardDefinition`（`ConversationNodeDefinition`，kind/target = genui-card/chat）：match 持久化 `tool/result` 的 meta（version 1.0 + surfaceId + messages），start 折叠状态，buildViewNode 以 `anchorSeq = seq + 0.1` 定位、visibility visible——ui-goal 先例同构。
- 新增 `GenuiCardNodeView` + 共享 `GenuiCardSurface`（标题 + 懒加载 surface + 诊断错误边界），经 keyed `conversation.chat.node`（key genui-card）注册，交互回传复用 genui Remote。
- `GenuiToolRow` 结果阶段改为紧凑引用行（"UI 视图已渲染：标题"），过程组内不再重复渲染 surface；错误/malformed 分支保留。
- 冷加载重放天然可用（定义匹配持久事件）；25/25 测试绿，含真实 bundle + 真实 meta 经节点路径的加载器仿真。

**教训**：工具卡片 seam 适合"过程可见"的工具；面向用户的最终呈现（如 genui 视图）应走会话节点 seam，与折叠策略解耦。
**补充（同日二修）**：首版节点仍被折叠——ChatNodeSeat 的过程组成员判定不看 location 而看显式 `groupTree` 字段（absent = 加入 step run = 被折叠）。group-tree 契约明确 `groupTree: 'turn'` = "留在 Turn 内、过程折叠之外"。buildViewNode 显式发布 `groupTree: 'turn'`（location 同步 turn 级），卡片以 anchorSeq 定位于过程组与最终散文之间。25/25 绿。
### 追加：PTC 渲染通道落地（2026-11-29，session-5fdf3afb 归因）

**归因**：用户默认 preset 为 ptc；模型在 run_code 内嵌套调用 genui_render，编译成功（23 组件）但嵌套 Code dispatch 跳过 presentationMeta、无卡片——模型自称"已渲染"而 GUI 空白。PTC 是该用户的主路径，延后项转为必做。

**实现**：execute 成功编译后经官方 `appendPluginRecord` 发射 `plugin:a2ui-genui/surface` ignorable 记录（callId + 完整 meta）——execute 在直接/嵌套两种 dispatch 下都运行，仅 meta projector 被跳过，故记录通道覆盖两者；记录随 fork/resume 保留、旧 reader 跳过、冷重放可用。client 节点定义改匹配该记录（`groupTree: 'turn'` 不变）；toolview 对无 meta 的嵌套结果降级为渲染摘要行。repo 内 `verify-plugin-record-callers` gate 仅约束仓内生产调用方，外部插件正常使用该出口。

**验证**：28/28 测试绿（含 record match/start/buildViewNode 与嵌套回退）；typecheck/build ✓。注意：改动前产生的会话无记录，卡片不回放；新会话生效。host 侧改动需重启应用。
### 追加：DFX 归因修复（2026-11-29，用户质疑"额外输出为 0"）

**根因**：PTC 嵌套 dispatch 不产生独立 tool/call/tool-result 会话事件（实测 a595a3bb：records 2、genui_render calls 0），旧归因只监听 tool/call → PTC 会话 renders/DSL 输出记 0。**修复**：归因改以 plugin record 为主计数源（execute 时记录 dslTokens；嵌套失败另发 error record），tool/call 仅保留 step/retry 锚点；replay 兼容新旧 record 语义；离线 dfx-replay.mjs 增加 record 计数与从 run_code 参数恢复 DSL 尺寸的校正报告。**历史限制**：修复前会话的 jsonl 无 render record，面板仍显示旧值；新会话正确。29/29 测试绿。
### 追加：跨模式审计（2026-11-29）

| 模式 | 渲染 | DFX | 结论 |
|---|---|---|---|
| standard 直接调用 | record+节点 ✓ | record 计数 + tool/call step 锚点 + 直接 skill 加载 ✓ | 实测+仿真+单测覆盖 |
| PTC 嵌套 | record 通道 ✓ | record 计数 + run_code 参数内嵌套 skill 加载检测 ✓；嵌套失败 error record（exec.parent 契约核实 contracts.ts:196-200）✓ | 本轮修复后单测覆盖 |
| subagent/fork | 子会话 record ✓ | 子会话独立 fold ✓ | 机制成立（appendPluginRecord 保留 fork/resume），待实测 |
| headless/ACP | 无 GUI 不渲染（预期） | record+replay 可用 ✓ | 设计如此 |
|  compaction/超长会话 | 加载窗口外卡片不渲染 | 全日志 fold 不受影响 ✓ | DSH 固有窗口行为，所有工具卡片相同，已列限制 |

**本轮另修**：PTC 下 skill body 成本漏计（嵌套加载无 tool/call skill 事件）→ 改从 run_code 参数检测嵌套加载；extraSteps 仅计直接加载（嵌套不增模型轮）。**待实测项**：交互回传三模式（followup/steer/silent）服务路由、subagent 会话卡片。
### 追加：VegaChart 图表落地（方案 B，2026-11-29）

上游 @a2ui/catalog-vegachart 未发布 npm（404），故自写薄实现：共享 schema 面 src/chart/api.ts（host 校验用 Catalog schema-only）+ client React 实现（createComponentImplementation 弃用 render 必填、view 走 useNodeView）+ vega-view 纯 react+vega chunk。三级懒加载：SurfaceHost 1.1KB → support 1.2MB（web_core+renderer+实现）→ vega-view 2.67MB（仅含 VegaChart 的卡片加载）。**kernel 安全约束**：动态 chunk 间不得有同步 sibling require（共享模块会被 rolldown 抽成共享 chunk 导致内核同步 require 抛错）——通过 chunk 间 bundled 模块零重叠保证（react 为 external）。compiler 增加 VegaChart spec 必填守卫。skill 增补 VegaChart 签名与 few-shot（4090 词）。34/34 测试绿。
### 追加：图表渲染链路三修（2026-11-29，session-260565e6 红框错误归因）

红框错误 `require("./client.support.js") missed the module table` 暴露三个构建/内核问题：① 内核对该版本的**跨层动态 chunk hop** 不可靠（一层 hop 已验证、二层失败）→ 扁平化为单懒 chunk（SurfaceHost 含 renderer+实现+vega，3.87MB，首卡下载后缓存）；② rolldown 对含副作用声明的动态 chunk 在 entry 顶部发射**同步 preload require**（浏览器内核必炸）→ generateBundle hook 重写为 `void require.async(...).catch()`（chunk 为纯定义，无顺序依赖）；③ vega-loader node build 带进 fs/http/stream 等内置 require → 客户端 alias 到 node-stub（含 Readable/Writable 空类，因 node adapter 模块_scope 检查 `Stream.Readable.prototype`）。38/38 绿。
### 追加：图表空白真根因——vega 版本错配 + markdown 渲染器缺失（2026-11-29，用户 Console 报错）

### 追加：卡片导出（Express / A2UI JSON / PNG）（2026-11-29）

卡片右上角新增导出菜单，三项：**Express 源文件**（`.express`，源码原文）、**A2UI JSON**（`.a2ui.json`，v1.0 wire messages）、**PNG 图片**（`.png`，2x 像素比）。保存优先用 File System Access API 的 `showSaveFilePicker`（弹出系统文件选择框），不支持时降级为下载锚点；用户取消对话框视为不导出。

为使 Express 可导出，`genui_render` 现在把 `args.express` 同时写入 plugin record 的 meta 和 tool result 的 presentationMeta；`GenuiMeta.express` 为可选字段，历史记录缺失时菜单项置灰并提示。

### 追加：图表渲染风格系统（2026-11-30）
---

## 12. 实施状态（v0.2.0，2026-11-30）

较 v0.1.0 的主要变化（破坏性变更以 ⚠ 标注）：

- **图表改为「中立契约 + adapter」**：模型只写 `ChartSpec`（kind/data/字段引用），渲染库由 adapter 承担。skill、持久化格式与测试从此与库解耦。
- ⚠ **渲染器换成 ECharts，Vega 链路整体删除**：连同 `decorateSpec`/`polishVegaSpec`/`chartIntent`/Vega 配置与预编译步骤一并移除。历史 Vega-Lite 记录由 `legacy.ts` 在渲染时转换（全量历史 12/12 转换成功）。renderer chunk 4.8MB → **2.9MB（gzip 692KB）**。
- ⚠ **组件去库化**：`VegaChart` → `Chart`，catalog id 改为 `urn:dsh-genui-metered:catalog:chart:v1`；旧名与旧 catalog id 仍注册，历史卡片零迁移可渲染；编译与导出都会把旧名规范化为 `Chart`。
- **卡片可导出**：Express 原文、A2UI JSON、PNG（经 `showSaveFilePicker`，不可用时降级下载）。
- **DFX 修正**：交互回传计数（交互模式只存在于 jsonl，流重放后需合并）、`user/message` 纳入重放白名单、切换会话不再清空面板（stale-while-revalidate）、选择器焦点循环与宽度、会话列表未归档优先并加「已归档」标记。
- ⚠ **移除 `dfxPanel` 配置**：面板在浏览器侧注册，客户端读不到 host 配置，该项从未生效。
- **渲染体检**：`pnpm audit:render` 用 A2UI 官方 43 个示例向量渲染并检查空 surface / 尺寸塌陷。
- 测试数：21 → **77**（新增契约、adapter、导出、DFX 重放、选择器交互、面板切换等）。

---

## 13. 实施状态（v0.3.0，2026-12-01）

较 v0.2.0 的主要变化：

- **新增序列组件 `Timeline` 与 `Steps`**：两者读同一份中立契约 `src/sequence/spec.ts`（4 值状态 `ok|warn|error|pending` + 标题 + 条目），视觉全部由渲染层决定。
- ⚠ **catalog 收敛为单一 `urn:dsh-genui-metered:catalog:visual:v1`**：一个 surface 只能带一个 catalog id，而图表与序列必须能同卡共存，故新 id 承载全部 4 个组件；`chart:v1` 与 Vega 期 id 继续作为别名注册，历史卡片零迁移仍可渲染，编译时把旧 id 规范化为新 id。
- **`direction` 为三态 `auto|horizontal|vertical`**：antd 用 `direction` + `responsive` 两个开关，是因为调用方看不见容器；模型同样看不见，故合并为一个，默认 `auto`（≥460px 且 ≤6 步走横向，否则竖向）。
- **进度由 `current` 推导，不接受 `percent`**：静态卡片里 `percent` 是一次性快照，渲染即失真；`current` 同时决定「已完成 / 进行中 / 待开始」。
- **状态词表砍到 4 值**：`info` 与 `pending` 语义重叠，`running` 由 `current` 推导而非手写，避免第三态互相打架。
- **不引入 adapter**：序列没有可替换的渲染库，中立契约由 lit 元素直接消费；字段仍不含任何库概念。
- 测试数：77 → **97**（新增契约解析、状态推导、方向判定、编译校验与真实 surface 渲染）。

---

## 14. 实施状态（v0.4.0，流式渲染）

模型写 `express` 参数期间，卡片在进程组内**逐语句**长出来，工具执行后由端尾权威卡替换。核心是利用两个已存在的原语，而不是自造解析器：

- **流式管道是 DSH 现成的**：模型参数以 `assistant/live-chunk` 的 `tool-call-delta`（`argumentsDelta`）流到浏览器；`PartialArguments`（dsh-util-values）懒扫描流式 JSON，`.text('express')` 取出正在增长的 DSL 前缀。
- **增量编译是 @a2ui/agent 现成的**：`A2uiRequestProcessor.openStream({ wrapped: false, afterRejectedBlock: 'continue' })` 返回 `ExpressResponseStream`，`feed(chunk)` 按「完整语句」吐出 wire messages；`DEFAULT_EXPRESS_PROGRESSIVE_KEYS` 让 `text` 内容在引号未闭合时就渐进愈合。
- **新增 `genui-live` conversation node**（入口 chunk）：match 所有 `tool-call-delta`（callId 路由），start 里用首个 delta 的 `name === 'genui_render'` 激活，update 里 fold `argumentsDelta` 成 `express` 前缀。`publication: 'animation-frame'` 节流。
- **新增 `LiveSurfaceHost`**（懒加载 chunk）：编译侧复用 host 的 catalog 组合（`A2uiGenerator` + `CatalogConfig` + `ExpressFormatFactory`），渲染侧复用 SurfaceHost 的 `MessageProcessor`；feed 增量后把产出 messages `processMessages` 到渲染器。
- **瞬态语义**：live 预览是 `SessionTransientEventEntry`，settle 后被 retire，刷新不重放；权威卡片仍是 `plugin:a2ui-genui/surface` 记录。live 节点不设 `groupTree`（留在进程组内），端尾卡保持 `groupTree: 'turn'`。

### 诚实代价

- **粒度是「语句」不是「token」**：`root = Card(...)` 一行写完前什么都不出现；多行赋值（`a = Text(...)` / `b = Chart(...)` / `root = Card([a, b])`）时 surface 在 root 语句完成时一次性出现（含全部组件）。真正「逐块」增长的是 data model 追加（`$/msg = "two"` 实时更新绑定文本）。Express 是声明式程序，无法像 raw A2UI messages 那样逐组件增量——这是 DSL 换来的「更短、更不易错」的代价。
- **客户端编译器进懒加载 chunk**：`@a2ui/agent` + `antlr4ng` 让 SurfaceHost chunk gzip 692KB → **910KB**；仅在首张卡（live 或 settled）出现时加载。
- **`fs`/`path` stub**：`@a2ui/agent` 的 file-backed catalog 与 skill 落盘路径 import 了 Node 内置，被 barrel 带入 bundle 产生 `require("fs")`；用 `src/client/node-stubs.ts` alias 掉，build 产物 `require("fs")/require("path")` 计数归零。
- **范围**：只覆盖主模型直接调用；PTC 嵌套调用的流式路径不同，未做（与既有「PTC 无工具卡」限制同源）。
- 测试数：97 → **106**（新增 fold 逻辑、live 渲染、data-model 更新、bundle-loader 回归）。
