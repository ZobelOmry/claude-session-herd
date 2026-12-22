import { expect, mock, test } from 'claude-code/testing'

import { CODE_REVIEW_ROUNDS, codeReviewNote, isCodeFile, isReviewAgent, isReviewSkill, saysReady } from '../hooks/codereview'
import { planReviewNote, reviewerPrompt } from '../hooks/register'
import { shellPaths } from '../hooks/shellwrites'

type Body = Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>
type Engine = Parameters<Body>[0]
type On = Parameters<Body>[1]

const settings = { block: undefined as string | undefined, isFailing: false, effect: () => {} }
function setup($: Engine, on: On) {
  settings.block = undefined
  settings.isFailing = false
  settings.effect = () => {}
  mock.clock(on, { now: 1 })
  mock.store(on)
  on('session.cwd', () => ({ value: '/repo' }) as never)
  on('env.get', () => ({ value: '/home/me' }) as never)
  on('tool.call', () => (settings.effect(), settings.isFailing ? { isError: true, result: undefined, text: 'boom' } : { result: 'ok' }) as never)
  on('skill.prompt', (_$, e) => ({ text: e.text }) as never)
  on('classic.Stop', () => (settings.block ? { block: settings.block } : {}) as never)
  return {
    edit: (file_path = '/repo/src/app.ts', tool = 'Edit') => $.tool.call({ tool, file_path, notebook_path: file_path } as never),
    agent: (input: object) => $.tool.call({ tool: 'Agent', ...input } as never),
    skill: (skill: string) => $.skill.prompt({ skill, text: 'x' } as never),
    stop: async (last_assistant_message = 'It is ready to push.', background_tasks: object[] = []) =>
      ((await $.classic.Stop({ stop_hook_active: false, last_assistant_message, background_tasks } as never)) as { block?: string }).block,
  }
}

test('"ready" after an unreviewed edit is stopped once, then let through', async ($, on) => {
  const s = setup($, on)
  await s.edit()
  expect(await s.stop('I changed the parser. Which name do you prefer?')).toBeUndefined() // no claim, no stop
  expect(await s.stop()).toBe(codeReviewNote())
  expect(await s.stop()).toBeUndefined() // never a second stop for one change
  expect(await s.stop()).toBeUndefined() // the change is closed
  await s.edit()
  expect(await s.stop()).toBe(codeReviewNote()) // a new change
})

test('a review that starts after the last edit covers it; an edit after the review does not count as reviewed', async ($, on) => {
  const s = setup($, on)
  await s.edit()
  await s.skill('code-review')
  expect(await s.stop()).toBeUndefined()
  await s.edit()
  await s.agent({ subagent_type: 'general-purpose', description: 'Review the diff', prompt: 'Look at it' })
  expect(await s.stop()).toBeUndefined()
  await s.edit()
  await s.skill('engineering:code-review')
  await s.edit()
  expect(await s.stop()).toBe(codeReviewNote(1))
})

test('a failed reviewer, another skill, and herd\'s own plan reviewer are no code review', async ($, on) => {
  const s = setup($, on)
  await s.edit()
  await s.skill('herd:plan-review')
  await s.agent({ description: 'Review the auth plan', prompt: reviewerPrompt('/repo/plans/a.md', '/repo') })
  settings.isFailing = true
  await s.agent({ subagent_type: 'feature-dev:code-reviewer', description: 'x', prompt: 'y' })
  expect(await s.stop()).toBe(codeReviewNote())
})

test('no edit, a failed edit, prose and temp files open no review', async ($, on) => {
  const s = setup($, on)
  expect(await s.stop()).toBeUndefined()
  await s.edit('/repo/README.md')
  await s.edit('/private/tmp/x/probe.py', 'Write')
  settings.isFailing = true
  await s.edit()
  expect(await s.stop()).toBeUndefined()
  settings.isFailing = false
  await s.edit('/repo/a.ipynb', 'NotebookEdit')
  expect(await s.stop()).toBe(codeReviewNote())
})

test('a settings hook that also stops the turn keeps its reason', async ($, on) => {
  const s = setup($, on)
  await s.edit()
  settings.block = 'Run the linter.'
  expect(await s.stop()).toBe(`Run the linter.\n\n${codeReviewNote()}`)
  expect(await s.stop()).toBe('Run the linter.')
})

test('a cleared conversation starts with no open change', async ($, on) => {
  const s = setup($, on)
  on('session.end', () => ({ sessionId: 's' }) as never)
  await s.edit()
  await $.session.end({ reason: 'clear' } as never)
  expect(await s.stop()).toBeUndefined()
})

test('with code review off, nothing is stopped', { options: { codeReview: false } }, async ($, on) => {
  const s = setup($, on)
  await s.edit()
  expect(await s.stop()).toBeUndefined()
})

test('what counts as "ready"', () => {
  for (const text of [
    'It is ready to push.', 'Ready for review', '**Done.** The parser now handles tabs.', 'Done — 3 files changed', 'All 62 tests pass.',
    'The feature is now complete.', '## Ready to ship', 'Fixed: the race is gone', '✅ All done!', 'I did not touch the API. The change is ready.',
    'No regressions, and all tests pass.', 'After the refactor, all tests pass.', 'I fixed the crash when the list is empty, and it is ready to push.', '62 tests pass.', 'All tests are passing.', 'All fixed and ready to push — want me to push it?', "It's ready to push, want me to push?", 'The change is **done**.', 'I have implemented the feature.',
  ]) expect([text, saysReady(text)]).toEqual([text, true])
  for (const text of [
    'It is not ready to push yet.', 'I will say so when it is ready to ship.', 'Once all tests pass, I continue.', "It isn't ready to merge.",
    'Which option do you want?', 'Fixed costs are high in this model.', 'The tests cover the ready state.', 'Before it is done, I need a key.',
    'Do you want me to make it ready for review?', 'Is it ready to push, or do you want more tests?', 'Ready to push?', 'This is implemented in parser.ts; which name do you want?',
  ]) expect([text, saysReady(text)]).toEqual([text, false])
})

test('code files, review skills and review agents by name', () => {
  expect(isCodeFile('/repo/a.ts', '/repo')).toBe(true)
  expect(isCodeFile('/repo/config.json', '/repo')).toBe(true)
  expect(['requirements.txt', 'CMakeLists.txt', 'Dockerfile', 'docs/page.mdx', '.env', 'src/report.ts'].every(f => isCodeFile(`/repo/${f}`, '/repo'))).toBe(true)
  expect(['docs/a.md', 'out.csv', 'shot.png', 'dist/a.js', 'test-results.json'].some(f => isCodeFile(`/repo/${f}`, '/repo'))).toBe(false)
  expect(isCodeFile('/tmp/a.ts', '/repo')).toBe(false)
  expect(isCodeFile('/home/me/dist/app/src/a.ts', '/home/me/dist/app')).toBe(true) // the project lives in a folder named dist
  expect(isCodeFile('/repo/packages/build/index.ts', '/repo/web')).toBe(true)
  expect(isCodeFile('/tmp/demo/a.ts', '/tmp/demo')).toBe(true) // the session works in a temp folder
  expect(['code-review', 'engineering:code-review', 'review', 'pr-tools:review-pr'].every(isReviewSkill)).toBe(true)
  expect(['herd:plan-review', 'design:accessibility-review', 'simplify', 'superpowers:requesting-code-review'].some(isReviewSkill)).toBe(false)
  expect(isReviewAgent({ description: 'Review round 2', prompt: 'Read the diff' })).toBe(true)
  for (const description of ['Find the parser', 'Review the auth plan', 'Review onboarding copy', 'Fix review comments']) expect(isReviewAgent({ description, prompt: 'the code' })).toBe(false)
})

test('the note carries the loop: skills, the round limit and the way out', () => {
  const note = codeReviewNote()
  expect(CODE_REVIEW_ROUNDS).toBe(3)
  expect(note).toContain('`code-review` skill')
  expect(note).toContain('never at its max or ultra level')
  expect(note).toContain('at most 3 rounds, never a round 4')
  expect(note).toContain('every other skill')
  expect(note).toMatch(/trivial[\s\S]*told you not to review/)
})

test('a shell command that writes a code or plan file counts, one that only reads it does not', async ($, on) => {
  const s = setup($, on)
  const files: Record<string, number> = { '/repo/src/app.ts': 1 }
  on('fs.stat', (_$, e) => {
    const at = files[(e as { path: string }).path]
    if (at === undefined) throw new Error('ENOENT')
    return { value: { kind: 'file', size: 1, isLink: false, version: 1, mtimeMs: at } } as never
  })
  const bash = (command: string, change: () => void = () => {}) => {
    settings.effect = change
    return $.tool.call({ tool: 'Bash', command } as never) as Promise<{ context?: string[] }>
  }
  const isStopped = async () => {
    const note = await s.stop()
    if (note) await s.stop() // closes the change
    return note === codeReviewNote()
  }
  await bash('cat src/app.ts')
  expect(await isStopped()).toBe(false)
  await bash("sed -i '' s/a/b/ src/app.ts", () => (files['/repo/src/app.ts'] = 5))
  expect(await isStopped()).toBe(true)
  settings.isFailing = true // the write worked, the tests after it failed
  await bash('cat > src/new.ts <<EOF\nx\nEOF\nnpm test', () => (files['/repo/src/new.ts'] = 5))
  settings.isFailing = false
  expect(await isStopped()).toBe(true)
  await bash('rm src/new.ts', () => delete files['/repo/src/new.ts'])
  expect(await isStopped()).toBe(true)
  await bash('npm test -- --json --outputFile=results.json; psql -c x > out.csv', () => (files['/repo/results.json'] = files['/repo/out.csv'] = 5))
  expect(await isStopped()).toBe(false)
  const plan = '/repo/docs/plans/a.md'
  expect((await bash('cat > docs/plans/a.md <<EOF\nx\nEOF', () => (files[plan] = 5))).context).toEqual([planReviewNote(plan, '/repo')])
  expect((await bash('cat >> docs/plans/a.md <<EOF\ny\nEOF', () => (files[plan] = 6))).context).toBeUndefined() // one note per file
  expect((await bash('terraform plan > plan.txt', () => (files['/repo/plan.txt'] = 5))).context).toBeUndefined()
  expect(await isStopped()).toBe(false) // a plan is no code
})

test('one change: its stop does not carry over, its rounds count, and a review that failed changes nothing', async ($, on) => {
  const s = setup($, on)
  await s.edit()
  expect(await s.stop()).toBe(codeReviewNote())
  expect(await s.stop('Review: 1 round, no findings.')).toBeUndefined()
  await s.edit()
  expect(await s.stop()).toBe(codeReviewNote()) // the next change gets its own stop
  await s.stop()
  await s.edit()
  await s.skill('code-review')
  await s.skill('code-review') // in parallel: one round
  await s.edit()
  expect(await s.stop()).toBe(codeReviewNote(1))
  await s.stop()
  for (let round = 0; round < 3; round++) {
    await s.edit()
    await s.skill('code-review')
  }
  await s.edit() // the fixes of round 3
  expect(await s.stop()).toBeUndefined()
  settings.isFailing = true
  await s.agent({ subagent_type: 'code-reviewer', description: 'x', prompt: 'y' }) // no code changed at all
  expect(await s.stop()).toBeUndefined()
})

test('the files a command names, with its folders and variables', () => {
  const paths = (command: string) => shellPaths(command, '/repo', '/home/me')
  expect(paths('cat > src/a.ts <<EOF')).toEqual(['/repo/src/a.ts'])
  expect(paths('cd /w/x && tee ./b.py')).toEqual(['/repo/b.py', '/w/x/b.py'])
  expect(paths('S=/w; echo 1 > "$S/c.js"')).toContain('/w/c.js')
  expect(paths('echo 1 > ~/d.sh')).toContain('/home/me/d.sh')
  expect(paths("python3 -c \"open('my docs/plan.md','w')\"")).toContain('/repo/my docs/plan.md')
  expect(paths('cat > Dockerfile <<EOF')).toEqual(['/repo/Dockerfile'])
  expect(paths('ls -la && git status')).toEqual([])
  const long = `cat > src/a.ts <<'EOF'\n${Array.from({ length: 300 }, (_, i) => `import './m${i}.js'`).join('\n')}\nEOF\ncat > src/b.ts <<EOF\nx\nEOF`
  expect(paths(long).slice(0, 2)).toEqual(['/repo/src/a.ts', '/repo/src/b.ts']) // before the limit cuts
})

test('a reviewer in the background keeps the change open, a dev server does not', async ($, on) => {
  const s = setup($, on)
  await s.edit()
  expect(await s.stop()).toBe(codeReviewNote())
  for (let round = 0; round < 3; round++) {
    await s.agent({ description: 'Review the diff', prompt: 'x' })
    expect(await s.stop('The reviewer is running.', [{ id: '1', type: 'subagent', status: 'running' }])).toBeUndefined()
    await s.edit()
  }
  expect(await s.stop()).toBeUndefined() // its one stop is used
  await s.edit()
  expect(await s.stop('Ready to push.', [{ id: '2', type: 'shell', status: 'running' }])).toBe(codeReviewNote())
})

test('a reviewed change that ends without "ready" leaves no rounds behind', async ($, on) => {
  const s = setup($, on)
  for (let change = 0; change < 3; change++) {
    await s.edit()
    await s.skill('code-review')
    expect(await s.stop('Pushed to main.')).toBeUndefined()
  }
  await s.edit()
  expect(await s.stop()).toBe(codeReviewNote())
})

test('route folders, letters of any language and dotfiles are files; git\'s own files and plans are no code', async ($, on) => {
  const paths = (command: string) => shellPaths(command, '/repo', '/home/me')
  expect(paths("cat > 'app/(shop)/[id]/page.tsx'")).toContain('/repo/app/(shop)/[id]/page.tsx')
  expect(paths('cat > app/[id]/page.tsx')).toContain('/repo/app/[id]/page.tsx')
  expect(paths('cat > src/café.ts')).toContain('/repo/src/café.ts')
  expect(paths('cat > .gitignore')).toEqual(['/repo/.gitignore'])
  expect(paths('cat > web/.env.local')).toContain('/repo/web/.env.local')
  expect(['.git/index.lock', 'dev.db'].some(f => isCodeFile(`/repo/${f}`, '/repo'))).toBe(false)
  expect(isCodeFile('/repo/package-lock.json', '/repo')).toBe(true)
  const s = setup($, on)
  await s.edit('/repo/docs/plans/a.mdx', 'Write')
  expect(await s.stop()).toBeUndefined()
})

test('a huge command is read quickly', () => {
  const time = (command: string) => {
    const start = Date.now()
    const { length } = shellPaths(command, '/repo', '/home/me')
    expect(length).toBeLessThanOrEqual(2000)
    return Date.now() - start
  }
  expect(time(`cat <<EOF${'\n'.repeat(80_000)}`)).toBeLessThan(1000)
  expect(time(Array.from({ length: 2000 }, (_, i) => `cd d${i} && touch f${i}.ts`).join('\n'))).toBeLessThan(1000)
  expect(time(`echo ${'QUJD+/'.repeat(35_000)} | base64 -d > a.png`)).toBeLessThan(1000)
  expect(time(`echo "${'a/b-c.d '.repeat(25_000)}"`)).toBeLessThan(1000)
})
