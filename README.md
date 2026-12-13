<div align="center">

<img src="assets/logo.png" width="120" alt="A pixel border collie, ears up, barking">

# herd

**A pixel border collie that herds your Claude Code sessions.**<br>
It barks when one needs you, so none of them sit there waiting while you're three tabs away.

[![Claude Code plugin](https://img.shields.io/badge/Claude%20Code-plugin-d77757)](https://docs.anthropic.com/en/docs/claude-code)
![macOS + iTerm2](https://img.shields.io/badge/jump%20to%20tab-macOS%20%2B%20iTerm2-555)
[![MIT license](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[Install](#install) · [What it does](#what-it-does) · [Commands](#commands) · [Settings](#settings) · [How it works](#how-it-works) · [FAQ](#faq)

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

> **Works best on macOS with iTerm2.** The list, recaps, meters and the dog work in any terminal. Jumping to a tab and knowing whether you've seen a reply use iTerm2's AppleScript, so they are iTerm2-only.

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

Click any row and its iTerm2 tab jumps to the front, window and all.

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

When Claude writes a plan, spec or design file (a `plans/` or `specs/` folder, `design.md`, `auth-plan.md`, a plan-mode plan), herd tells it, once per file for each writer (the main agent and each subagent), not to review the plan itself. Claude starts a fresh reviewer subagent with no memory of the conversation, the way a code review does, so the review is not biased by how the plan came about. herd writes the reviewer's prompt itself, with the file's full path and the project folder, and Claude sends it word for word. The reviewer checks the plan against every relevant skill and reports findings; Claude fixes them and starts a new reviewer, for at most 3 rounds, then records the rounds, the skills used, the fixes and any rejected findings in a "Review" section. A Claude that cannot start a subagent (for example, a subagent without the Agent tool) reviews the plan itself and writes that the review was not independent. The note is one only Claude reads. herd makes no model call of its own; each review round is one subagent run in your session.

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
- **"Have you seen it?"** is one `osascript` call that asks iTerm2 whether that tab is in front. It only runs while a reply is waiting. If macOS denies the permission, herd assumes you've seen it rather than nagging you about every turn.
- **The jump** is another `osascript` call that selects the tab by its iTerm2 session id. Only a validated id goes into it.
- **Mentions** use Claude Code's own session list (the `ListAgents` tool: read at most once every 20 seconds while you type, and again at send time if you name a session opened in the last few seconds) and its own message delivery, the one `SendMessage` uses. herd adds no channel of its own.
- **Nothing leaves your machine** except the optional Haiku recap and the plan reviewer runs, which go through Claude Code's own API client like any other request, and a message you @ to a cloud or Remote Control session, which Claude Code delivers through its own servers.

## FAQ

**Does it cost tokens?**
Two things cost tokens. The fresh recaps: one small Haiku call per session, at most every 5 minutes, on the last prompt and reply (a few thousand tokens). Rename suggestions ride on the same call. Plan review: up to 3 reviewer subagent runs per plan, spec or design file, each one reading the plan, the project's CLAUDE.md, the code the plan depends on and the skills it uses, plus Claude's own work to fix the findings. Turn **Fresh recaps** and **Plan review** off and herd costs nothing. The note for an `@session` in a prompt adds a few lines to what Claude reads in that turn.

**I use Terminal.app / Ghostty / tmux / VS Code.**
The panel, the recaps, the meters and the dog all work. Clicking a row shows a toast instead of jumping, and a finished turn never counts as unseen. Pull requests for other terminals are very welcome.

**macOS asks whether Claude Code may control iTerm2.**
That's the AppleScript behind the jump and the "seen" check. Allow it to get both; deny it and everything else keeps working.

**Why a border collie?**
It's the dog whose whole job is watching a flock and fetching the one that wandered off. It seemed qualified.

## Develop

```bash
claude --plugin-dir .            # run a session with your working copy
claude plugin test .             # run the tests
claude plugin validate .         # what the engine will load, and what it would refuse
```

Before you open a pull request, run the done loop in [`CLAUDE.md`](CLAUDE.md): review until clean, test end to end, test the UI in Chrome, check the ask.

The dog's frames are plain text in [`hooks/collie.ts`](hooks/collie.ts): one letter per pixel, two pixel rows per terminal row. Everything else lives in [`hooks/register.tsx`](hooks/register.tsx).

## License

[MIT](LICENSE). Take the dog, it likes new places.

---

<div align="center"><sub>Made for people who open one more session than they can keep track of.</sub></div>
