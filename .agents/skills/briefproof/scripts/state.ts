#!/usr/bin/env node
/**
 * Briefproof state ledger CLI — OpenCode port of the Claude Code plugin's
 * `mcp__briefproof__state` tool (MIT, dmitribogatenkov/briefproof).
 *
 * Usage (from project root):
 *   node ".agents/skills/briefproof/scripts/state.ts" show
 *   node ".agents/skills/briefproof/scripts/state.ts" init --project "Demo app" --mode ask
 *   node ".agents/skills/briefproof/scripts/state.ts" add_requirements --quote "users can sign up"
 *   node ".agents/skills/briefproof/scripts/state.ts" set_requirement --id R01 --status done --file src/app.ts --note "test passed"
 *   node ".agents/skills/briefproof/scripts/state.ts" add_tickets --ticket "Booking form|R01,R02|review"
 *   @' {"action":"show"} '@ | node ".agents/skills/briefproof/scripts/state.ts"
 *
 * Actions: init, stage, mode, add_requirements, set_requirement, add_tickets,
 * set_ticket, gate, log, check, show, budget, recheck, snapshot.
 */
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const ROOT = '.briefproof'
const CURRENT = `${ROOT}/current`
const STAGES = ['preflight', 'manifest', 'briefing', 'spec', 'plan', 'build', 'accept', 'done']
const ADOPT_STAGES = ['preflight', 'manifest', 'briefing', 'accept', 'done']
const CHECK_STAGES = ['preflight', 'manifest', 'accept', 'done']
const LABELS = {
  preflight: 'Preflight', manifest: 'Manifest', briefing: 'Briefing', spec: 'Spec',
  plan: 'Plan', build: 'Build', accept: 'Acceptance', done: 'Done',
}
const REQ_STATUS = ['open', 'in-spec', 'done', 'partial', 'deferred', 'dropped', 'broken']
const TICKET_STATUS = ['todo', 'running', 'review', 'done', 'failed']
const GATES = ['G1', 'G2', 'G3', 'G4']
const GATE_RESULTS = ['pass', 'fail', 'pending']
const KINDS = ['build', 'change', 'adopt', 'check']

class Refusal extends Error {}
const refuse = (msg) => { throw new Refusal(msg) }
const str = v => (typeof v === 'string' && v.trim() ? v.trim() : undefined)
const strings = v => (Array.isArray(v) ? v.map(str).filter(Boolean) : [])
const pad = n => String(n).padStart(2, '0')
const stagesFor = kind => (kind === 'adopt' ? ADOPT_STAGES : kind === 'check' ? CHECK_STAGES : STAGES)
const gatesFor = kind => (kind === 'adopt' ? ['G1', 'G4'] : kind === 'check' ? ['G4'] : GATES)
const verifies = s => s.kind === 'adopt' || s.kind === 'check'
const unmet = s => (s.kind === 'check' ? 'not met' : 'no longer holds')
const slug = s => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 32) || 'run'

function runDir() {
  if (existsSync(CURRENT)) {
    const rel = readFileSync(CURRENT, 'utf8').trim()
    if (rel) return `${ROOT}/${rel}`
  }
  if (existsSync(`${ROOT}/state.json`)) return ROOT
  return null
}
function loadState(dir = runDir()) {
  if (!dir || !existsSync(`${dir}/state.json`)) return null
  try { return JSON.parse(readFileSync(`${dir}/state.json`, 'utf8')) }
  catch { refuse(`${dir}/state.json is unreadable; restore it from git rather than editing by hand`) }
}
function addLog(s, msg) {
  s.log = [...(s.log ?? []), { t: Date.now(), msg }].slice(-200)
}
function find(items, id) {
  const want = str(id)?.toUpperCase() ?? refuse('id is required')
  return items.find(x => x.id === want) ?? refuse(`unknown id ${want}`)
}
function newRun(project, mode, opts = {}) {
  const now = Date.now()
  const kind = opts.kind ?? 'build'
  const s = {
    project, mode, stage: 'preflight', kind,
    ...(kind === 'change' ? { base: opts.base, request: opts.request } : {}),
    stages: stagesFor(kind).map(id => ({ id, label: LABELS[id] ?? id })),
    startedAt: now, updatedAt: now,
    requirements: [], tickets: [],
    gates: Object.fromEntries(gatesFor(kind).map(g => [g, 'pending'])),
    log: [],
    timeline: { preflight: { startedAt: now } },
  }
  addLog(s, kind === 'change' ? `Change request started · ${mode} mode` : kind === 'adopt' ? `Adopting the project · ${mode} mode` : kind === 'check' ? `Checking the project against a brief · ${mode} mode` : `Run started · ${mode} mode`)
  return s
}
function problems(s, gate) {
  const out = []
  const ids = new Set(s.requirements.map(r => r.id))
  const gates = gatesFor(s.kind)
  for (const r of s.requirements) {
    if (r.status === 'open' && !r.reason && gates.includes('G1')) out.push(`G1 ${r.id} still open with no reason`)
    if (r.status === 'dropped' && !r.reason) out.push(`G1 ${r.id} dropped without the user's quote`)
  }
  const covered = new Set(s.tickets.flatMap(t => t.reqs))
  if (s.tickets.length > 0) {
    for (const r of s.requirements) {
      if (['in-spec', 'done', 'partial'].includes(r.status) && !covered.has(r.id)) out.push(`G3 ${r.id} is in the spec but in no ticket`)
    }
  }
  for (const t of s.tickets) {
    if (t.reqs.length === 0) out.push(`G3 ${t.id} traces to no requirement`)
    for (const id of t.reqs) if (!ids.has(id)) out.push(`G3 ${t.id} names unknown ${id}`)
  }
  const live = s.requirements.filter(r => r.status !== 'dropped' && r.status !== 'deferred')
  if (gate === 'G2') for (const r of live) if (r.status === 'open') out.push(`G2 ${r.id} is still open: cover it in the spec and mark it in-spec, or defer it in the user's words`)
  if (gate === 'G4') for (const r of live) if (!['done', 'broken', 'partial'].includes(r.status)) out.push(`G4 ${r.id} is ${r.status}: the blind check has neither verified it (done), nor verified part of it (partial), nor found it missing (broken)`)
  return out
}
function hashText(text) { return createHash('sha1').update(text).digest('hex').slice(0, 12) }
function evidenceFiles(s) { return [...new Set(s.requirements.flatMap(r => r.files ?? []))] }
function baseStates(s) {
  const out = []
  let cur = s
  for (let i = 0; i < 8 && cur?.kind === 'change' && cur.base; i++) {
    const dir = cur.base.startsWith('.briefproof') ? cur.base : `${ROOT}/${cur.base}`
    if (!existsSync(`${dir}/state.json`)) break
    cur = JSON.parse(readFileSync(`${dir}/state.json`, 'utf8'))
    out.push(cur)
  }
  return out
}
function watchOf(s, bases) {
  const reqsOf = {}
  const add = (r, label) => { for (const f of r.files ?? []) (reqsOf[f] ??= []).push(label) }
  for (const r of s.requirements) add(r, r.id)
  const here = new Set(s.requirements.map(r => r.quote))
  for (const b of bases) for (const r of b.requirements) if (['done', 'partial'].includes(r.status) && !here.has(r.quote)) add(r, `${r.id} (base)`)
  return { files: Object.keys(reqsOf), reqsOf }
}
function proofNow(s) {
  const bases = baseStates(s)
  const files = {}
  for (const f of watchOf(s, bases).files) {
    try { files[f] = existsSync(f) ? hashText(readFileSync(f, 'utf8')) : 'missing' }
    catch { files[f] = 'missing' }
  }
  return { at: Date.now(), files }
}
function driftOf(s) {
  if (!s.proof) return null
  const bases = baseStates(s)
  const watch = watchOf(s, bases)
  const now = proofNow(s)
  const changed = Object.keys(s.proof.files ?? {}).filter(f => f in watch.reqsOf && s.proof.files[f] !== (now.files[f] ?? 'missing'))
  const reqs = [...new Set(changed.flatMap(f => watch.reqsOf[f] ?? []))]
  return changed.length ? { changed, reqs } : null
}
function fmtTokens(n) {
  if (n < 1000) return String(Math.round(n))
  if (n < 9950) return `${(n / 1000).toFixed(1)}k`
  if (n < 999500) return `${Math.round(n / 1000)}k`
  return `${(n / 1000000).toFixed(2)}M`
}
function summary(s) {
  const done = s.tickets.filter(t => t.status === 'done').length
  const lines = [
    `${s.project} · ${LABELS[s.stage] ?? s.stage} · mode ${s.mode}${s.paused ? ' · PAUSED by the user' : ''}`,
    `run folder: ${s.dir ?? ROOT} (write every file of this run under it)`,
    ...(s.kind === 'change' ? [`change request on ${s.base}: "${s.request}"`] : []),
    ...(s.kind === 'adopt' ? ['adopted project: brief describes what it does today; no spec, plan or build stages'] : []),
    ...(s.kind === 'check' ? ['check: project as is against the brief; no questions, spec, plan or build stages, and no source file changes'] : []),
    `gates: ${Object.keys(s.gates).map(g => `${g} ${s.gates[g] ?? 'pending'}`).join('  ')}`,
    ...(verifies(s) ? [] : [`tickets ${done}/${s.tickets.length}`]),
    ...s.tickets.map(t => `  ${t.id} [${t.status}] ${t.title} (${t.reqs.join(', ')})`),
    'requirements:',
    ...s.requirements.map(r => `  ${r.id} [${r.status}] ${r.quote}${r.reason ? ` (user: "${r.reason}")` : ''}${r.files?.length ? ` · in ${r.files.join(', ')}` : ''}`),
  ]
  if (s.stage === 'done') {
    if (s.rechecking) lines.push('re-check in progress: finish it with set_requirement per requirement, then snapshot')
    const broken = s.requirements.filter(r => r.status === 'broken')
    if (broken.length) lines.push(`${unmet(s)}: ${broken.map(r => r.id).join(', ')}. Offer briefproof change to fix it.`)
    const partial = s.requirements.filter(r => r.status === 'partial')
    if (partial.length) lines.push(`partly verified: ${partial.map(r => `${r.id} (${r.note})`).join('; ')}. Say so in the report; never call these done.`)
    const d = driftOf(s)
    if (d) lines.push(`drift: ${d.changed.length} evidence file${d.changed.length > 1 ? 's' : ''} changed since the last check (${d.changed.slice(0, 6).join(', ')}${d.changed.length > 6 ? ', …' : ''}); ${d.reqs.join(', ')} may be stale. briefproof recheck verifies them again.`)
    else if (s.proof) lines.push(`proof: ${Object.keys(s.proof.files).length} evidence files unchanged since ${new Date(s.proof.at).toISOString().slice(0, 16).replace('T', ' ')}`)
  }
  if (s.usage) {
    lines.push('usage by stage:')
    let total = 0
    for (const [stage, c] of Object.entries(s.usage)) {
      const tok = (c.input ?? 0) + (c.output ?? 0) + (c.cacheRead ?? 0) + (c.cacheWrite ?? 0)
      total += tok
      lines.push(`  ${LABELS[stage] ?? stage}: ${fmtTokens(tok)} tokens · ${c.requests ?? 0} requests · ${(c.models ?? []).join(', ') || 'session model'}`)
    }
    lines.push(`  total: ${fmtTokens(total)} tokens`)
  }
  if (s.tickets.length > 0 && ['plan', 'spec'].includes(s.stage)) {
    const tokens = 90000 + 60000 * s.tickets.length
    const minutes = 6 + 4 * s.tickets.length
    lines.push(`estimate: about ${fmtTokens(tokens)} tokens and ${minutes}m for ${s.tickets.length} tickets (a rough default; it learns from your runs). In ask mode, show it to the user and ask Go / set a budget / stop before stage build.`)
  }
  if (s.budget && s.budget.limit > 0) lines.push(`budget: ${fmtTokens(s.budget.limit)} tokens${s.budget.waived ? ' · user chose to continue' : ''}`)
  if (s.timeline) {
    const spans = Object.entries(s.timeline).filter(([, t]) => t.endedAt).map(([k, t]) => `${LABELS[k] ?? k} ${Math.max(1, Math.round((t.endedAt - t.startedAt) / 60000))}m`)
    if (spans.length) lines.push(`time by stage: ${spans.join(' · ')}`)
  }
  return lines.join('\n')
}
function cell(t) { return t.replace(/\s*\n\s*/g, ' ').replaceAll('|', '\\|') }
function requirementsMd(s) {
  const rows = s.requirements.map(r => {
    const tail = r.reason ? ` (you: "${r.reason}")` : ''
    return `| ${r.id} | ${cell(r.quote)} | ${r.status}${cell(tail)} | ${cell((r.files ?? []).join(', '))}${r.note ? `${r.files?.length ? ' · ' : ''}${cell(r.note)}` : ''} |`
  })
  const live = s.requirements.filter(r => !['dropped', 'deferred'].includes(r.status)).length
  return [
    `# Requirements · ${s.project}`, '',
    'Each line is quoted from the brief, never paraphrased. A requirement leaves this list only with your own words saying why.',
    'The last column is where the acceptance check found it and what it saw; Briefproof watches those files and warns when they change.', '',
    `${live} in scope · ${s.requirements.length - live} set aside · updated ${new Date(s.updatedAt).toISOString()}`, '',
    '| # | Quote | Status | Evidence |', '|---|---|---|---|', ...rows, '',
  ].join('\n')
}
function apply(prev, e) {
  const action = str(e.action) ?? refuse('action is required')
  const actions = ['init', 'stage', 'mode', 'add_requirements', 'set_requirement', 'add_tickets', 'set_ticket', 'gate', 'log', 'check', 'show', 'budget', 'recheck', 'snapshot']
  if (!actions.includes(action)) refuse(`unknown action ${action}; one of ${actions.join(', ')}`)
  if (action === 'init') {
    if (prev) refuse(`a run already exists here (${prev.project}, stage ${prev.stage}). Use show to resume it.`)
    const mode = str(e.mode) ?? 'ask'
    if (!['ask', 'auto'].includes(mode)) refuse('mode is ask or auto')
    const kind = str(e.kind) ?? 'build'
    if (!KINDS.includes(kind)) refuse(`kind is one of ${KINDS.join(', ')}`)
    if (kind === 'change') {
      const request = str(e.request) ?? refuse('a change request needs request: what to change, in the user\'s words')
      const base = str(e.base) ?? refuse('no finished run in this folder to change; run briefproof build first')
      const s = newRun(str(e.project) ?? 'Change', mode, { kind: 'change', base, request })
      return { next: s, reply: `Change request on "${s.project}" started in ${mode} mode. The brief in the new run folder carries the request under "## Change request"; the base run is at ${base}.` }
    }
    if (kind === 'adopt') return { next: newRun(str(e.project) ?? refuse('init needs project: the name of the project being adopted'), mode, { kind: 'adopt' }), reply: `Adopting project in ${mode} mode: five stages, no tickets.` }
    if (kind === 'check') return { next: newRun(str(e.project) ?? refuse('init needs project: the name of the project being checked'), mode, { kind: 'check' }), reply: `Checking project against a brief in ${mode} mode: four stages, no questions, no tickets, no source file changes.` }
    const s = newRun(str(e.project) ?? refuse('init needs project'), mode)
    return { next: s, reply: `Run "${s.project}" started in ${mode} mode.` }
  }
  const cur = prev ?? refuse('no run in this folder yet; call init first')
  if (action === 'show') return { next: null, reply: summary(cur) }
  if (action === 'check') { const p = problems(cur); return { next: null, reply: p.length ? p.join('\n') : 'ok, no gate problems' } }
  const s = structuredClone(cur)
  let reply = 'ok'
  if (action === 'stage') {
    const stage = str(e.stage) ?? refuse('stage is required')
    const allowed = s.stages.map(x => x.id)
    if (!allowed.includes(stage)) refuse(`stage is one of ${allowed.join(', ')}`)
    const now = Date.now()
    s.timeline = { ...(s.timeline ?? {}) }
    if (stage !== s.stage) {
      const old = s.timeline[s.stage]
      if (old && !old.endedAt) s.timeline[s.stage] = { ...old, endedAt: now }
      if (!s.timeline[stage]) s.timeline[stage] = { startedAt: now }
      else if (s.timeline[stage].endedAt) s.timeline[stage] = { startedAt: now - (s.timeline[stage].endedAt - s.timeline[stage].startedAt) }
    }
    s.stage = stage
    addLog(s, `Stage → ${LABELS[stage]}`)
    reply = `Stage is now ${LABELS[stage]}.`
    if (stage === 'done') { s.timeline.done = { ...(s.timeline.done ?? { startedAt: now }), endedAt: now } }
  } else if (action === 'mode') {
    const mode = str(e.mode)
    if (!['ask', 'auto'].includes(mode)) refuse('mode is ask or auto')
    s.mode = mode; addLog(s, `Mode → ${mode}`)
  } else if (action === 'add_requirements') {
    const quotes = strings(e.quotes)
    if (!quotes.length) refuse('add_requirements needs quotes: a list of verbatim strings')
    const ids = quotes.map(quote => { const id = `R${pad(s.requirements.length + 1)}`; s.requirements.push({ id, quote, status: 'open' }); return id })
    addLog(s, `${ids.length} requirement${ids.length > 1 ? 's' : ''} recorded`)
    reply = `Added ${ids.join(', ')}.`
  } else if (action === 'set_requirement') {
    const r = find(s.requirements, e.id)
    const status = str(e.status) ?? refuse('status is required')
    if (!REQ_STATUS.includes(status)) refuse(`requirement status is one of ${REQ_STATUS.join(', ')}`)
    const reason = str(e.reason)
    if (['dropped', 'deferred'].includes(status) && !reason && !r.reason) refuse(`${status} needs reason: the user's own words agreeing to it`)
    const files = strings(e.files).map(f => f.replaceAll('\\', '/').split('/').filter((seg, i) => seg !== '.' && (seg !== '' || i === 0)).join('/'))
    for (const f of files) {
      if (f.startsWith('/') || /^[A-Za-z]:\//.test(f) || f.split('/').includes('..')) refuse(`files are paths relative to the project root (got ${f})`)
      if (/(^|\/)(node_modules|\.git|dist|build|\.venv|__pycache__)(\/|$)/.test(f)) refuse(`${f} is a dependency or build output, not evidence; name the source file or the test`)
    }
    const note = str(e.note)
    if (status === 'partial' && !note && !r.note) refuse('partial needs note: the checker\'s own words for the part it did not see or could not try')
    const was = r.status
    r.status = status
    if (reason) r.reason = reason
    else if (['deferred', 'dropped'].includes(was) && !['deferred', 'dropped'].includes(status)) delete r.reason
    if (files.length) r.files = [...new Set(files)]
    if (note) r.note = note
    if (['deferred', 'dropped'].includes(status)) addLog(s, `${r.id} ${status}`)
    if (status === 'broken' && was !== 'broken') addLog(s, `${r.id} ${unmet(s)}${note ? `: ${note}` : ''}`)
    if (status === 'done' && was === 'broken') addLog(s, `${r.id} holds again`)
    if (status === 'partial' && was !== 'partial') addLog(s, `${r.id} partly verified: ${note ?? r.note}`)
    reply = `${r.id} is ${status}.${files.length ? ` Watching ${files.length} file${files.length > 1 ? 's' : ''} for it.` : ''}`
  } else if (action === 'add_tickets') {
    if (s.kind === 'check') refuse('a check has no tickets')
    if (s.kind === 'adopt') refuse('an adopted project has no tickets')
    const list = Array.isArray(e.tickets) ? e.tickets : []
    if (!list.length) refuse('add_tickets needs tickets: [{title, reqs, review?}]')
    const ids = list.map(raw => {
      const x = raw ?? {}
      const title = str(x.title) ?? refuse('every ticket needs a title')
      const t = { id: `T${pad(s.tickets.length + 1)}`, title, reqs: strings(x.reqs).map(q => q.toUpperCase()), review: x.review === true, status: 'todo' }
      s.tickets.push(t); return t.id
    })
    addLog(s, `Plan: ${s.tickets.length} tickets`)
    reply = `Added ${ids.join(', ')}.`
    const p = problems(s).filter(x => x.startsWith('G3'))
    if (p.length) reply += `\nTrace problems:\n${p.join('\n')}`
  } else if (action === 'set_ticket') {
    const t = find(s.tickets, e.id)
    const status = str(e.status) ?? refuse('status is required')
    if (!TICKET_STATUS.includes(status)) refuse(`ticket status is one of ${TICKET_STATUS.join(', ')}`)
    if (status === 'running' && t.status !== 'running' && s.paused) refuse('Paused by the user. Do not start new tickets: finish what is already running, then end your turn and wait.')
    t.status = status; t.changedAt = Date.now()
    if (status === 'running') addLog(s, `${t.id} started · ${t.title}`)
    if (['done', 'failed'].includes(status)) addLog(s, `${t.id} ${status} · ${t.title}`)
    reply = `${t.id} is ${status}. ${s.tickets.filter(x => x.status === 'done').length}/${s.tickets.length} done.`
  } else if (action === 'gate') {
    const gate = str(e.gate)?.toUpperCase() ?? refuse('gate is required')
    const gates = gatesFor(s.kind)
    if (!gates.includes(gate)) refuse(`gate is one of ${gates.join(', ')}`)
    const result = str(e.result) ?? refuse('result is required')
    if (!GATE_RESULTS.includes(result)) refuse('result is pass, fail or pending')
    if (result === 'pass') { const p = problems(s, gate).filter(x => x.startsWith(gate)); if (p.length) refuse(`${gate} cannot pass yet:\n${p.join('\n')}`) }
    s.gates[gate] = result
    const note = str(e.note)
    addLog(s, `Gate ${gate} ${result}${note ? `: ${note}` : ''}`)
    reply = `${gate} ${result}.`
  } else if (action === 'log') {
    addLog(s, str(e.message) ?? refuse('log needs message'))
  } else if (action === 'budget') {
    const limit = typeof e.limit === 'number' && Number.isFinite(e.limit) ? Math.max(0, Math.round(e.limit)) : refuse('budget needs limit: a number of tokens (0 removes it)')
    s.budget = { ...(s.budget ?? {}), limit, override: true, waived: false, reached: false }
    addLog(s, limit > 0 ? `Budget for this run: ${fmtTokens(limit)} tokens` : 'Budget removed for this run')
    reply = limit > 0 ? `Budget set: ${fmtTokens(limit)} tokens for this run.` : 'Budget removed for this run.'
  } else if (action === 'recheck') {
    if (s.stage !== 'done') refuse('recheck is for a finished run; an unfinished one is resumed, not re-checked')
    if (!s.rechecking) addLog(s, 'Re-check started')
    s.rechecking = true
    reply = 'Re-check in progress: verify requirements, record with set_requirement, then snapshot.'
  } else if (action === 'snapshot') {
    if (s.stage !== 'done') refuse('snapshot is for a finished run: it records the evidence files after a re-check')
    if (!evidenceFiles(s).length && s.kind !== 'change') refuse('nothing to snapshot: no requirement names files yet')
    delete s.rechecking
    const proof = proofNow(s)
    const n = Object.keys(proof.files).length
    if (n) s.proof = proof
    addLog(s, 'Evidence re-checked')
    reply = n ? `Proof refreshed: ${n} file${n === 1 ? '' : 's'}. The ledger warns when any changes.` : 'Nothing is watched: no requirement names files.'
  }
  s.updatedAt = Date.now()
  return { next: s, reply }
}

function parseCli(argv) {
  if (argv.length === 0) {
    const raw = readFileSync(0, 'utf8').trim()
    if (!raw) refuse('Pass an action or a JSON object on stdin')
    try { return JSON.parse(raw) } catch { refuse('stdin must be one valid JSON object') }
  }
  if (argv[0].trim().startsWith('{')) {
    try { return JSON.parse(argv.join(' ')) } catch { refuse('JSON argument is invalid; use flags or pipe JSON on stdin') }
  }
  const input = { action: argv[0] }
  const quotes = []
  const files = []
  const tickets = []
  for (let i = 1; i < argv.length; i++) {
    const arg = argv[i]
    if (!arg.startsWith('--')) refuse(`unexpected argument ${arg}`)
    const key = arg.slice(2)
    const value = argv[++i]
    if (value === undefined) refuse(`--${key} needs a value`)
    if (key === 'quote') { quotes.push(value); continue }
    if (key === 'file') { files.push(value); continue }
    if (key === 'ticket') {
      const [title, reqs = '', review = ''] = value.split('|')
      tickets.push({ title: title.trim(), reqs: reqs.split(',').map(s => s.trim()).filter(Boolean), review: /^(review|true|yes)$/i.test(review.trim()) })
      continue
    }
    if (key === 'limit') { input.limit = Number(value); continue }
    input[key] = value
  }
  if (quotes.length) input.quotes = quotes
  if (files.length) input.files = files
  if (tickets.length) input.tickets = tickets
  return input
}

function main() {
  const input = parseCli(process.argv.slice(2))
  let dir = runDir()
  let prev = loadState(dir)
  let base = null
  if (input.action === 'init' && prev && prev.stage === 'done') { base = { dir, state: prev }; prev = null }
  if (input.action === 'init' && input.kind === 'change') {
    if (!base) refuse(prev ? `the run in this folder is not finished (stage ${prev.stage}); finish or resume it before changing it` : 'no finished run in this folder to change; run briefproof build first')
    input.base = base.dir
    input.project = base.state.project
  }
  if (input.action === 'init' && prev) refuse(`a run already exists here (${prev.project}, stage ${prev.stage}). Use show to resume it.`)
  const out = apply(prev, input)
  if (out.next) {
    if (input.action === 'init') {
      const now = new Date()
      const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`
      let folder = `${ROOT}/runs/${stamp}-${slug(out.next.project)}`
      for (let n = 2; existsSync(`${folder}/state.json`); n++) folder = `${ROOT}/runs/${stamp}-${slug(out.next.project)}-${n}`
      out.next.dir = folder
      dir = folder
      for (const d of ['1-brief', '2-manifest', '3-briefing', '4-spec', '5-plan', '6-build', '7-acceptance', '8-report']) {
        mkdirSync(`${folder}/${d}`, { recursive: true })
      }
      if (out.next.kind === 'change' && base) {
        const baseBriefPath = `${base.dir}/1-brief/brief.md`
        const baseReqPath = `${base.dir}/2-manifest/requirements.md`
        const baseBrief = existsSync(baseBriefPath) ? readFileSync(baseBriefPath, 'utf8') : ''
        const baseReqs = existsSync(baseReqPath) ? readFileSync(baseReqPath, 'utf8') : requirementsMd(base.state)
        const date = new Date().toISOString().slice(0, 10)
        writeFileSync(`${folder}/1-brief/brief.md`, `${baseBrief.trimEnd()}\n\n## Change request · ${date}\n\n${(out.next.request ?? '').trim()}\n`)
        writeFileSync(`${folder}/1-brief/base-requirements.md`, `# What the base run delivered\n\nBase run: ${base.dir}\n\n${baseReqs}`)
      }
      out.reply += `\nRun folder: ${folder} (every file of this run goes under it).`
    }
    if (!out.next.dir) out.next.dir = dir
    mkdirSync(dir, { recursive: true })
    writeFileSync(`${dir}/state.json`, `${JSON.stringify(out.next, null, 2)}\n`)
    if (out.next.requirements.length > 0) writeFileSync(`${dir}/2-manifest/requirements.md`, requirementsMd(out.next))
    if (input.action === 'init') writeFileSync(CURRENT, `${dir.slice(ROOT.length + 1)}\n`)
    if (out.next.stage === 'done' && prev?.stage !== 'done') {
      const proof = proofNow(out.next)
      if (Object.keys(proof.files).length) out.next.proof = proof
      writeFileSync(`${dir}/state.json`, `${JSON.stringify(out.next, null, 2)}\n`)
    }
  }
  console.log(out.reply)
}
try { main() } catch (e) {
  if (e instanceof Refusal) { console.error(`refused: ${e.message}`); process.exit(1) }
  throw e
}
