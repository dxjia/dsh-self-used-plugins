# 待办与已知遗留

记录**当前不做、但将来可能要做**的事项。每条写清：现象、触发条件、排查起点。开工时把它移到对应插件的 DESIGN.md，或直接删除。

---

## genui-metered：模板绑定下的文字重叠

**状态**：已知遗留，暂不修（当前用不到）

**现象**：用官方示例向量做渲染体检（`pnpm audit:render`）时，`chat-message` 与 `financial-data-grid` 两例出现文字重叠——列表标题叠在频道名上、资产名三行挤成一团。其余 41 例正常，且 43 例均无尺寸塌陷。

**涉及机制**：这两例都依赖**动态数据绑定**，而非内联字面量：

```json
{ "children": { "path": "/messages", "componentId": "message_template" } }
{ "text": { "@call": "formatDate", "args": { "value": { "@path": "timestamp" } } } }
```

即 List/Column 通过 `{path, componentId}` 按数据数组实例化模板子项，并用 `@call` 做格式化。两例还都用到 `Icon`（`name: "info"` / `"payment"`），图标资源缺失时可能退化为文本参与布局。

**为什么现在不修**：我们生成的 UI 是**一次性静态快照**——模型把数据直接内联进 `data.values`，渲染后不再随会话数据变化。模板实例化路径在我们的真实用例里几乎不触发，修它没有收益验证。

**何时会需要**：一旦支持 UI 随数据**增量刷新**（`updateDataModel`、双向绑定、交互后局部重渲染、或让一张卡片跨越多个回合持续更新），这条路径就是主路径，届时必须先修。

**排查起点**：
1. 用 `pnpm audit:render` 复现，锁定这两例；对比 `Row`/`Column` 在模板实例化时的 `display` 与子节点宽度；
2. 怀疑方向：模板子项复用时 DOM 节点 key 冲突（同一 template 被多次实例化却复用同一节点）、或 Icon 组件在无图标资源时宽度为 0 导致相邻文本定位塌陷；
3. 二者叠加：节点复用 + 零宽前驱，会让后续节点定位到同一坐标，表现为"文字叠在一起"。

---

## genui-metered：雷达图缺失

**状态**：契约里没有，暂不做

**现象**：图表契约（`ChartSpec`）的 `kind` 支持 bar/line/area/scatter/bubble/pie/donut/candle，**不含 radar**。

**原因**：Vega-Lite 不支持极坐标折线——`theta`/`radius` 通道与 `line` mark 不兼容，编译时通道被丢弃（已实测）。不是配置问题，是库能力边界。

**何时会需要**：需要多维度能力对比（团队画像、模型评测雷达）时。

**做法**：契约里加 `kind: 'radar'`（字段：维度 + 各系列值），由新 adapter 实现——ECharts 原生支持 radar；若坚持 Vega，需在 adapter 里手工做极坐标 → 笛卡尔坐标变换后画闭合多边形。

**注意**：不要为了雷达图把 Vega-Lite 硬塞，会退化成手写坐标计算，不如换 adapter。

---

## genui-metered：移除 Vega 运行时（体积）

**状态**：待做——当前 Vega 与 ECharts 并存

**现象**：切换到 ECharts 后，为了让历史 Vega-Lite 记录继续可渲染，两条路径并存，renderer chunk 达 **4.8MB / gzip 1141KB**。纯 ECharts 预计可降到约 2MB。

**为什么暂不删**：历史记录里存的是 Vega-Lite spec，直接删 Vega 会让老卡片无法渲染——这是不可接受的回归。必须先做转换并验证覆盖率。

**做法**：
1. 写 `legacyVegaToChartSpec(spec)`：覆盖模型实际写过的子集（`mark` + `encoding.x/y/color/size` + `sort` + `tooltip`，arc→donut，circle→bubble，layer(rule+bar)→candle）；
2. 用真实历史会话统计转换成功率，要求接近 100% 才可删 Vega；
3. 转换失败的记录降级为明确提示，而不是静默空白；
4. 删除 `adapters/vega.ts` 与 vega/vega-lite/vega-embed 依赖，重新量体积。

**注意**：不要再引入动态 import 来懒加载 Vega——二层 chunk hop 在客户端 loader 上已验证不可靠。

---

## genui-metered：渲染库可选化（Vega → ECharts）

**状态**：已实施（ECharts 为默认，Vega 仅服务历史记录）

图表已收敛为「中立契约 + adapter」（见仓库 AGENTS.md），换库不需要改模型契约、skill、持久化格式或既有测试。当前只实现了 `adapters/vega.ts`。

**动机**：Vega-Lite 的美学默认值偏"规范正确"，做精致视觉要持续和它对抗（圆角触发 group 包裹不渲染、离散轴生成 step 信号压缩绘图区、绘图区边框藏在 `config.style.cell`、渐变无法按 datum 动态生成）。ECharts 在这些点上原生支持。

**工作量**：新增 `adapters/echarts.ts` + 一个选择开关 + 按需打包（ECharts 全量很大，必须按需 import）；`ChartSpec` 已是中立格式，否则改造成本会高得多。

**前置验证**：先量按需打包后的真实体积（目标 < 400KB raw），并跑通 `pnpm audit:render` 与图表风格截图对比，再决定是否切换默认。