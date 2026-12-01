#!/usr/bin/env node
/**
 * Maintainer-only generator: builds src/skill-content.ts from the A2UI golden
 * skill samples. The emitted artifact is committed so end users never need the
 * A2UI reference repository. Usage: node scripts/build-skill.mjs <a2ui-repo-root>
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

const BT = String.fromCharCode(96)
const root = process.argv[2]
if (!root) { console.error('usage: node scripts/build-skill.mjs <a2ui-repo-root>'); process.exit(1) }
const stripFrontmatter = (text) => text.replace(/^---[\s\S]*?---\n/, '')
const core = stripFrontmatter(readFileSync(join(root, 'conformance/test_data/skills/express_core.skill.md'), 'utf8'))
const catalog = stripFrontmatter(readFileSync(join(root, 'conformance/test_data/skills/express_basic_catalog.skill.md'), 'utf8'))

const channelOld = /IMPORTANT: You MUST always surround[\s\S]*?envelopes automatically\./
if (!channelOld.test(core)) { console.error('build-skill: sentinel paragraph not found; golden sample changed'); process.exit(1) }
const coreAdapted = core.replace(channelOld,
  'Output channel: pass the complete Express program as the ' + BT + 'express' + BT + ' string argument of the ' + BT + 'genui_render' + BT + ' tool. ' +
  'Do NOT output ' + BT + '<a2ui>' + BT + ' sentinel tags, markdown code fences, or raw JSON envelopes; the host compiles the argument ' +
  'into protocol messages automatically. Write normal prose before and after the tool call; the rendered card appears ' +
  'inline in the conversation at the call position.')

const usage = [
  '',
  '## Using genui_render in DeepSeek Harness',
  '',
  '1. Call the ' + BT + 'genui_render' + BT + ' tool with ' + BT + 'express' + BT + ' (the complete program, one surface), optional ' + BT + 'title' + BT + ' (short card label), optional ' + BT + 'surfaceId' + BT + '.',
  '2. One call renders one complete surface. Keep it small: prefer <= 20 components; the host rejects programs over 64 components or 8000 characters.',
  '3. Most answers should stay plain text. Use a UI view when a visual or interactive presentation materially helps: forms, comparisons, dashboards, status cards, pickers, diagrams, and step-by-step visual explanations. If a diagram, comparison table, or multi-step derivation would be clearer with visual layout, consider a card.',
  '4. Refer to the rendered card in prose; do not repeat its full content as text.',
  '5. On a validation error, read the diagnostic, fix the program, and call again (at most twice); otherwise fall back to a plain-text answer.',
  '6. Button/form ' + BT + 'Event(...)' + BT + ' actions reach you as a new user message ' + BT + '[genui-action] ...' + BT + ' with the bound context; answer it, optionally rendering an updated card.',
  '',
  '### Example',
  '',
  'User: "Compare these two flights and let me pick one."',
  '',
  'Prose: "Here is a comparison card; pick the flight you prefer."',
  'Tool call ' + BT + 'genui_render' + BT + ' express argument:',
  BT + BT + BT,
  'surface("flight_picker")',
  '$/selected = ""',
  'header = Row([Text("Flight comparison"), Text("Pick one")])',
  'optA = Card(Column([Text("MU 5101 · 08:00 → 10:15"), Text("¥ 640 · nonstop"), Button(Text("Choose MU 5101"), action=Event("pick_flight", {flight: "MU5101"}))]))',
  'optB = Card(Column([Text("CA 1832 · 09:30 → 11:50"), Text("¥ 520 · 1 stop"), Button(Text("Choose CA 1832"), action=Event("pick_flight", {flight: "CA1832"}))]))',
  'root = Card(Column([header, optA, optB]))',
  BT + BT + BT,
  'Then a short prose sentence pointing at the card. When ' + BT + '[genui-action] ... pick_flight ...' + BT + ' arrives, confirm the choice in prose.',
  '',
  "### Diagrams with inline SVG",
  "",
  "For geometric figures and annotated illustrations, use Image with an inline SVG data URL:",
  "1. Write a small SVG: viewBox for scaling, single-quoted attributes, no script tags, no external references, under ~1500 characters.",
  "2. Percent-encode < as %3C, > as %3E, # as %23; spaces and single quotes may stay as-is.",
  "3. Pass it as Image(\"data:image/svg+xml,<encoded>\"). SVG inside an img element cannot execute scripts (browser sandbox).",
  "4. Put explanations in Text components around the image, not inside the SVG.",
  "",
  "### Example: triangle angle-sum proof card",
  "",
  "User: \"Explain why the angles of a triangle sum to 180 degrees.\"",
  "Prose: \"Here is the parallel-line proof as a card:\"",
  BT + BT + BT,
  "diagram = Image(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 300 170'%3E%3Cline x1='20' y1='30' x2='280' y2='30' stroke='%238a8a8a' stroke-width='1.5'/%3E%3Cpolygon points='150,30 60,140 240,140' fill='none' stroke='%23333' stroke-width='2'/%3E%3Ctext x='143' y='20' font-size='14'%3EA%3C/text%3E%3Ctext x='42' y='158' font-size='14'%3EB%3C/text%3E%3Ctext x='246' y='158' font-size='14'%3EC%3C/text%3E%3Ctext x='8' y='24' font-size='12'%3ED%3C/text%3E%3Ctext x='284' y='24' font-size='12'%3EE%3C/text%3E%3C/svg%3E\")",
  "root = Card(Column([Text(\"Why the three angles sum to 180°\"), diagram, Text(\"Draw DE through A parallel to BC. Alternate interior angles give angle DAB = angle B and angle EAC = angle C; the three angles at A form a straight angle, 180°.\")]))",
  BT + BT + BT,
  "Then one prose sentence pointing at the card. For a deeper answer, add a second card or prose covering the walking-around-360° view and the spherical/hyperbolic comparison.",
  "",
  "### Charts with the Chart component",
  "",
  "Chart takes one neutral chart map: a kind, inline rows, and field references. The renderer owns every visual decision, so you never describe colours, shapes, or library internals.",
  "chart = Chart({kind: \"bar\", data: [{model: \"Alpha\", elo: 1527}, {model: \"Beta\", elo: 1506}], x: {field: \"model\", type: \"nominal\"}, y: {field: \"elo\", type: \"quantitative\"}, sort: \"desc\"}, 260)",
  "kinds: bar, line, area, scatter, bubble, pie, donut, candle.",
  "channels: \"x\" and \"y\" are the axes (either one may be the category, which makes bars horizontal); \"value\" is the measure for pie and donut; \"series\" splits rows into coloured series or stacks; \"size\" is the bubble radius; \"sort\": \"desc\" ranks by the measure (omit it to keep your data order); \"title\" is optional.",
  "For a candle chart every row carries d, open, high, low, close and \"x\" names the category column (commonly d).",
  "Do NOT pass mark, encoding, layer, transform, or style keys such as color, cornerRadius, opacity or strokeWidth: they are library-specific and ignored. Give data and fields only.",
  "Keep specs under ~1500 characters; inline data only, no external URLs. Wrap the chart in Card/Column with a Text heading rather than a chart title.",
  "",
  "### Sequences with Timeline and Steps",
  "",
  "Timeline lists events in order; Steps shows the stages of one process. Both take a title plus entries with a status of ok, warn, error, or pending. Pass no colours or icons: the renderer maps status to the host palette.",
  "",
  "timeline = Timeline({title: \"Incident timeline\", items: [{at: \"09:12\", title: \"Alert fired\", detail: \"P99 above 800ms\", status: \"warn\"}, {at: \"09:19\", title: \"Connections raised\", status: \"ok\"}, {at: \"10:05\", title: \"Post-mortem\", status: \"pending\"}]})",
  "steps = Steps({title: \"Release pipeline\", current: 2, steps: [{title: \"Type check\"}, {title: \"Build\"}, {title: \"Contract check\", detail: \"comparing schemas\"}, {title: \"Regression tests\"}, {title: \"Packaging\"}]})",
  "",
  "Steps: \"current\" is the zero-based index of the stage in progress; earlier stages read as done and later ones as pending. Set a stage \"status\" only to override that, such as an \"error\" stage before the current one.",
  "\"direction\" is \"auto\" (default), \"horizontal\", or \"vertical\". Keep it on auto: a narrow card falls back to vertical on its own. Force vertical when labels are long or there are more than six stages.",
  "Timeline prints each entry's \"at\" label verbatim, so keep it short (\"09:12\", \"Day 3\", \"12-02\"). If no entry has one, the time column disappears.",
  "Keep both lists under about ten entries; beyond that the card reads worse than prose.",
  "",
  "CRITICAL binding syntax: data bindings are UNQUOTED. Text($rank) binds; Text(\"$rank\") is the literal string \"$rank\" and will display verbatim. Same for $/absolute paths.",
  "",
  "### Example: templated leaderboard rows",
  "",
  "row = Row([Text($rank, variant=\"caption\", weight=1), Text($name, weight=7), Text($score, weight=1)])",
  "lst = Column(_template($/items, row))",
  "root = Card(Column([Text(\"Leaderboard\"), lst]))",
  "$/items = [{rank: \"1\", name: \"Alpha\", score: \"1500\"}, {rank: \"2\", name: \"Beta\", score: \"1400\"}]",
  "",
  "Chart choice: numeric rankings, trends, and comparisons should prefer Chart (bar for rankings/categories, line for trends) over text tables; tables only when exact per-row lookup matters.",
  "",
  "### Example: ranking as a bar chart",
  "",
  "chart = Chart({kind: \"bar\", data: [{model: \"Alpha\", elo: 1527}, {model: \"Beta\", elo: 1506}, {model: \"Gamma\", elo: 1488}], x: {field: \"model\", type: \"nominal\"}, y: {field: \"elo\", type: \"quantitative\"}, sort: \"desc\"}, 260)",
  "root = Card(Column([Text(\"Model ranking (Elo)\"), chart]))",
  "",
].join('\n')

const content = coreAdapted.trimEnd() + '\n\n' + catalog.trimEnd() + '\n' + usage
const header = [
  '/**',
  ' * Generated by scripts/build-skill.mjs from A2UI golden skill samples',
  ' * (Apache-2.0, Copyright 2024 Google LLC). Do not edit by hand; rerun the',
  ' * generator against the pinned A2UI reference and review the diff.',
  ' * @module dsh-genui-metered/skill-content',
  ' */',
  '',
  '/** Skill name addressed by the native skill tool. */',
  "export const A2UI_SKILL_NAME = 'a2ui-genui'",
  '',
  '/** Catalog routing description shown to the model. */',
  'export const A2UI_SKILL_DESCRIPTION =',
  "  'A2UI Express DSL contract and basic catalog component signatures for rendering interactive UI views with the genui_render tool. Load before the first genui_render call in a session.'",
  '',
  '/** Extra routing guidance. */',
  'export const A2UI_SKILL_WHEN_TO_USE =',
  "  'When the answer would materially benefit from an interactive or visual UI view (form, comparison, dashboard, status card, picker) and you are about to call genui_render.'",
  '',
  '/** Complete skill body loaded on demand (~6k tokens). */',
].join('\n')
const out = header + '\nexport const A2UI_SKILL_CONTENT = ' + JSON.stringify(content) + '\n'
writeFileSync(join(import.meta.dirname, '../src/skill-content.ts'), out)
console.log('skill-content.ts written:', content.split(/\s+/).length, 'words')