/** Token and round-trip DFX: event attribution, dual-track accounting, JSONL persistence. */
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { existsSync, readdirSync, statSync } from 'node:fs'
import { appendFile, mkdir, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import type { Session } from '@deepseek-ai/dsh-session'
import type { SessionEvent } from '@deepseek-ai/dsh-session/types'
import type {} from '@deepseek-ai/dsh-session'
import { estimateContent } from '@deepseek-ai/dsh-token-meter/estimate'
import { GUIDANCE_SECTION } from './guidance.ts'
import { TOOL_DESCRIPTION } from './tool.ts'
import { A2UI_SKILL_CONTENT, A2UI_SKILL_DESCRIPTION } from './skill-content.ts'
import { GENUI_RECORD_TYPE } from './record.ts'

/** Session event types the DFX recorder folds; every other line is skipped without parsing. */
const FOLDED_EVENT_TYPES = new Set(['turn/start', 'tool/call', 'tool/result', 'assistant/message', 'user/message', GENUI_RECORD_TYPE])
import { readGenuiMeta } from './client/meta.ts'

/** One persisted DFX record; the JSONL stream is the offline replay source. */
export interface DfxRecord {
  readonly ts: number
  readonly sessionId: string
  readonly kind: 'render' | 'skill-load' | 'failure' | 'retry' | 'usage' | 'action' | 'step' | 'step-mark'
  readonly turn?: number | undefined
  readonly step?: number | undefined
  readonly detail?: Readonly<Record<string, unknown>>
}

/** Per-session counters and dual-track token totals. */
export interface DfxSummary {
  readonly sessionId: string
  readonly renders: number
  readonly renderSteps: number
  readonly skillLoads: number
  readonly validationFailures: number
  readonly retrySteps: number
  readonly actionFollowups: number
  readonly actionSteers: number
  readonly silentActions: number
  readonly extraSteps: number
  readonly turns: number
  readonly steps: number
  readonly measured: {
    readonly inputTokens: number
    readonly cacheReadTokens: number
    readonly cacheWriteTokens: number
    readonly outputTokens: number
    readonly reasoningTokens: number
    readonly stepsWithUsage: number
    readonly stepsMissingUsage: number
  }
  readonly estimated: {
    readonly residentPerStep: number
    readonly skillBody: number
    readonly skillCarrySteps: number
    readonly dslOutput: number
    readonly resultRender: number
    readonly renderCarrySteps: number
    readonly actionMessages: number
    readonly extraInput: number
    readonly extraOutput: number
  }
}

/** One session row for the picker, ordered unarchived-first. */
export interface SessionListing {
  readonly id: string
  readonly archived: boolean
}

interface SessionFold {
  renders: number
  renderSteps: Set<string>
  skillLoads: number
  skillLoadSteps: Set<string>
  skillLoadStep: number | undefined
  validationFailures: number
  retrySteps: Set<string>
  failedTurns: Set<number>
  actionFollowups: number
  actionSteers: number
  silentActions: number
  actionMessageTokens: number
  turns: Set<number>
  steps: number
  stepsAfterSkillLoad: number
  renderStepSeq: number[]
  dslOutput: number
  resultRender: number
  usage: { input: number; cacheRead: number; cacheWrite: number; output: number; reasoning: number; with: number; missing: number }
  retryOutput: number
  lastTurn: number | undefined
  lastStep: number | undefined
}

function emptyFold(): SessionFold {
  return {
    renders: 0, renderSteps: new Set(), skillLoads: 0, skillLoadSteps: new Set(), skillLoadStep: undefined,
    validationFailures: 0, retrySteps: new Set(), failedTurns: new Set(),
    actionFollowups: 0, actionSteers: 0, silentActions: 0, actionMessageTokens: 0,
    turns: new Set(), steps: 0, stepsAfterSkillLoad: 0, renderStepSeq: [], dslOutput: 0, resultRender: 0,
    usage: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, reasoning: 0, with: 0, missing: 0 },
    retryOutput: 0, lastTurn: undefined, lastStep: undefined,
  }
}

/** Flatten message content parts into plain text. */
function extractText(content: unknown): string {
  if (typeof content === 'string') return content
  if (!Array.isArray(content)) return ''
  const parts: string[] = []
  for (const part of content) {
    if (typeof part === 'string') { parts.push(part); continue }
    if (part !== null && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string') {
      parts.push((part as { text: string }).text)
    }
  }
  return parts.join('\n')
}

/** Heuristic text price under the harness token-meter estimator. */
export function estimateText(text: string): number {
  return estimateContent([{ type: 'text', text }])
}

const RESULT_RENDER_SAMPLE = 'Rendered UI surface "example" (12 components). It is visible to the user inline; refer to it in prose instead of repeating its content.'

/** Resident overhead estimate: guidance section + tool description/schema + skill catalog entry. */
export function residentOverheadEstimate(): number {
  const schema = JSON.stringify({ name: 'genui_render', description: TOOL_DESCRIPTION, parameters: { express: { type: 'string' }, title: { type: 'string' }, surfaceId: { type: 'string' } } })
  return estimateText(GUIDANCE_SECTION) + estimateText(schema) + estimateText(A2UI_SKILL_DESCRIPTION)
}

/**
 * Records genui attribution from the session event stream and persists one
 * JSONL stream per session under ~/.dsh/genui-dfx. Counters are exact event
 * facts; token figures split into measured adapter usage and heuristic
 * estimates, never merged into one unlabeled number.
 */
export class DfxRecorder {
  private readonly folds = new Map<string, SessionFold>()
  private readonly dir: string
  private readonly sessionsDir: string
  /** DSH workspace registry, which owns the archived-session list. */
  private readonly workspaceFile: string
  private persistEnabled = true
  /** True while folding a replayed stream, where actions come from the jsonl. */
  private replaying = false
  private readonly resident = residentOverheadEstimate()
  private readonly skillBody = estimateText(A2UI_SKILL_CONTENT)
  private readonly resultRender = estimateText(RESULT_RENDER_SAMPLE)

  /** @param dir - override for the record directory; defaults to ~/.dsh/genui-dfx. */
  constructor(dir?: string, sessionsDir?: string, workspaceFile?: string) {
    this.dir = dir ?? join(homedir(), '.dsh', 'genui-dfx')
    this.sessionsDir = sessionsDir ?? join(homedir(), '.dsh', 'sessions')
    this.workspaceFile = workspaceFile ?? join(homedir(), '.dsh', 'storages', 'workspace.json')
  }

  /** Subscribe the recorder to the session event stream for the fiber lifetime. */
  install(ctx: Context): void {
    ctx.effect(() => ctx.on('session/event', (session: Session, event: SessionEvent) => {
      this.ingest(session.id as string, event)
    }), 'a2ui-genui: DFX recorder')
  }

  /** Record one routed UI action from the host service. */
  recordAction(sessionId: string, mode: 'followup' | 'steer' | 'silent', messageText: string): void {
    const fold = this.fold(sessionId)
    if (mode === 'followup') fold.actionFollowups += 1
    else if (mode === 'steer') fold.actionSteers += 1
    else fold.silentActions += 1
    if (mode !== 'silent') fold.actionMessageTokens += estimateText(messageText)
    this.persist({ ts: Date.now(), sessionId, kind: 'action', detail: { mode } })
  }

  /** Summarize one session, replaying its JSONL stream when not yet folded. */
  async summarize(sessionId: string): Promise<DfxSummary> {
    if (!this.folds.has(sessionId)) await this.replay(sessionId)
    const fold = this.fold(sessionId)
    const renderCarrySteps = fold.renderStepSeq.reduce((sum, seq) => sum + Math.max(0, fold.steps - seq), 0)
    const usedGenui = fold.renders > 0 || fold.skillLoads > 0 || fold.validationFailures > 0
      || fold.actionFollowups > 0 || fold.actionSteers > 0 || fold.silentActions > 0
    const extraInput = usedGenui
      ? this.resident * fold.steps
        + this.skillBody * fold.stepsAfterSkillLoad
        + this.resultRender * renderCarrySteps
        + fold.actionMessageTokens
        + fold.validationFailures * estimateText('Component is not defined in the catalog. Please correct the syntax error in your Express DSL.')
      : 0
    return {
      sessionId,
      renders: fold.renders,
      renderSteps: fold.renderSteps.size,
      skillLoads: fold.skillLoads,
      validationFailures: fold.validationFailures,
      retrySteps: fold.retrySteps.size,
      actionFollowups: fold.actionFollowups,
      actionSteers: fold.actionSteers,
      silentActions: fold.silentActions,
      extraSteps: new Set([...fold.renderSteps, ...fold.skillLoadSteps]).size,
      turns: fold.turns.size,
      steps: fold.steps,
      measured: {
        inputTokens: fold.usage.input,
        cacheReadTokens: fold.usage.cacheRead,
        cacheWriteTokens: fold.usage.cacheWrite,
        outputTokens: fold.usage.output,
        reasoningTokens: fold.usage.reasoning,
        stepsWithUsage: fold.usage.with,
        stepsMissingUsage: fold.usage.missing,
      },
      estimated: {
        residentPerStep: this.resident,
        skillBody: this.skillBody,
        skillCarrySteps: fold.stepsAfterSkillLoad,
        dslOutput: fold.dslOutput,
        resultRender: this.resultRender,
        renderCarrySteps,
        actionMessages: fold.actionMessageTokens,
        extraInput,
        extraOutput: fold.dslOutput + fold.retryOutput,
      },
    }
  }

  /** Session ids the user archived, read from the workspace registry. */
  private async archivedIds(): Promise<Set<string>> {
    try {
      const raw = JSON.parse(await readFile(this.workspaceFile, 'utf8')) as { global?: { archivedSessionIds?: unknown } }
      const ids = raw.global?.archivedSessionIds
      if (!Array.isArray(ids)) return new Set()
      return new Set(ids.filter((id): id is string => typeof id === 'string'))
    } catch {
      // A missing or reshaped registry only costs the ordering, never the list.
      return new Set()
    }
  }

  /**
   * List all sessions from the global session directory: unarchived first, then
   * most recently active. Archived sessions stay reachable, just lower down.
   */
  async sessions(): Promise<SessionListing[]> {
    const root = this.sessionsDir
    const entries: { id: string; mtime: number }[] = []
    try {
      for (const slug of readdirSync(root)) {
        const slugDir = join(root, slug)
        const direct = join(slugDir, 'session.v4.jsonl.zstd')
        if (existsSync(direct)) {
          let mtime = 0
          try { mtime = statSync(direct).mtimeMs } catch { /* keep 0 */ }
          entries.push({ id: slug, mtime })
          continue
        }
        let subs: string[]
        try { subs = readdirSync(slugDir) } catch { continue }
        for (const id of subs) {
          const file = join(slugDir, id, 'session.v4.jsonl.zstd')
          if (!existsSync(file)) continue
          let mtime = 0
          try { mtime = statSync(file).mtimeMs } catch { /* keep 0 */ }
          entries.push({ id, mtime })
        }
      }
    } catch {
      return []
    }
    const archived = await this.archivedIds()
    const rank = (id: string): number => (archived.has(id) ? 1 : 0)
    return entries
      .sort((a, b) => rank(a.id) - rank(b.id) || b.mtime - a.mtime || a.id.localeCompare(b.id))
      .map(entry => ({ id: entry.id, archived: archived.has(entry.id) }))
  }

  private fold(sessionId: string): SessionFold {
    let fold = this.folds.get(sessionId)
    if (fold === undefined) {
      fold = emptyFold()
      this.folds.set(sessionId, fold)
    }
    return fold
  }

  /** Fold one session event into counters; the public seam for tests and replay. */
  ingest(sessionId: string, event: { type: string; time: number; data?: unknown }): void {
    const fold = this.fold(sessionId)
    const data = (event.data ?? {}) as Record<string, unknown>
    const turn = typeof data.turn === 'number' ? data.turn : undefined
    const step = typeof data.step === 'number' ? data.step : undefined
    if (turn !== undefined) fold.lastTurn = turn
    if (step !== undefined) fold.lastStep = step
    if (event.type === GENUI_RECORD_TYPE) {
      const payload = data
      const meta = readGenuiMeta(payload.meta)
      if (meta !== undefined) {
        fold.renders += 1
        fold.renderStepSeq.push(fold.steps)
        fold.dslOutput += typeof payload.dslTokens === 'number' ? payload.dslTokens : 0
        this.persist({ ts: event.time, sessionId, kind: 'render', turn: fold.lastTurn, step: fold.lastStep, detail: { dslTokens: typeof payload.dslTokens === 'number' ? payload.dslTokens : 0, source: 'record' } })
      } else if (typeof payload.error === 'string') {
        fold.validationFailures += 1
        if (fold.lastTurn !== undefined) fold.failedTurns.add(fold.lastTurn)
        this.persist({ ts: event.time, sessionId, kind: 'failure', turn: fold.lastTurn, step: fold.lastStep, detail: { source: 'record' } })
      }
      return
    }
    const stepKey = turn !== undefined && step !== undefined ? String(turn) + ':' + String(step) : undefined
    switch (event.type) {
      case 'turn/start':
        if (turn !== undefined) fold.turns.add(turn)
        break
      case 'user/message': {
        // The stream does not carry the interaction mode, so counts come from the
        // jsonl; only the message text is available here, and only on replay.
        // Harness user/message events carry source and content at the top of data;
        // some versions nest them under message, so accept either shape.
        const nested = data.message as { source?: { kind?: string }; content?: unknown } | undefined
        const source = (data.source as { kind?: string } | undefined)?.kind ?? nested?.source?.kind
        if (this.replaying && source === 'genui-action') {
          const text = extractText(data.content ?? nested?.content)
          if (text !== '') fold.actionMessageTokens += estimateText(text)
        }
        break
      }
      case 'tool/call': {
        const name = data.name
        if (name === 'genui_render') {
          if (stepKey !== undefined) {
            fold.renderSteps.add(stepKey)
            if (turn !== undefined && fold.failedTurns.has(turn)) fold.retrySteps.add(stepKey)
          }
          this.persist({ ts: event.time, sessionId, kind: 'step-mark', turn, step })
        } else if (name === 'skill') {
          try {
            const args = JSON.parse(String(data.arguments ?? '{}')) as { name?: unknown }
            if (args.name === 'a2ui-genui') {
              fold.skillLoads += 1
              if (stepKey !== undefined) fold.skillLoadSteps.add(stepKey)
              fold.skillLoadStep = fold.steps
              this.persist({ ts: event.time, sessionId, kind: 'skill-load', turn, step, detail: { direct: true } })
            }
          } catch { /* malformed skill arguments carry no genui attribution */ }
        } else if (name === 'run_code') {
          let code = ''
          try { code = String(JSON.parse(String(data.arguments ?? '{}')).code ?? '') } catch { /* keep empty */ }
          if (/tools\.skill\(\s*\{\s*name:\s*["']a2ui-genui/.test(code)) {
            fold.skillLoads += 1
            if (stepKey !== undefined) fold.skillLoadSteps.add(stepKey)
            fold.skillLoadStep = fold.steps
            this.persist({ ts: event.time, sessionId, kind: 'skill-load', turn, step, detail: { direct: false } })
          }
          if (/tools\.genui_render\s*\(/.test(code)) {
            if (stepKey !== undefined) {
              fold.renderSteps.add(stepKey)
              if (turn !== undefined && fold.failedTurns.has(turn)) fold.retrySteps.add(stepKey)
            }
            this.persist({ ts: event.time, sessionId, kind: 'step-mark', turn, step })
          }
        }
        break
      }
      case 'tool/result': {
        const message = data.message as { toolCallId?: string } | undefined
        const isError = data.error !== undefined
        const callId = message?.toolCallId
        if (callId !== undefined && this.genuiCalls.has(callId)) {
          if (isError) {
            fold.validationFailures += 1
            if (turn !== undefined) fold.failedTurns.add(turn)
            this.persist({ ts: event.time, sessionId, kind: 'failure', turn, step })
          }
        }
        break
      }
      case 'assistant/message': {
        fold.steps += 1
        if (fold.skillLoadStep !== undefined && fold.steps > fold.skillLoadStep) fold.stepsAfterSkillLoad += 1
        const usage = data.usage as { inputTokens?: number; cacheReadTokens?: number; cacheWriteTokens?: number; outputTokens?: number; reasoningTokens?: number } | undefined
        if (usage === undefined) {
          fold.usage.missing += 1
        } else {
          fold.usage.with += 1
          fold.usage.input += usage.inputTokens ?? 0
          fold.usage.cacheRead += usage.cacheReadTokens ?? 0
          fold.usage.cacheWrite += usage.cacheWriteTokens ?? 0
          fold.usage.output += usage.outputTokens ?? 0
          fold.usage.reasoning += usage.reasoningTokens ?? 0
          if (stepKey !== undefined && fold.retrySteps.has(stepKey)) fold.retryOutput += usage.outputTokens ?? 0
        }
        this.persist({ ts: event.time, sessionId, kind: 'usage', turn, step, detail: usage ?? { missing: true } })
        break
      }
      default:
        break
    }
    if (event.type === 'tool/call' && data.name === 'genui_render' && typeof data.callId === 'string') {
      this.genuiCalls.add(data.callId)
    }
  }

  private readonly genuiCalls = new Set<string>()

  private persist(record: DfxRecord): void {
    if (!this.persistEnabled) return
    const line = JSON.stringify(record) + '\n'
    void mkdir(this.dir, { recursive: true })
      .then(() => appendFile(join(this.dir, record.sessionId + '.jsonl'), line))
      .catch(() => { /* DFX persistence is best-effort; counters stay in memory */ })
  }

  private async replay(sessionId: string): Promise<void> {
    const file = this.locateSessionFile(sessionId)
    if (file !== undefined && await this.replayFromStream(sessionId, file)) {
      // Interaction modes only exist in the DFX jsonl, so merge them back in.
      await this.replayActions(sessionId)
      return
    }
    await this.replayJsonl(sessionId)
  }

  /** Top up interaction counts from the persisted action records. */
  private async replayActions(sessionId: string): Promise<void> {
    const fold = this.fold(sessionId)
    let text: string
    try {
      text = await readFile(join(this.dir, sessionId + '.jsonl'), 'utf8')
    } catch { return }
    for (const line of text.split('\n')) {
      if (line === '') continue
      let record: DfxRecord
      try { record = JSON.parse(line) as DfxRecord } catch { continue }
      if (record.kind !== 'action') continue
      const mode = record.detail?.mode
      if (mode === 'followup') fold.actionFollowups += 1
      else if (mode === 'steer') fold.actionSteers += 1
      else fold.silentActions += 1
    }
  }

  /** Locate one session's raw event-stream file across work-directory slugs. */
  private locateSessionFile(sessionId: string): string | undefined {
    const root = this.sessionsDir
    if (!existsSync(root)) return undefined
    const direct = join(root, sessionId, 'session.v4.jsonl.zstd')
    if (existsSync(direct)) return direct
    for (const slug of readdirSync(root)) {
      const candidate = join(root, slug, sessionId, 'session.v4.jsonl.zstd')
      if (existsSync(candidate)) return candidate
    }
    return undefined
  }

  /**
   * Stream-decompress the zstd event log and fold each relevant line on the fly,
   * so memory stays at a single line rather than the whole decompressed text.
   * The stream is append-ordered by seq, so no sort is needed.
   * @returns true when the stream was replayed, false to fall back to the jsonl.
   */
  private async replayFromStream(sessionId: string, file: string): Promise<boolean> {
    const previous = this.persistEnabled
    const wasReplaying = this.replaying
    this.persistEnabled = false
    this.replaying = true
    try {
      await new Promise<void>((resolve, reject) => {
        const child = spawn('zstd', ['-d', '-c', file], { stdio: ['ignore', 'pipe', 'ignore'] })
        const stdout = child.stdout
        if (stdout === null) { reject(new Error('zstd stdout unavailable')); return }
        const reader = createInterface({ input: stdout })
        reader.on('line', line => {
          const type = /^\{[^{]*?"type":"([^"]+)"/.exec(line)?.[1]
          if (type === undefined || !FOLDED_EVENT_TYPES.has(type)) return
          try {
            const event = JSON.parse(line) as { type: string; time: number; data?: unknown }
            this.ingest(sessionId, event)
          } catch { /* skip a malformed line */ }
        })
        child.on('error', reject)
        child.on('close', code => { if (code === 0) resolve(); else reject(new Error('zstd exit code ' + String(code))) })
      })
      return true
    } catch {
      return false
    } finally {
      this.persistEnabled = previous
      this.replaying = wasReplaying
    }
  }

  /** Fall back to the persisted DFX JSONL when the raw session stream is gone. */
  private async replayJsonl(sessionId: string): Promise<void> {
    const fold = this.fold(sessionId)
    let text: string
    try {
      text = await readFile(join(this.dir, sessionId + '.jsonl'), 'utf8')
    } catch { return }
    for (const line of text.split('\n')) {
      if (line === '') continue
      let record: DfxRecord
      try { record = JSON.parse(line) as DfxRecord } catch { continue }
      switch (record.kind) {
        case 'render':
          if (record.turn !== undefined && record.step !== undefined) {
            fold.renderSteps.add(String(record.turn) + ':' + String(record.step))
          } else {
            fold.renderSteps.add('legacy:' + String(fold.renders))
          }
          fold.renders += 1
          fold.renderStepSeq.push(fold.steps)
          fold.dslOutput += record.detail?.source === 'record'
            ? Number(record.detail?.dslTokens ?? 0)
            : estimateText('x'.repeat(Number(record.detail?.dslChars ?? 0)))
          break
        case 'step-mark':
          fold.renderSteps.add(String(record.turn) + ':' + String(record.step))
          break
        case 'skill-load':
          fold.skillLoads += 1
          fold.skillLoadSteps.add(String(record.turn) + ':' + String(record.step))
          fold.skillLoadStep = fold.steps
          break
        case 'failure':
          fold.validationFailures += 1
          if (record.detail?.source !== 'record') fold.renders = Math.max(0, fold.renders - 1)
          break
        case 'action': {
          const mode = record.detail?.mode
          if (mode === 'followup') fold.actionFollowups += 1
          else if (mode === 'steer') fold.actionSteers += 1
          else fold.silentActions += 1
          break
        }
        case 'usage': {
          fold.steps += 1
          if (fold.skillLoadStep !== undefined && fold.steps > fold.skillLoadStep) fold.stepsAfterSkillLoad += 1
          const usage = record.detail as { inputTokens?: number; outputTokens?: number; missing?: boolean } | undefined
          if (usage === undefined || usage.missing === true) fold.usage.missing += 1
          else {
            fold.usage.with += 1
            fold.usage.input += usage.inputTokens ?? 0
            fold.usage.output += usage.outputTokens ?? 0
          }
          break
        }
        default:
          break
      }
    }
  }
}