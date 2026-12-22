<div align="center">

<img src="assets/logo.png" width="120" alt="A pixel border collie, ears up, barking">

# herd

**A pixel border collie that herds your Claude Code sessions.**<br>
It barks when one needs you, so none of them sit there waiting while you're three tabs away.

[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d77757)](https://docs.anthropic.com/en/docs/claude-code)
![macOS + iTerm2 or Ghostty](https://img.shields.io/badge/jump%20to%20tab-macOS%20%2B%20iTerm2%20%7C%20Ghostty-555)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Install](#install) · [What's new](#whats-new) · [What it does](#what-it-does) · [Commands](#commands) · [Settings](#settings) · [How it works](#how-it-works) · [FAQ](#faq)

<img src="assets/demo.gif" width="600" alt="The herd side panel: a session asks for permission and the dog barks, another one finishes, a click jumps to the waiting session">

</div>

---

You opened one Claude Code session. Then another. Now there are eleven, and one of them has been politely waiting for a "yes" since lunch.

**herd** adds a side panel to every session. It lists the whole flock, tells you which ones need you, says what each one is doing, and takes you there in one click. A small dog sits on top and keeps an eye on things.

<p align="center"><img src="assets/hero.png" width="860" alt="A Claude Code session in iTerm with the herd panel on the right: the dog, the session's progress and limits, and a list of five sessions"></p>

## Install

At the prompt of any Claude Code session:

```
/plugin install herd --marketplace ZobelOmry/claude-session-herd
```

Answer `y` to add the marketplace, pick a scope (user scope gives every new session the panel), and that's it. The panel opens on its own when the terminal is wide enough. Type `/sessions` to open it any time.

> **Works best on macOS with iTerm2 or Ghostty (1.4+).** The list, recaps, meters and the dog work in any terminal. Jumping to a tab and knowing whether you've seen a reply use the terminal's AppleScript, so they need one of those two.

### Update

Claude Code does not update plugins from a marketplace like this one by itself, unless you turn that on. To get the newest version, run these in a shell, then restart your sessions:

```bash
claude plugin marketplace update claude-session-herd
claude plugin update herd@claude-session-herd
```

To get updates automatically: `/plugin`, then **Marketplaces**, `claude-session-herd`, **Enable auto-update**.

**On version 0.1.0?** Every release up to now had that number, so your copy may be an old one that never updated. The two commands above bring you to the current version.

### Skills that make the reviews better

herd's [plan and code reviews](#sends-every-plan-through-a-review) use the skills you have installed. They work with nothing more: herd ships its own `herd:plan-review` checklist, and Claude Code comes with `code-review`. These two plugins add good ones, and neither is required:

| Plugin | What the reviews use from it |
|---|---|
| `superpowers` | `writing-plans`, `brainstorming`, `test-driven-development` |
| `engineering` | `testing-strategy`, `architecture`, `system-design`, `deploy-checklist` |

```bash
claude plugin install superpowers@claude-plugins-official
claude plugin marketplace add anthropics/knowledge-work-plugins
claude plugin install engineering@knowledge-work-plugins
```

Your project's own skills count too: a reviewer looks through them and uses each one that fits.

## What's new

**0.3.0**
- [Ghostty](#takes-you-there) (1.4+): click a row to jump to its tab, and a finished turn waits until you have seen it. Built by [Omer Aharonian](https://github.com/omeraha).

**0.2.0**
- [Code review](#sends-finished-code-through-a-review): Claude reviews and fixes its code before it says "ready".
- [Plan review](#sends-every-plan-through-a-review) comes with its own checklist, `herd:plan-review`, and also sees plans written by a shell command.
- [Session mentions](#lets-you--another-session): `@` another session to send it a message. Older installs get this now too, because 0.1.0 never updated.

## What it does

### Shows who needs you

Two kinds of "needs you", sorted to the top, longest wait first:

- **A permission dialog** <img src="https://img.shields.io/badge/-%E2%97%8F-b1b9f9" height="14"> — the session can't move until you answer.
- **A finished turn you haven't seen** <img src="https://img.shields.io/badge/-%E2%97%8F-ffc107" height="14"> — the reply landed while its tab was in the background. It clears the moment you bring that tab to the front, or type in it.

Each new one also pops a toast, so you hear about it even with the panel minimized.

### Says what each session is doing

Every row carries a one-line recap. Press **more** for the full story, **less** to fold it back.

<p align="center"><img src="assets/recap.png" width="420" alt="A row expanded to show its full recap: Fixed the race in the cart fixture; all 214 tests pass. Waiting for your review."></p>

The recap is the newest of two sources:

- Claude Code's own recap, the one it writes when you come back to a session after a while.
- A fresh one herd asks **Haiku** for after a turn ends, at most once every 5 minutes per session. ([You can turn this off.](#settings))

### Suggests a better name

Sessions get named after their first prompt, and then the work moves on. Now and then, when a session is idle and its work no longer matches its name, herd asks right above the prompt:

```
Rename this session to "Postgres 16 migration"?   [ Rename ]   Keep   click one
```

Click a button to answer. **Rename** runs `/rename` for you. **Keep** leaves it alone for 3 hours, unless the work moves to a new topic. It asks at most once an hour, and less often over a name you picked yourself. The name comes from the same Haiku call as the recap, so it costs nothing extra.

### Takes you there

Click any row and its iTerm2 or Ghostty tab jumps to the front, window and all.

### Keeps the vitals in view

For the session you're in: the current task, plan progress (`3 of 7`), context and 5-hour-limit meters that turn amber then red as they fill, and a **Compact** button that lights up when the context is getting full. Every row shows the model it runs on.

### Comes with a good dog

The dog acts out what the session you're in is doing:

<p align="center"><img src="assets/moods.png" width="760" alt="The collie in five moods: idle, working, needs you (ears up, barking), done (jumping), tool failed (ears down)"></p>

Type `/pet-demo` to watch all five. Type `/pet` if you'd rather work alone.

### Lets you @ another session

Type `@` in the prompt box and a few letters of a session's name: the matching sessions show under Claude Code's own suggestions, the same way a person shows up in Slack. Pick one and herd writes a short handle, such as `@cart-refactor`.

- **Start the prompt with it** (`@cart-refactor are the tests green?`, or `@cart-refactor: …`) and the rest goes to that session as a message. Nothing runs in this session; a note says where it went, or that a handle has no session (then nothing is sent). Start with two handles to send to both. A prompt with an image or file attached runs here instead, so Claude can pass it on with nothing lost.
- **Put it anywhere else** (`ask @cart-refactor for its test results`) and the prompt runs here as usual. Claude gets a note with that session's address, so it can message it.

The list is Claude Code's own session list, so it holds your cloud and Remote Control sessions too. A message to an offline session is not delivered: herd says so and puts the prompt back in the box, with only the sessions that failed. If you already typed something new, herd leaves your draft alone and shows the message in a toast. From the phone, the note repeats your message instead. File mentions with a `/`, a `.` or `~` (`@src/app.ts`, `@notes.md`) work as before, even when a session has the same name as the folder or file. A bare `@docs` is read as a session when one has that handle. Only prompts you type count, in the terminal or from your phone through Remote Control: a message from another session, a schedule or a `claude -p` script that starts with `@` is never passed on.

### Sends every plan through a review

When Claude writes a plan, spec or design file (a `plans/` or `specs/` folder, `design.md`, `auth-plan.md`, a plan-mode plan), with its own tools or a shell command, herd tells it, once per file for each writer (the main agent and each subagent), not to review the plan itself. Claude starts a fresh reviewer subagent with no memory of the conversation, the way a code review does, so the review is not biased by how the plan came about. herd writes the reviewer's prompt itself, with the file's full path and the project folder, and Claude sends it word for word. The reviewer starts with `herd:plan-review`, the checklist that comes with herd, then checks the plan against every other relevant skill you have, and reports findings; Claude fixes them and starts a new reviewer, for at most 3 rounds, then records the rounds, the skills used, the fixes and any rejected findings in a "Review" section. A Claude that cannot start a subagent (for example, a subagent without the Agent tool) reviews the plan itself and writes that the review was not independent. The note is one only Claude reads. herd makes no model call of its own; each review round is one subagent run in your session.

You can also run the checklist yourself: `/herd:plan-review docs/plans/auth.md`.

### Sends finished code through a review

<p align="center"><img src="assets/review-gate.png" width="600" alt="The dog holds up a paw in front of the gate to main and stops a sheep with a sign that says ready to push; a second sheep with a magnifying glass checks a scroll under a sign that says round 2/3"></p>

When Claude says that code is ready ("ready to push", "all tests pass", "Done.") and no code review ran after its last edit, herd stops it once and sends it back to work:

1. Review the full diff with the `code-review` skill, and in the first round with every other skill that fits the change (security, tests, UI, your project's own).
2. Fix the real findings and run the tests.
3. Review again if a real bug was fixed, for at most 3 rounds.
4. Give the final message again, with the rounds, the skills used, the fixes and any rejected findings.

A review you or Claude already ran after the last edit counts, and then nothing is stopped. Claude skips the review for a trivial change (a typo, a comment), or when you told it not to review, and says so.

herd sees the files Claude writes with its own tools and the ones a shell command names (`cat > a.ts`, `sed -i … a.ts`). It does not see a file that a command changes without naming it (a code generator, `git checkout`), or a "ready" that is not in English. It knows a review by the name of the skill or agent, so `/review 123` on somebody else's pull request counts as one too. Prose (`.md`), output (logs, `.csv`, images, `dist/`) and scratch files in a temp folder do not count as code. herd stops each change once at most and trusts Claude with the rounds: it is a strong reminder, not a lock.

### Fits whatever width you give it

<p align="center"><img src="assets/widths.png" width="860" alt="The panel at 62, 44 and 34 columns: the sitting dog with the meters beside it, short labels, then the compact head with the meters underneath"></p>

Wide: the whole dog sits beside the meters. Narrower: labels shorten to `ctx` / `5h`. Narrow: just the head, meters underneath. Long names and recaps are cut with `…` instead of wrapping.

## Commands

| Command | What it does |
|---|---|
| `/sessions` | Open or close the panel (it remembers if you closed it) |
| `/pet` | Send the dog for a walk, or bring it back |
| `/pet-demo` | Play every one of the dog's reactions, 3 seconds each |
| `m` | With the panel focused: show only the sessions that need you |

## Settings

| Option | Default | What it does |
|---|---|---|
| **Fresh recaps** | on | After a turn ends, ask Haiku for a one-line recap (at most one per session every 5 minutes). Off: herd makes no Haiku calls, and rows show only Claude Code's own recaps. |
| **Rename suggestions** | on | Offer a better session name now and then, from the same Haiku call. Needs Fresh recaps. |
| **Plan review** | on | Once per plan, spec or design file, tell Claude to have it reviewed by a fresh reviewer subagent against every relevant skill, for at most 3 rounds. Off: no reminder. |
| **Code review** | on | When Claude says that code is ready with no review after the last edit, stop it once to review, fix and review again, for at most 3 rounds. Off: Claude is never stopped. |
| **Session mentions** | on | `@` in the prompt box lists your other sessions; a prompt that starts with `@session` goes to that session. Off: `@` lists only files again. |

Change them in `/config`, where each shows as a row of its own.

## How it works

```
 every session                         every other session
┌──────────────────────┐   3 s    ┌──────────────────────┐
│ herd writes a small  │ ───────▶ │ ~/.claude/herd/      │ ───▶ the panel reads them all,
│ snapshot: state,     │          │   sessions/<id>.json │      sorts, and draws the rows
│ title, recap, model  │          └──────────────────────┘
└──────────────────────┘
```

- **No server, no daemon.** Each session writes one JSON file every 3 seconds and reads the others'. A session that stops writing for 15 seconds drops off the list.
- **Titles and Claude Code's recaps** come from the session's own transcript. A name you set with `/rename` wins over the one Claude Code picked.
- **"Have you seen it?"** is one `osascript` call that asks iTerm2 or Ghostty whether that tab is in front. It only runs while a reply is waiting. If macOS denies the permission, herd assumes you've seen it rather than nagging you about every turn.
- **The jump** is another `osascript` call that selects the tab: by its iTerm2 session id, or in Ghostty by the session's tty (Ghostty's script ids are not in the environment, so each session looks up its tty once with `ps`). Only a validated id or tty path goes into it.
- **Mentions** use Claude Code's own session list (the `ListAgents` tool: read at most once every 20 seconds while you type, and again at send time if you name a session opened in the last few seconds) and its own message delivery, the one `SendMessage` uses. herd adds no channel of its own.
- **Nothing leaves your machine** except the optional Haiku recap and the plan and code reviews, which go through Claude Code's own API client like any other request, and a message you @ to a cloud or Remote Control session, which Claude Code delivers through its own servers.

## FAQ

**Does it cost tokens?**
Three things cost tokens. The fresh recaps: one small Haiku call per session, at most every 5 minutes, on the last prompt and reply (a few thousand tokens). Rename suggestions ride on the same call. Plan review: up to 3 reviewer subagent runs per plan, spec or design file, each one reading the plan, the project's CLAUDE.md, the code the plan depends on and the skills it uses, plus Claude's own work to fix the findings. Code review: up to 3 reviews of the diff per finished change, plus the fixes. It is the largest cost on a big diff. Turn **Fresh recaps**, **Plan review** and **Code review** off and herd costs almost nothing: only the one-line description of its `plan-review` skill, which Claude reads in every session. The note for an `@session` in a prompt adds a few lines to what Claude reads in that turn.

**I use Terminal.app / tmux / VS Code / an older Ghostty.**
The panel, the recaps, the meters and the dog all work. Clicking a row shows a toast instead of jumping, and a finished turn never counts as unseen. Ghostty needs 1.4 or newer: 1.3 has AppleScript, but does not tell a script which tty a tab has. Pull requests for other terminals are very welcome.

**macOS asks whether Claude Code may control iTerm2 (or Ghostty).**
That's the AppleScript behind the jump and the "seen" check. Allow it to get both; deny it (or set `macos-applescript = false` in Ghostty) and everything else keeps working.

**Why a border collie?**
It's the dog whose whole job is watching a flock and fetching the one that wandered off. It seemed qualified.

## Develop

```bash
claude --plugin-dir .            # run a session with your working copy
claude plugin test .             # run the tests
claude plugin validate .         # what the engine will load, and what it would refuse
```

Before you open a pull request, run the done loop in [`CLAUDE.md`](CLAUDE.md): review until clean, test end to end, test the UI in Chrome, check the ask.

The dog's frames are plain text in [`hooks/collie.ts`](hooks/collie.ts): one letter per pixel, two pixel rows per terminal row. The @ mentions are in [`hooks/mentions.ts`](hooks/mentions.ts), the code review loop is in [`hooks/codereview.ts`](hooks/codereview.ts), the check for files a shell command wrote is in [`hooks/shellwrites.ts`](hooks/shellwrites.ts), and the plan checklist is in [`skills/plan-review/SKILL.md`](skills/plan-review/SKILL.md). Everything else lives in [`hooks/register.tsx`](hooks/register.tsx).

## Contributors

- [Omer Aharonian](https://github.com/omeraha): Ghostty support ([#1](https://github.com/ZobelOmry/claude-session-herd/pull/1))

## License

[MIT](LICENSE). Take the dog, it likes new places.

---

<div align="center"><sub>Made for people who open one more session than they can keep track of.</sub></div>
