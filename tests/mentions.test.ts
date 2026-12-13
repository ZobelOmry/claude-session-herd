import { expect, mock, test } from 'claude-code/testing'

import { addressOf, isFileToken, matchPeers, mentionsIn, parsePeers, peerNote, splitLeading } from '../hooks/mentions'

// made-up sessions, in ListAgents' own layout
const LISTING = `This session is Me [d4e63a] — the name other sessions use to message it.

Peer sessions (4):
  Cart refactor [c2b38c]  ·  interactive  ·  idle  ·  started 2d ago
  docs site [8ff0b4]  ·  interactive  ·  busy  ·  started 22h ago
  Release notes draft [76dc84]  ·  Remote Control  ·  offline
  Cart refactor [aaaaaa]  ·  cloud  ·  idle`

const COMPOSER = { wait: false, origin: { kind: 'composer' } } as const

test('the listing becomes sessions, and two with one name stay apart', () => {
  const peers = parsePeers(LISTING)
  expect(peers.map(p => p.slug)).toEqual(['cart-refactor-c2b38c', 'docs-site', 'release-notes-draft', 'cart-refactor-aaaaaa'])
  expect(peers[2]?.kind).toBe('Remote Control')
  expect(peers[2]?.status).toBe('offline')
  expect(addressOf(peers[0]!, peers)).toBe('Cart refactor [c2b38c]')
  expect(addressOf(peers[1]!, peers)).toBe('docs site')
  expect(parsePeers('This session is Me [d4e63a].\n\nNo peer sessions.')).toEqual([])
})

test('matching: slug prefix, then a word of the name, then anywhere', () => {
  const peers = parsePeers(LISTING)
  expect(matchPeers('d', peers).map(p => p.name)).toEqual(['docs site', 'Release notes draft'])
  expect(matchPeers('notes', peers).map(p => p.name)).toEqual(['Release notes draft'])
  expect(matchPeers('', peers).length).toBe(4)
  expect(matchPeers('zzz', peers)).toEqual([])
})

test('leading mentions split from the message; file tokens stay the engine\'s', () => {
  expect(splitLeading('@docs-site, @release-notes-draft hi there')).toEqual({ slugs: ['docs-site', 'release-notes-draft'], body: 'hi there' })
  expect(splitLeading('@docs-site: are you done?')).toEqual({ slugs: ['docs-site'], body: 'are you done?' })
  expect(splitLeading('@docs-site — ship it')).toEqual({ slugs: ['docs-site'], body: 'ship it' })
  expect(splitLeading('@docs-site - ship it')).toEqual({ slugs: ['docs-site'], body: 'ship it' })
  expect(splitLeading('@docs-site. Ship it')).toEqual({ slugs: ['docs-site'], body: 'Ship it' })
  expect(splitLeading('@docs-site .env is missing').body).toBe('.env is missing')
  expect(splitLeading('@docs-site -v fails').body).toBe('-v fails')
  expect(splitLeading('@docs-site --force did not work').body).toBe('--force did not work')
  expect(splitLeading('@docs-site ...still failing').body).toBe('...still failing')
  expect(splitLeading('ask @docs-site').slugs).toEqual([])
  expect(splitLeading('@docs/README.md summarize').slugs).toEqual([])
  expect(splitLeading('@docs-site.md summarize').slugs).toEqual([])
  expect(mentionsIn('mail a@b.com and ask @docs-site.')).toEqual(['docs-site'])
  expect(mentionsIn('see @src/app.ts, @file.ts and @~/x')).toEqual([])
  expect(isFileToken('src/app.ts')).toBe(true)
  expect(isFileToken('docs')).toBe(false)
})

test('a leading mention sends the rest and runs no turn here', async ($, on) => {
  const sent: { to: string; text: string }[] = []
  mock.clock(on, { now: 1_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', (_, e) => (sent.push({ to: e.to, text: e.text }), { isDelivered: true }))
  on('ui.toast', () => ({ value: undefined }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site @cart-refactor-c2b38c are you done?', ...COMPOSER })
  expect(sent).toEqual([
    { to: 'docs site', text: 'are you done?' },
    { to: 'Cart refactor [c2b38c]', text: 'are you done?' },
  ])
  expect('drop' in out && out.drop).toBe('herd: sent to docs site, Cart refactor.')
})

test('a failed send puts back only the sessions that failed', async ($, on) => {
  const filled: string[] = []
  const clock = mock.clock(on, { now: 2_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', (_, e) => (e.to === 'docs site' ? { isDelivered: true } : { isDelivered: false, reason: 'offline' }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled: true }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site @release-notes-draft ship it', ...COMPOSER })
  expect('drop' in out && out.drop).toBe('herd: not delivered to Release notes draft: offline. Sent to docs site.')
  expect(filled).toEqual([]) // not before the engine has emptied the box
  await clock.advance(100)
  expect(filled).toEqual(['@release-notes-draft ship it'])
})

test('a mention with no message is refused, and nothing is sent', async ($, on) => {
  let sends = 0
  mock.clock(on, { now: 3_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', () => (sends++, { isDelivered: true }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site   ', ...COMPOSER })
  expect('drop' in out && out.drop).toBe('herd: write a message after the @mention.')
  expect(sends).toBe(0)
})

test('a mention inside the prompt runs here, with each session\'s address for Claude', async ($, on) => {
  mock.clock(on, { now: 4_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  const out = await $.prompt.submit({ text: 'ask @docs-site for the status', ...COMPOSER })
  expect('text' in out && out.text).toBe('ask @docs-site for the status')
  expect(out.context?.at(-1)).toBe(peerNote(['docs-site'], parsePeers(LISTING)))
  expect(String(out.context?.at(-1))).toMatch(/SendMessage to: "docs site"/)
})

test('an @word that is no session, and a failed listing, leave the prompt alone', async ($, on) => {
  mock.clock(on, { now: 5_000_000 })
  mock.store(on)
  on('tool.call', () => ({ isError: true, result: 'boom', text: 'boom' }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  const out = await $.prompt.submit({ text: '@nobody hello', ...COMPOSER })
  expect('text' in out && out.text).toBe('@nobody hello')
  expect(out.context ?? []).toEqual([])
})

test('a file mention whose folder shares a session name is never sent', async ($, on) => {
  let sends = 0
  mock.clock(on, { now: 20_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING.replace('docs site [8ff0b4]', 'docs [8ff0b4]') }) as never)
  on('session.send', () => (sends++, { isDelivered: true }))
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  const out = await $.prompt.submit({ text: '@docs/README.md summarize this', ...COMPOSER })
  expect('text' in out && out.text).toBe('@docs/README.md summarize this')
  expect(out.context ?? []).toEqual([])
  expect(sends).toBe(0)
})

test('only a typed prompt counts: a peer\'s or a schedule\'s prompt is never relayed or annotated', async ($, on) => {
  let sends = 0
  mock.clock(on, { now: 21_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', () => (sends++, { isDelivered: true }))
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  for (const origin of [{ kind: 'peer' }, { kind: 'scheduled-trigger' }, { kind: 'task-notification' }, { kind: 'sdk' }] as never[]) {
    const out = await $.prompt.submit({ text: '@docs-site relay this', wait: false, origin })
    expect('text' in out && out.text).toBe('@docs-site relay this')
    expect(out.context ?? []).toEqual([])
  }
  expect(sends).toBe(0)
})

test('a send that throws is a failed send: the rest still goes, and the box gets the failed one back', async ($, on) => {
  const filled: string[] = []
  const sent: string[] = []
  const clock = mock.clock(on, { now: 22_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', (_, e) => {
    if (e.to === 'docs site') throw new Error('socket closed')
    sent.push(e.to)
    return { isDelivered: true }
  })
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled: true }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site @release-notes-draft hi', ...COMPOSER })
  expect(sent).toEqual(['Release notes draft'])
  expect('drop' in out && out.drop).toMatch(/^herd: not delivered to docs site: .+\. Sent to Release notes draft\.$/)
  await clock.advance(100)
  expect(filled).toEqual(['@docs-site hi'])
})

test('the box is never filled over a new draft; a toast keeps the message instead', async ($, on) => {
  const filled: string[] = []
  const toasts: string[] = []
  const clock = mock.clock(on, { now: 23_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', () => ({ isDelivered: false, reason: 'offline' }))
  on('prompt.read', () => ({ value: { text: 'a new draft', cursor: 11 } }) as never)
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled: true }) as never)
  on('ui.toast', (_, e) => (toasts.push(String((e as { text?: string }).text ?? e)), { value: undefined }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await $.prompt.submit({ text: '@release-notes-draft ship it', ...COMPOSER })
  await clock.advance(100)
  expect(filled).toEqual([])
  expect(toasts.some(t => t.includes('@release-notes-draft ship it'))).toBe(true)
})

test('a prompt with an attachment runs here, so nothing is lost on the way', async ($, on) => {
  let sends = 0
  mock.clock(on, { now: 24_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', () => (sends++, { isDelivered: true }))
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  const out = await $.prompt.submit({ text: '@docs-site look at this', attachments: [{}] as never, ...COMPOSER })
  expect('text' in out && out.text).toBe('@docs-site look at this')
  expect(String(out.context?.at(-1))).toMatch(/SendMessage to: "docs site"/)
  expect(sends).toBe(0)
})

test('a failed listing is not read again on every keystroke', async ($, on) => {
  let lists = 0
  const clock = mock.clock(on, { now: 25_000_000 })
  mock.store(on)
  on('tool.call', () => (lists++, { isError: true, result: 'boom', text: 'boom' }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await $.prompt.submit({ text: 'ask @nobody', ...COMPOSER })
  await $.prompt.submit({ text: 'ask @nobody again', ...COMPOSER })
  expect(lists).toBe(1)
  await clock.advance(20_000)
  await $.prompt.submit({ text: 'ask @nobody later', ...COMPOSER })
  expect(lists).toBe(2)
})

test('a box the engine has not emptied yet still gets only the failed sessions back', async ($, on) => {
  const filled: string[] = []
  const clock = mock.clock(on, { now: 26_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', (_, e) => (e.to === 'docs site' ? { isDelivered: true } : { isDelivered: false, reason: 'offline' }))
  on('prompt.read', () => ({ value: { text: '@docs-site @release-notes-draft ship it', cursor: 0 } }) as never)
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled: true }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  await $.prompt.submit({ text: '@docs-site @release-notes-draft ship it', ...COMPOSER })
  await clock.advance(100)
  expect(filled).toEqual(['@release-notes-draft ship it'])
})

test('a message typed on the phone is sent too, with no refill of the terminal box', async ($, on) => {
  const sent: string[] = []
  const filled: string[] = []
  const clock = mock.clock(on, { now: 27_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', (_, e) => (sent.push(e.to), e.to === 'docs site' ? { isDelivered: true } : { isDelivered: false, reason: 'offline' }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled: true }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site @release-notes-draft hi', wait: false, origin: { kind: 'bridge' } as never })
  expect(sent).toEqual(['docs site', 'Release notes draft'])
  expect('drop' in out && out.drop).toBe('herd: not delivered to Release notes draft: offline. Sent to docs site. Your message: hi')
  await clock.advance(100)
  expect(filled).toEqual([])
})

test('handles match in any case', () => {
  expect(splitLeading('@Docs-Site ship it')).toEqual({ slugs: ['docs-site'], body: 'ship it' })
  expect(mentionsIn('ask @Docs-Site now')).toEqual(['docs-site'])
})

test('a typo in one leading handle sends to no one and names the handle', async ($, on) => {
  let sends = 0
  const filled: string[] = []
  const clock = mock.clock(on, { now: 28_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', () => (sends++, { isDelivered: true }))
  on('prompt.read', () => ({ value: { text: '', cursor: 0 } }) as never)
  on('prompt.fill', (_, e) => (filled.push(e.text), { isFilled: true }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site @nobdy hi', ...COMPOSER })
  expect('drop' in out && out.drop).toBe('herd: no session called @nobdy; nothing was sent.')
  expect(sends).toBe(0)
  await clock.advance(100)
  expect(filled).toEqual(['@docs-site @nobdy hi'])
})

test('an unknown leading @word with a session later is a normal prompt with the note', async ($, on) => {
  let sends = 0
  mock.clock(on, { now: 29_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', () => (sends++, { isDelivered: true }))
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  const out = await $.prompt.submit({ text: '@param x is wrong, ask @docs-site', ...COMPOSER })
  expect('text' in out && out.text).toBe('@param x is wrong, ask @docs-site')
  expect(String(out.context?.at(-1))).toMatch(/SendMessage to: "docs site"/)
  expect(sends).toBe(0)
})

test('a hidden (isMeta) prompt is never touched', async ($, on) => {
  let lists = 0
  mock.clock(on, { now: 30_000_000 })
  mock.store(on)
  on('tool.call', () => (lists++, { result: {}, text: LISTING }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  const meta = await $.prompt.submit({ text: '@docs-site hi', isMeta: true, ...COMPOSER })
  expect('text' in meta && meta.text).toBe('@docs-site hi')
  expect(meta.context ?? []).toEqual([])
  expect(lists).toBe(0)
})

test('a listing that never answers is given up after 2 seconds', async ($, on) => {
  const clock = mock.clock(on, { now: 31_000_000 })
  mock.store(on)
  on('tool.call', () => new Promise(() => {}) as never)
  on('prompt.submit', (_, e) => ({ text: e.text, context: e.context }))
  const pending = $.prompt.submit({ text: '@docs-site hi', ...COMPOSER })
  await clock.advance(2_000)
  const out = await pending
  expect('text' in out && out.text).toBe('@docs-site hi')
})

test('a capitalised word that is no session ends the handles and starts the message', async ($, on) => {
  const sent: { to: string; text: string }[] = []
  mock.clock(on, { now: 32_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('session.send', (_, e) => (sent.push({ to: e.to, text: e.text }), { isDelivered: true }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site @Injectable breaks DI here', ...COMPOSER })
  expect(sent).toEqual([{ to: 'docs site', text: '@Injectable breaks DI here' }])
  expect('drop' in out && out.drop).toBe('herd: sent to docs site.')
})

test('from the phone, a typo refusal repeats the message', async ($, on) => {
  mock.clock(on, { now: 33_000_000 })
  mock.store(on)
  on('tool.call', () => ({ result: {}, text: LISTING }) as never)
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const out = await $.prompt.submit({ text: '@docs-site @nobdy ship it', wait: false, origin: { kind: 'bridge' } as never })
  expect('drop' in out && out.drop).toBe('herd: no session called @nobdy; nothing was sent. Your message: @docs-site @nobdy ship it')
})

test('a listing slower than 2 seconds still lands in the cache when it comes', async ($, on) => {
  let answer: (v: unknown) => void = () => {}
  let lists = 0
  const sent: string[] = []
  const clock = mock.clock(on, { now: 34_000_000 })
  mock.store(on)
  on('tool.call', () => (lists++, new Promise(r => (answer = r))) as never)
  on('session.send', (_, e) => (sent.push(e.to), { isDelivered: true }))
  on('prompt.submit', (_, e) => ({ text: e.text }))
  const first = $.prompt.submit({ text: '@docs-site hi', ...COMPOSER })
  await clock.advance(2_000)
  expect('text' in (await first)).toBe(true) // given up: a normal prompt
  answer({ result: {}, text: LISTING })
  await clock.advance(1)
  const second = await $.prompt.submit({ text: '@docs-site hi again', ...COMPOSER })
  expect(lists).toBe(1)
  expect(sent).toEqual(['docs site'])
  expect('drop' in second && second.drop).toBe('herd: sent to docs site.')
})
