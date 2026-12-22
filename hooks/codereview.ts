// The code review loop: when Claude says that code is ready and no code review ran after the last edit, herd stops it
// once with a note that carries the loop (review, fix, review again). No model call of its own.

import type { EngineInterface as $ } from 'claude-code'

export const CODE_REVIEW_ROUNDS = 3

// Prose and output (logs, tables, images) are not code. Everything else that Claude edits counts, config files too.
const CODE_TXT = /(^|[\\/])(requirements|constraints)[^\\/]*\.txt$|(^|[\\/])CMakeLists\.txt$/i
const NOT_CODE = /\.(md|markdown|txt|rst|log|out|csv|tsv|diff|patch|png|jpe?g|gif|webp|pdf|mp4|zip|gz|tgz|db|sqlite3?|pid|pyc)$/i
// What a test run, a build or git itself writes: `results.json`, `coverage/…`, `dist/…`, `.git/index.lock`.
const OUTPUT = /(^|[\\/])(coverage|dist|node_modules|\.next|\.git)[\\/]|(^|[\\/_.-])(results?|reports?|output|coverage)[^\\/]*\.(json|jsonl|xml|html)$/i
const TEMP = /^(\/private)?\/(tmp|var\/folders)\//
// The path without the folders it shares with the session's: a project may itself live in a folder named `dist`.
const below = (path: string, cwd: string) => {
  const [parts, base] = [path.split(/[\\/]/), cwd.split(/[\\/]/)]
  const shared = parts.findIndex((part, i) => part !== base[i])
  return shared < 0 ? path : parts.slice(shared).join('/')
}
// A scratch file in a temp folder is not the change, unless the session itself works in a temp folder.
export const isCodeFile = (path: string, cwd: string) =>
  (CODE_TXT.test(path) || !NOT_CODE.test(path)) && !OUTPUT.test(below(path, cwd)) && (!TEMP.test(path) || TEMP.test(`${cwd}/`))

const END = '(?=\\s*(?:$|[.!,;:)—–]|-\\s|and\\b))'
const READY = [
  /\bready (?:to|for) (?:a |the |your |be )?(?:push|ship|merge|commit|deploy|release|review|use|pr\b|pull request|pushed|shipped|merged|committed|deployed|released|reviewed|used)/gi,
  new RegExp(`\\b(?:changes?|code|feature|fix|fixes|implementation|work|refactor|migration|everything|all|it|this) (?:is|are) (?:now )?(?:all )?(?:done|complete|completed|finished|implemented|ready|in place)${END}`, 'gim'),
  /\b(?:all |\d+ )(?:the )?(?:\d+ )?(?:unit )?tests (?:now |are (?:now )?)?pass(?:ed|ing)?\b/gi,
  new RegExp(`^[^\\w\\n]*(?:all )?(?:done|finished|implemented|fixed)${END}`, 'gim'),
  /\bI(?:'ve| have) (?:now )?(?:implemented|finished|completed)\b/gi,
]
// Right before the claim: "not ready", "isn't yet ready". Before it in the same clause: "when it is ready", "I will … once all tests pass".
const NOT = /(?:\b(?:not|never|cannot|nearly|almost)|n['’]t)(?: \w+){0,2} ?$/i
const NOT_YET = /\b(?:when|once|until|before|if|unless|will|should|must)\b|['’]ll\b/i

const QUESTION = /^\W*(?:do|does|is|are|shall|can|could|would|want)\b/i

export const saysReady = (message: string) => {
  const text = message.replace(/[*_`]/g, '')
  return READY.some(pattern =>
    [...text.matchAll(pattern)].some(({ index = 0, 0: claim }) => {
      const clause = text.slice(0, index).split(/[.!?;:,\n]/).at(-1) ?? ''
      const rest = /^[^.!?\n,;:—–]*[.!?]?/.exec(text.slice(index + claim.length))?.[0] ?? ''
      return !QUESTION.test(clause) && !NOT.test(clause) && !NOT_YET.test(clause) && !rest.endsWith('?')
    }),
  )
}

// A skill that reviews code, by its name with or without its plugin's (`code-review`, `engineering:code-review`).
export const isReviewSkill = (skill: string) => /(^|:)(code-review|review|review-pr)$/i.test(skill)

// A subagent sent to review the code: a code reviewer by type, or a task titled as a review whose prompt is about code.
// A review of a plan, a text or a page is none, and neither is "Fix review comments".
export const isReviewAgent = (e: { subagent_type?: string; description?: string; prompt?: string }) =>
  !/^\s*Review the plan, spec or design in the file/.test(e.prompt ?? '') &&
  (/code-?review/i.test(e.subagent_type ?? '') ||
    (/\breview(er|ing)?\b/i.test(e.description ?? '') &&
      !/\b(plans?|specs?|designs?|proposals?|rfcs?|copy|docs?|comments?)\b/i.test(e.description ?? '') &&
      /\b(code|diff|changes?|commits?|branch|implementation)\b/i.test(`${e.description} ${e.prompt}`)))

export const codeReviewNote = (rounds = 0) => [
  'herd: you changed code in this session, and no code review ran after the last edit. Do this before you say that it is ready:',
  ...(rounds ? [`(${rounds} review round${rounds > 1 ? 's' : ''} of this change already ran. Count ${rounds > 1 ? 'them' : 'it'}: the next review is round ${rounds + 1}.)`] : []),
  '1. Review the full diff of your change with the `code-review` skill, never at its max or ultra level. If you do not have',
  'that skill, start one reviewer with the Agent tool, subagent_type general-purpose, never `fork` (a fork gets your context).',
  'Tell it where the diff is and what the change must do, not what you think of it, and to edit no file.',
  '2. In the first round, also check the diff against every other skill you have that is relevant to it (security, tests,',
  'UI or accessibility, the project\'s own skills). Invoke each one. Do not review from memory of the skill.',
  '3. Fix each real finding, then run the project\'s tests. A finding you rejected before that comes back counts as handled.',
  '4. If you fixed a real bug, review again from step 1. The first review is round 1. Stop when a review finds no new real bug,',
  `or after round ${CODE_REVIEW_ROUNDS}: at most ${CODE_REVIEW_ROUNDS} rounds, never a round ${CODE_REVIEW_ROUNDS + 1}. Findings of round ${CODE_REVIEW_ROUNDS} still get fixed or rejected.`,
  '5. Write your full final message again, with a short "Review" part: the rounds, the skills used, what you fixed, and each',
  'finding you rejected with the reason.',
  'If the change is trivial (a typo, a comment, a text label), is not finished yet, or the person told you not to review,',
  'do not review: write your final message again and say in one line that no review ran, and why.',
].join('\n')

// One change at a time: an edit opens it, a review that starts after the edit covers it, and the end of a turn that says
// "ready" closes it. herd stops a change once at most, and never after the last round, so it can never hold a session in a loop.
export function codeReviewGate() {
  let isUnreviewed = false
  let isAsked = false
  let rounds = 0 // reviews of this change that followed an edit; parallel reviewers are one round
  const reset = () => {
    isUnreviewed = false
    isAsked = false
    rounds = 0
  }
  return {
    reset,
    edited: () => {
      isUnreviewed = true
    },
    /** A review starts. Call the answer if that review never ran. */
    reviewed: () => {
      const before = { isUnreviewed, rounds }
      if (isUnreviewed) rounds++
      isUnreviewed = false
      return () => {
        rounds = before.rounds
        isUnreviewed ||= before.isUnreviewed
      }
    },
    /** The note that stops this turn, or undefined to let it end. `isBusy`: a subagent still runs, so the work goes on after this stop. */
    onStop: (lastMessage: string, isBusy = false) => {
      if (isBusy) return undefined
      if (!isUnreviewed) return void reset() // no edit is open: the next one is a new change
      if (isAsked) return void reset() // whatever it says now, this change had its stop
      if (!saysReady(lastMessage)) return undefined
      if (rounds >= CODE_REVIEW_ROUNDS) return void reset()
      isAsked = true
      return codeReviewNote(rounds)
    },
  }
}

export async function noteEdit($: $, gate: ReturnType<typeof codeReviewGate>, path: string, result: { deny?: string; isError?: boolean }) {
  if (result.deny !== undefined || result.isError) return
  if (isCodeFile(path, await $.session.cwd())) gate.edited()
}
