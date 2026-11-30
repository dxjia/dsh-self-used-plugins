/** DFX attribution, dual-track totals, and JSONL replay behavior. */
import { execFileSync } from 'node:child_process'
import { mkdirSync, utimesSync, writeFileSync } from 'node:fs'
import { appendFile, mkdir, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, describe, expect, it } from 'vitest'
import { DfxRecorder, estimateText, residentOverheadEstimate } from '../src/dfx.ts'
import { A2UI_SKILL_CONTENT } from '../src/skill-content.ts'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'

const dirs: string[] = []
async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'genui-dfx-'))
  dirs.push(dir)
  return dir
}
afterAll(async () => { await Promise.all(dirs.map(dir => rm(dir, { recursive: true, force: true }))) })

function event(type: string, data: Record<string, unknown>, seq: number): SessionEvent {
  return { type, seq, time: 1000 + seq, data } as unknown as SessionEvent
}
const usage = { inputTokens: 100, outputTokens: 30, cacheReadTokens: 5000, cacheWriteTokens: 200, reasoningTokens: 5 }

describe('DfxRecorder', () => {
  it('attributes renders, skill loads, failures, retries, and actions', async () => {
    const recorder = new DfxRecorder(await tempDir())
    const sid = 's1'
    recorder.ingest(sid, event('turn/start', { turn: 1 }, 1))
    recorder.ingest(sid, event('tool/call', { turn: 1, step: 1, callId: 'c0', name: 'skill', arguments: JSON.stringify({ name: 'a2ui-genui' }) }, 2))
    recorder.ingest(sid, event('assistant/message', { turn: 1, step: 1, usage }, 3))
    recorder.ingest(sid, event('tool/call', { turn: 1, step: 2, callId: 'c1', name: 'genui_render', arguments: JSON.stringify({ express: 'root = Text("hi")' }) }, 4))
    recorder.ingest(sid, event('tool/result', { turn: 1, step: 2, message: { toolCallId: 'c1' } }, 5))
    recorder.ingest(sid, event('plugin:a2ui-genui/surface', { callId: 'c1', meta: { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{}], title: null }, dslTokens: 40 }, 101))
    recorder.ingest(sid, event('assistant/message', { turn: 1, step: 2, usage }, 6))
    recorder.ingest(sid, event('tool/call', { turn: 1, step: 3, callId: 'c2', name: 'genui_render', arguments: JSON.stringify({ express: 'root = Nope(1)' }) }, 7))
    recorder.ingest(sid, event('tool/result', { turn: 1, step: 3, message: { toolCallId: 'c2' }, error: { code: 'GENUI_INVALID_SPEC' } }, 8))
    recorder.ingest(sid, event('tool/call', { turn: 1, step: 4, callId: 'c3', name: 'genui_render', arguments: JSON.stringify({ express: 'root = Text("fixed")' }) }, 9))
    recorder.ingest(sid, event('tool/result', { turn: 1, step: 4, message: { toolCallId: 'c3' } }, 10))
    recorder.ingest(sid, event('plugin:a2ui-genui/surface', { callId: 'c3', meta: { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{}], title: null }, dslTokens: 30 }, 102))
    recorder.recordAction(sid, 'followup', '[genui-action] surface=main action=pick context={}')
    recorder.recordAction(sid, 'silent', 'ignored')
    const summary = await recorder.summarize(sid)
    expect(summary.renders).toBe(2)
    expect(summary.renderSteps).toBe(3)
    expect(summary.skillLoads).toBe(1)
    expect(summary.validationFailures).toBe(1)
    expect(summary.retrySteps).toBe(1)
    expect(summary.actionFollowups).toBe(1)
    expect(summary.silentActions).toBe(1)
    // renderSteps {1:2,1:3,1:4} ∪ skillLoadSteps {1:1} = 4; retry step already in renderSteps
    expect(summary.extraSteps).toBe(4)
    expect(summary.measured.inputTokens).toBe(200)
    expect(summary.measured.outputTokens).toBe(60)
    expect(summary.measured.stepsWithUsage).toBe(2)
    expect(summary.estimated.dslOutput).toBeGreaterThan(0)
    expect(summary.estimated.extraInput).toBeGreaterThan(summary.estimated.residentPerStep * summary.steps)
  })


  it('counts nested PTC skill-load and render as model steps', async () => {
    const recorder = new DfxRecorder(await tempDir())
    const meta = { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{}], title: null }
    recorder.ingest('ptc', event('tool/call', { turn: 1, step: 1, callId: 'r1', name: 'run_code', arguments: JSON.stringify({ code: 'const s = await tools.skill({ name: "a2ui-genui" });' }) }, 0))
    recorder.ingest('ptc', event('tool/call', { turn: 1, step: 2, callId: 'r2', name: 'run_code', arguments: JSON.stringify({ code: 'await tools.genui_render({ express: "root = Text(...)" })' }) }, 1))
    recorder.ingest('ptc', event('plugin:a2ui-genui/surface', { callId: 'n1', meta, dslTokens: 50 }, 2))
    recorder.ingest('ptc', event('plugin:a2ui-genui/surface', { callId: 'n2', error: 'GENUI_INVALID_SPEC' }, 3))
    recorder.ingest('ptc', event('tool/call', { turn: 1, step: 3, callId: 'r3', name: 'run_code', arguments: JSON.stringify({ code: 'await tools.genui_render({ express: "root = Fixed()" })' }) }, 4))
    recorder.ingest('ptc', event('plugin:a2ui-genui/surface', { callId: 'n3', meta, dslTokens: 60 }, 5))
    recorder.ingest('ptc', event('assistant/message', { turn: 1, step: 3, usage }, 6))
    const summary = await recorder.summarize('ptc')
    expect(summary.renders).toBe(2)
    expect(summary.validationFailures).toBe(1)
    expect(summary.skillLoads).toBe(1)
    expect(summary.renderSteps).toBe(2)
    expect(summary.retrySteps).toBe(1)
    expect(summary.estimated.dslOutput).toBe(110)
    expect(summary.estimated.extraOutput).toBe(140)
    // skill-load step {1:1} + render steps {1:2,1:3} = 3; retry step already counted
    expect(summary.extraSteps).toBe(3)
  })
  it('reports zero extra input for a session that never used genui', async () => {
    const recorder = new DfxRecorder(await tempDir(), await tempDir())
    recorder.ingest('plain', event('assistant/message', { turn: 1, step: 1, usage }, 1))
    recorder.ingest('plain', event('assistant/message', { turn: 1, step: 2, usage }, 2))
    const summary = await recorder.summarize('plain')
    expect(summary.estimated.extraInput).toBe(0)
    expect(summary.estimated.extraOutput).toBe(0)
    expect(summary.extraSteps).toBe(0)
  })

  it('keeps interaction counts and message tokens when replaying from the stream', async () => {
    const dir = await tempDir()
    const sessionsDir = await tempDir()
    const sid = 'action-replay'
    const meta = { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{}], title: null }
    // interactions live only in the DFX jsonl, because the stream has no mode
    await mkdir(dir, { recursive: true })
    await appendFile(join(dir, sid + '.jsonl'), [
      JSON.stringify({ ts: 1, sessionId: sid, kind: 'action', detail: { mode: 'followup' } }),
      JSON.stringify({ ts: 2, sessionId: sid, kind: 'action', detail: { mode: 'steer' } }),
    ].join('\n') + '\n')
    const events = [
      { type: 'plugin:a2ui-genui/surface', seq: 0, time: 10, data: { callId: 'c1', meta, dslTokens: 20 } },
      {
        type: 'user/message',
        seq: 1,
        time: 11,
        data: { role: 'user', source: { kind: 'genui-action' }, content: [{ type: 'text', text: '[genui-action] surface=s action=submit' }] },
      },
      { type: 'assistant/message', seq: 2, time: 12, data: { turn: 1, step: 1, usage } },
    ]
    const raw = events.map(e => JSON.stringify(e)).join('\n') + '\n'
    mkdirSync(join(sessionsDir, sid), { recursive: true })
    writeFileSync(join(sessionsDir, sid, 'session.v4.jsonl.zstd'), execFileSync('zstd', ['-c'], { input: raw }))
    const summary = await new DfxRecorder(dir, sessionsDir).summarize(sid)
    expect(summary.actionFollowups).toBe(1)
    expect(summary.actionSteers).toBe(1)
    expect(summary.estimated.actionMessages).toBeGreaterThan(0)
    expect(summary.renders).toBe(1)
  })

  it('lists unarchived sessions before archived ones', async () => {
    const dir = await tempDir()
    const sessionsDir = await tempDir()
    const workspaceFile = join(await tempDir(), 'workspace.json')
    // three sessions with distinct mtimes; the archived one is the newest
    const write = async (id: string, ageMs: number): Promise<void> => {
      const folder = join(sessionsDir, 'slug', id)
      await mkdir(folder, { recursive: true })
      const file = join(folder, 'session.v4.jsonl.zstd')
      writeFileSync(file, execFileSync('zstd', ['-c'], { input: '{"type":"turn/start","seq":0,"time":1,"data":{"turn":1}}\n' }))
      const past = new Date(Date.now() - ageMs)
      utimesSync(file, past, past)
    }
    await write('old-open', 300000)
    await write('new-archived', 1000)
    await write('mid-open', 60000)
    writeFileSync(workspaceFile, JSON.stringify({ global: { archivedSessionIds: ['new-archived'] } }))
    const order = await new DfxRecorder(dir, sessionsDir, workspaceFile).sessions()
    expect(order[order.length - 1]).toEqual({ id: 'new-archived', archived: true })
    expect(order.slice(0, 2).map(entry => entry.id)).toEqual(['mid-open', 'old-open'])
    expect(order.slice(0, 2).every(entry => !entry.archived)).toBe(true)
  })

  it('still lists sessions when the workspace registry is missing', async () => {
    const sessionsDir = await tempDir()
    const folder = join(sessionsDir, 'slug', 'only-one')
    await mkdir(folder, { recursive: true })
    writeFileSync(join(folder, 'session.v4.jsonl.zstd'), execFileSync('zstd', ['-c'], { input: '{"type":"turn/start","seq":0,"time":1,"data":{"turn":1}}\n' }))
    const order = await new DfxRecorder(await tempDir(), sessionsDir, join(await tempDir(), 'absent.json')).sessions()
    expect(order).toEqual([{ id: 'only-one', archived: false }])
  })

  it('marks steps without adapter usage as missing', async () => {
    const recorder = new DfxRecorder(await tempDir())
    recorder.ingest('s2', event('assistant/message', { turn: 1, step: 1 }, 1))
    const summary = await recorder.summarize('s2')
    expect(summary.measured.stepsMissingUsage).toBe(1)
    expect(summary.measured.stepsWithUsage).toBe(0)
  })

  it('replays a PTC session from the raw event stream, not the legacy jsonl', async () => {
    const dir = await tempDir()
    const sessionsDir = await tempDir()
    const sid = 'ptc-stream'
    const meta = { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{}], title: null }
    const legacy = JSON.stringify({ ts: 1, sessionId: sid, kind: 'render', detail: { dslTokens: 40, source: 'record' } }) + '\n'
    await mkdir(dir, { recursive: true })
    await appendFile(join(dir, sid + '.jsonl'), legacy)
    const events = [
      { type: 'tool/call', seq: 0, time: 1000, data: { turn: 1, step: 1, name: 'run_code', arguments: JSON.stringify({ code: 'const s = await tools.skill({ name: "a2ui-genui" });' }) } },
      { type: 'tool/call', seq: 1, time: 1001, data: { turn: 1, step: 2, name: 'run_code', arguments: JSON.stringify({ code: 'await tools.genui_render({ express: "root = Text(...)" })' }) } },
      { type: 'plugin:a2ui-genui/surface', seq: 2, time: 1002, data: { callId: 'n1', meta, dslTokens: 40 } },
      { type: 'assistant/message', seq: 3, time: 1003, data: { turn: 1, step: 2, usage } },
    ]
    const raw = events.map(e => JSON.stringify(e)).join('\n') + '\n'
    mkdirSync(join(sessionsDir, sid), { recursive: true })
    writeFileSync(join(sessionsDir, sid, 'session.v4.jsonl.zstd'), execFileSync('zstd', ['-c'], { input: raw }))
    const recorder = new DfxRecorder(dir, sessionsDir)
    const summary = await recorder.summarize(sid)
    expect(summary.extraSteps).toBe(2)
    expect((await recorder.sessions()).map(entry => entry.id)).toContain(sid)
    expect(summary.skillLoads).toBe(1)
    expect(summary.renders).toBe(1)
    expect(summary.renderSteps).toBe(1)
  })

  it('replays persisted records into a fresh recorder', async () => {
    const dir = await tempDir()
    const sessionsDir = await tempDir()
    const first = new DfxRecorder(dir, sessionsDir)
    first.ingest('s3', event('tool/call', { turn: 1, step: 1, callId: 'c1', name: 'genui_render', arguments: JSON.stringify({ express: 'root = Text("hi")' }) }, 1))
    first.ingest('s3', event('tool/result', { turn: 1, step: 1, message: { toolCallId: 'c1' } }, 2))
    first.ingest('s3', event('plugin:a2ui-genui/surface', { callId: 'c1', meta: { version: '1.0', surfaceId: 's', catalogId: 'c', messages: [{}], title: null }, dslTokens: 25 }, 101))
    first.recordAction('s3', 'steer', 'text')
    await new Promise(resolve => setTimeout(resolve, 150))
    const second = new DfxRecorder(dir, sessionsDir)
    const summary = await second.summarize('s3')
    expect(summary.renders).toBe(1)
    expect(summary.actionSteers).toBe(1)
  })
})

describe('token budget gates', () => {
  it('keeps resident overhead within the 500-token budget', () => {
    expect(residentOverheadEstimate()).toBeLessThanOrEqual(500)
  })
  it('keeps the skill body in the designed one-time band', () => {
    const tokens = estimateText(A2UI_SKILL_CONTENT)
    expect(tokens).toBeGreaterThan(3000)
    expect(tokens).toBeLessThanOrEqual(8000)
  })
})