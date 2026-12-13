import type { EngineInterface, Hook, PromptSubmitInput } from 'claude-code'

// ---- mentions: @ another session from the prompt box, Slack-style ----
//
// - `@` + letters lists the matching sessions under the engine's own rows; taking one writes `@<slug> `.
// - A typed prompt that STARTS with @mentions is a direct message: the rest goes to each session, no turn runs here.
// - @mentions anywhere else: the prompt runs here, with a note that tells Claude each session's SendMessage address.
// The list is Claude Code's own (the ListAgents tool), so it holds cloud and Remote Control sessions too.

type $ = EngineInterface
type Complete = Parameters<Hook<'prompt.autocomplete'>>

export type Peer = {
  name: string
  ref: string
  kind: string
  status: string
  slug: string
}

/** What `mentionSubmit` decided: drop the prompt (a direct message, or a refusal), or let `e` enter. */
export type MentionDecision = { drop: string } | { e: PromptSubmitInput }

const PEERS_MS = 20_000 // a listing, good or failed, stands this long while you type
const LIST_TIMEOUT_MS = 2_000 // a slow listing never holds a prompt or the rows longer than this
const RECHECK_MS = 5_000 // at submit, an unknown handle re-reads a listing older than this
const MAX_ROWS = 8
const REFILL_MS = 100 // after the engine has emptied the box for the dropped prompt

// A handle: a slug, ended by the end, a space, `,:;!?)` or a closing `.`; `@a/b`, `@a.ts`, `@a-b.md` are file mentions.
const HANDLE = String.raw`@([A-Za-z0-9](?:[A-Za-z0-9-]*[A-Za-z0-9])?)(?=$|[\s,:;!?)]|\.(?:\s|$))` // typed in any case
const MENTION = new RegExp(String.raw`(?:^|\s)${HANDLE}`, 'g')
// Between and after leading handles: spaces, `,:;`, a closing `.`, or a dash with a space on each side (`@a - hi`).
// Never a bare `.` or `-`: `@a .env is missing` and `@a -v fails` keep their message whole.
const LEAD_ONE = String.raw`\s*${HANDLE}(?:[,:;]|\.(?=\s|$)|\s+[-\u2014]+(?=\s)|\s)*`

export const slugOf = (name: string): string =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')

// One peer row of ListAgents' text: "  Store stock [c2b38c]  ·  interactive  ·  idle  ·  started 2d ago"
export function parsePeers(text: string): Peer[] {
  const section = text.split(/Peer sessions[^\n]*\n/)[1] ?? ''
  const peers: Peer[] = []
  for (const line of section.split('\n')) {
    const [, name, ref, rest] = /^\s+(.+?) \[([0-9a-z]+)\]\s+·\s+(.*)$/.exec(line) ?? []
    if (!name || !ref || rest === undefined) continue
    const [kind = '', status = ''] = rest.split('·').map(s => s.trim())
    peers.push({ name, ref, kind, status, slug: slugOf(name) || ref })
  }
  // two sessions with one slug: both get the ref, so each mention names one session
  const counts = new Map<string, number>()
  for (const p of peers) counts.set(p.slug, (counts.get(p.slug) ?? 0) + 1)
  for (const p of peers) if ((counts.get(p.slug) ?? 0) > 1) p.slug = `${p.slug}-${p.ref}`
  return peers
}

// SendMessage's `to`: the bare name, plus " [ref]" when another session's name is the same, case aside.
export const addressOf = (peer: Peer, peers: readonly Peer[]): string =>
  peers.filter(p => p.name.toLowerCase() === peer.name.toLowerCase()).length > 1 ? `${peer.name} [${peer.ref}]` : peer.name

// Slug prefix first, then a word of the name, then anywhere in the slug or the ref.
export function matchPeers(query: string, peers: readonly Peer[]): Peer[] {
  const q = query.toLowerCase()
  const rank = (p: Peer): number =>
    p.slug.startsWith(q) ? 0
    : p.name.toLowerCase().split(/\s+/).some(w => w.startsWith(q)) ? 1
    : p.slug.includes(q) || p.ref.startsWith(q) ? 2
    : 3
  return peers
    .map(p => ({ p, r: rank(p) }))
    .filter(x => x.r < 3)
    .sort((a, b) => a.r - b.r)
    .map(x => x.p)
}

// "@a, @b: hello" → slugs [a, b], body "hello"; no leading mention → no slugs.
// With `isSession`, a handle that is no session and was not typed in lowercase (`@Injectable`) ends the
// handles and starts the message: it is a word of the message, not a typo of a session's handle.
export function splitLeading(text: string, isSession: (slug: string) => boolean = () => true): { slugs: string[]; body: string } {
  const one = new RegExp(LEAD_ONE, 'y')
  const slugs: string[] = []
  let at = 0
  for (let m = one.exec(text); m; m = one.exec(text)) {
    const raw = m[1] ?? ''
    const slug = raw.toLowerCase()
    if (!isSession(slug) && raw !== slug) break
    slugs.push(slug)
    at = one.lastIndex
  }
  return slugs.length ? { slugs, body: text.slice(at).trim() } : { slugs, body: text }
}

export const mentionsIn = (text: string): string[] => [...text.matchAll(MENTION)].map(m => (m[1] ?? '').toLowerCase())

// `@path/to/file`, `@file.ts`, `@~/x` stay the engine's file mentions.
export const isFileToken = (query: string): boolean => /[/.~]/.test(query)

export function peerNote(slugs: readonly string[], peers: readonly Peer[]): string {
  const lines = slugs.flatMap(s => {
    const p = peers.find(x => x.slug === s)
    return p ? [`- @${s} = the session "${p.name}" [${p.ref}] (${[p.kind, p.status].filter(Boolean).join(', ')}); SendMessage to: "${addressOf(p, peers)}"`] : []
  })
  return `herd: the user mentioned other Claude Code sessions:\n${lines.join('\n')}\nUse SendMessage to reach them when the request calls for it.`
}

// The last listing, good or failed (a failure keeps the last good peers and still waits PEERS_MS), and the one in flight.
let peerCache: { at: number; peers: Peer[] } | null = null
let inFlight: Promise<Peer[]> | null = null

const listingText = (res: { deny?: string; isError?: true; text?: string }): string | null =>
  res.deny === undefined && !res.isError && typeof res.text === 'string' ? res.text : null

async function listPeers($: $, now: number): Promise<Peer[]> {
  const call = $.tool.call({ tool: 'ListAgents' }).then(listingText, () => null)
  let timer: { cancel: () => void } | undefined
  const late = new Promise<'late'>(resolve => {
    timer = $.clock.after(LIST_TIMEOUT_MS, () => resolve('late'))
  })
  const text = await Promise.race([call, late])
  timer?.cancel()
  if (text === 'late') {
    // a slow listing still lands in the cache when it comes, so a list that always takes > 2 s still loads
    void call.then(t => t !== null && void (peerCache = { at: now, peers: parsePeers(t) }))
    $.ui.log('herd: the session list is slow; mentions use the last one until it comes', { to: 'debug' })
  } else if (text === null) {
    $.ui.log('herd: the session list could not be read; mentions use the last one', { to: 'debug' })
  } else if (!/Peer sessions/.test(text) && /\[[0-9a-z]{4,}\]\s+·/.test(text)) {
    // a changed layout would parse as "no sessions" and silently end mentions: say so
    $.ui.log('herd: the ListAgents layout is not the one herd reads', { to: 'debug' })
  }
  peerCache = { at: now, peers: typeof text === 'string' && text !== 'late' ? parsePeers(text) : (peerCache?.peers ?? []) }
  return peerCache.peers
}

async function loadPeers($: $, maxAgeMs = PEERS_MS): Promise<Peer[]> {
  const now = await $.clock.now()
  if (peerCache && now - peerCache.at < maxAgeMs) return peerCache.peers
  // fast typing shares one listing instead of starting one per keystroke
  inFlight ??= listPeers($, now).finally(() => {
    inFlight = null
  })
  return inFlight
}

// session.start: warm the list, so the first `@` has rows at once.
export async function warmPeers($: $): Promise<void> {
  await loadPeers($, 0)
}

// prompt.autocomplete: the matching sessions, under the engine's own rows.
export async function mentionRows($: $, e: Complete[1], next: Complete[2]) {
  const below = await next(e)
  const query = e.token.slice(1)
  if (isFileToken(query)) return below
  const rows = matchPeers(query, await loadPeers($))
    .slice(0, MAX_ROWS)
    .map(p => ({ text: `@${p.slug} `, label: `@${p.name}`, description: ['session', p.kind, p.status].filter(Boolean).join(' · ') }))
  return { suggestions: [...below.suggestions, ...rows] }
}

// After a drop, put text back in the box, but never over a draft typed since; say so when it can't.
// The box may still hold the dropped prompt (`original`) if the engine has not emptied it yet: that is replaced too.
function refill($: $, text: string, original: string): void {
  $.clock.after(REFILL_MS, async () => {
    const box = await $.prompt.read().catch(() => null)
    const isOurs = box !== null && (box.text.trim() === '' || box.text === original)
    const filled = isOurs ? await $.prompt.fill({ text }).catch(() => null) : null
    if (!filled?.isFilled) $.ui.toast(`herd: your message was not put back: ${text}`)
  })
}

// prompt.submit: a direct message for leading mentions, a note for Claude for the others.
// Only a prompt the person typed (terminal or phone): a peer's, a schedule's, a script's or a plugin's is never relayed or annotated.
export async function mentionSubmit($: $, e: PromptSubmitInput): Promise<MentionDecision> {
  const by = e.origin?.kind // typed at the terminal, or from the phone through Remote Control
  if (e.command || e.isMeta || (by !== 'composer' && by !== 'bridge')) return { e }
  const putBack = (text: string) => (by === 'composer' ? refill($, text, e.text) : undefined) // the phone has no box of ours
  const found = mentionsIn(e.text)
  if (found.length === 0) return { e }

  let peers = await loadPeers($)
  if (found.some(s => !peers.some(p => p.slug === s))) peers = await loadPeers($, RECHECK_MS) // a session opened since
  const bySlug = (s: string) => peers.find(p => p.slug === s)
  const known = [...new Set(found.filter(s => bySlug(s)))]
  if (known.length === 0) return { e }
  const withNote = { e: { ...e, context: [...(e.context ?? []), peerNote(known, peers)] } }

  const lead = splitLeading(e.text, s => bySlug(s) !== undefined)
  const targets = [...new Set(lead.slugs)]
  // a direct message only when the prompt starts with a known session's handle, and is text alone:
  // an attachment would not travel, so that prompt runs here and Claude can pass it on
  if (targets.length === 0 || (e.attachments?.length ?? 0) > 0) return withNote
  // no leading handle is a session (`@param x, ask @docs-site`): a normal prompt with the note
  const unknown = targets.filter(s => !bySlug(s))
  if (unknown.length === targets.length) return withNote
  // a typo in one of several leading handles: send to no one, and say which handle is wrong
  const keep = by === 'composer' ? '' : ` Your message: ${e.text}` // the phone gets no refill, so the text rides along
  if (unknown.length > 0) {
    putBack(e.text)
    return { drop: `herd: no session called ${unknown.map(s => `@${s}`).join(', ')}; nothing was sent.${keep}` }
  }

  if (!lead.body) {
    putBack(`${targets.map(s => `@${s}`).join(' ')} `)
    return { drop: 'herd: write a message after the @mention.' }
  }
  const sent: string[] = []
  const failed: { slug: string; line: string }[] = []
  for (const slug of targets) {
    const peer = bySlug(slug)!
    const r = await $.session.send({ to: addressOf(peer, peers), text: lead.body }).catch((err: unknown) => ({ isDelivered: false as const, reason: String(err) }))
    if (r.isDelivered) sent.push(peer.name)
    else failed.push({ slug, line: `${peer.name}: ${r.reason}` })
  }
  if (failed.length > 0) {
    // the box gets back only the sessions that failed, so sending again reaches no one twice
    putBack(`${failed.map(f => `@${f.slug}`).join(' ')} ${lead.body}`)
    const kept = by === 'composer' ? '' : ` Your message: ${lead.body}`
    return { drop: `herd: not delivered to ${failed.map(f => f.line).join('; ')}.${sent.length ? ` Sent to ${sent.join(', ')}.` : ''}${kept}` }
  }
  return { drop: `herd: sent to ${sent.join(', ')}.` }
}
