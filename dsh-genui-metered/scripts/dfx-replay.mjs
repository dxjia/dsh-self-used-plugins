#!/usr/bin/env node
/**
 * Offline DFX replay: folds ~/.dsh/sessions JSONL logs for billing-grade usage
 * and compares against the plugin's online estimates. Usage:
 *   node scripts/dfx-replay.mjs <sessionId> [--sessions-dir <dir>] [--dfx-dir <dir>]
 */
import { readFile, readdir } from 'node:fs/promises'
import { existsSync, readdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { homedir } from 'node:os'
import { join } from 'node:path'

const args = process.argv.slice(2)
const sessionId = args[0]
if (!sessionId) { console.error('usage: node scripts/dfx-replay.mjs <sessionId> [--sessions-dir <dir>] [--dfx-dir <dir>]'); process.exit(1) }
function flag(name, fallback) {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const sessionsDir = flag('--sessions-dir', join(homedir(), '.dsh', 'sessions'))
const dfxDir = flag('--dfx-dir', join(homedir(), '.dsh', 'genui-dfx'))

async function readJsonl(path) {
  const text = path.endsWith('.zstd')
    ? execFileSync('zstd', ['-d', '-c', path], { maxBuffer: 256 * 1024 * 1024 }).toString('utf8')
    : await readFile(path, 'utf8')
  return text.split('\n').filter(Boolean).map(line => { try { return JSON.parse(line) } catch { return null } }).filter(Boolean)
}

let sessionRoot = join(sessionsDir, sessionId)
if (!existsSync(sessionRoot)) {
  for (const slug of readdirSync(sessionsDir)) {
    const candidate = join(sessionsDir, slug, sessionId)
    if (existsSync(candidate)) { sessionRoot = candidate; break }
  }
}
let files = []
try { files = (await readdir(sessionRoot)).filter(name => name.endsWith('.jsonl') || name.endsWith('.jsonl.zstd')) } catch { console.error('session not found:', sessionRoot); process.exit(1) }
const events = []
for (const file of files) events.push(...await readJsonl(join(sessionRoot, file)))
events.sort((a, b) => (a.seq ?? 0) - (b.seq ?? 0))

let turns = 0, steps = 0, renderSteps = new Set(), skillLoads = 0, skillLoadSteps = new Set(), failures = 0
const usage = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, reasoning: 0, with: 0, missing: 0 }
const genuiCalls = new Set()
for (const event of events) {
  const data = event.data ?? {}
  if (event.type === 'turn/start') turns += 1
  if (event.type === 'tool/call' && data.name === 'genui_render') {
    genuiCalls.add(data.callId)
    renderSteps.add(String(data.turn) + ':' + String(data.step))
  }
  if (event.type === 'tool/call' && data.name === 'skill') {
    try {
      if (JSON.parse(data.arguments ?? '{}').name === 'a2ui-genui') {
        skillLoads += 1
        skillLoadSteps.add(String(data.turn) + ':' + String(data.step))
      }
    } catch {}
  }
  if (event.type === 'tool/call' && data.name === 'run_code') {
    const code = String((data.arguments && JSON.parse(data.arguments).code) || '')
    if (/tools\.skill\(\s*\{\s*name:\s*["']a2ui-genui/.test(code)) {
      skillLoads += 1
      skillLoadSteps.add(String(data.turn) + ':' + String(data.step))
    }
    if (/tools\.genui_render\s*\(/.test(code)) renderSteps.add(String(data.turn) + ':' + String(data.step))
  }
  if (event.type === 'tool/result' && data.error && genuiCalls.has(data.message?.toolCallId)) failures += 1
  if (event.type === 'assistant/message') {
    steps += 1
    if (data.usage) {
      usage.with += 1
      usage.input += data.usage.inputTokens ?? 0
      usage.output += data.usage.outputTokens ?? 0
      usage.cacheRead += data.usage.cacheReadTokens ?? 0
      usage.cacheWrite += data.usage.cacheWriteTokens ?? 0
      usage.reasoning += data.usage.reasoningTokens ?? 0
    } else usage.missing += 1
  }
}

// Record-based correction: nested PTC dispatches emit no tool/call events, so
// plugin records are the authoritative render source; DSL size is recovered
// from the express template literal inside run_code arguments.
let recordRenders = 0, recordFailures = 0, dslChars = 0
for (const event of events) {
  if (event.type === 'plugin:a2ui-genui/surface') {
    if (event.data && event.data.meta) recordRenders += 1
    else if (event.data && event.data.error) recordFailures += 1
  }
  if (event.type === 'tool/call' && event.data && event.data.name === 'run_code') {
    const code = String((event.data.arguments && JSON.parse(event.data.arguments).code) || '')
    for (const m of code.matchAll(/express\s*=\s*`([^`]*)`/g)) dslChars += m[1].length
  }
}
const recordDslEstimate = Math.ceil(dslChars / 4)

let online = null
try {
  const records = await readJsonl(join(dfxDir, sessionId + '.jsonl'))
  online = { records: records.length }
} catch {}
console.log(JSON.stringify({
  sessionId, source: 'session-jsonl-replay',
  turns, steps, renderSteps: renderSteps.size, skillLoads, failures,
  extraSteps: new Set([...renderSteps, ...skillLoadSteps]).size,
  measured: usage,
  onlineDfxRecords: online?.records ?? 0,
  recordRenders, recordFailures, recordDslEstimate,
}, null, 2))