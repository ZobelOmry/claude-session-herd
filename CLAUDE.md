# CLAUDE.md

herd is a Claude Code plugin ("mod"): a side pane that lists every running Claude Code session, with a pixel border collie, recaps, "needs you" states, meters and rename suggestions.

## Rule: README and CLAUDE.md move with the code

**Every change to the mod updates `README.md` and this file in the same commit.** A user-facing change (a feature, command, setting, state, label, default, limit, cost, supported terminal) goes into the README section that describes it, and its screenshots or GIF are re-rendered when what they show changed. An internal change (a file, an invariant, a test command) goes in here. Before committing, read both files against the diff: a sentence the code no longer makes true is a bug.

## Rule: every push to `main` is a release with a new version

**Raise `version` in `.claude-plugin/plugin.json` in every push that changes what a user gets** (hooks, skills, options, manifest): patch for a fix, minor for a feature. `claude plugin update` compares only that number: with the same number it says "already at the latest version" and keeps the old code (0.1.0 was never raised from October to December 2026, so no install got an update). README, tests and `assets/` alone need no new version. Each new version gets its lines in the README's "What's new", and an outside contributor a line under "Contributors".

## Files

- `hooks/register.tsx` — everything: snapshots, pane, band, recaps, renames, plan review (`isPlanFile`, `absolutePath`, `reviewerPrompt`, `planReviewNote`, `withPlanReview`, `PLAN_REVIEW_ROUNDS`, `PROMPT_START`, `PROMPT_END`), commands.
- `hooks/mentions.ts` — @ mentions of other sessions: parsing `ListAgents`, matching, and the bodies of the `prompt.autocomplete` and `prompt.submit` hooks, which `register.tsx` calls (the engine takes one unmatched hook per event per plugin, so mentions add no `session.start` or `prompt.submit` hook of their own).
- `hooks/codereview.ts` — the code review loop: what counts as code, as a review and as "ready", the note (`codeReviewNote`, `CODE_REVIEW_ROUNDS`) and the gate (`codeReviewGate`). `register.tsx` holds the hooks that feed it.
- `hooks/shellwrites.ts` — which files a Bash command wrote (`shellPaths`, `filesBefore`, `filesChanged`), for both review loops.
- `skills/plan-review/SKILL.md` — the base checklist for plan reviews, called `herd:plan-review`. `reviewerPrompt` names it, so rename both together.
- `hooks/collie.ts` — the dog's frames: one letter per pixel, two pixel rows per terminal row, one frame per 500 ms.
- `types/index.d.ts` — the `$.state` contract; every new atom is declared here.
- `.claude-plugin/plugin.json` — name `herd`, `userConfig` options (`recaps`, `renames`, `planReview`, `codeReview`, `mentions`); `marketplace.json` makes `/plugin install herd --marketplace ZobelOmry/claude-session-herd` work.
- `assets/` — README images, rendered with made-up demo sessions (never a capture of real session titles). `review-gate.png` is an illustration from an image model, not a render of the stage.
- `assets/stage/stage.html?scene=hero|gif|moods|widths|recap|logo` — the page the images are rendered from (headless Chrome `--screenshot --force-device-scale-factor=2`; the GIF is `&frame=N` frames joined with ffmpeg). Its `sprites.js` is a hand copy of the dog: when `hooks/collie.ts` changes, update it too.

## Invariants

- Sessions talk only through `~/.claude/herd/sessions/<id>.json`, written every 3 s; 15 s without a write drops a session.
- "Needs you" = `waiting` (permission dialog) or `unseen` (a finished turn whose iTerm2 or Ghostty tab was not in front). Ask "does it need you?" with `needsYou()`; compare with `'waiting'` only for permission-specific text (the row detail, the toast).
- `osascript` fails open: a non-zero exit or neither iTerm2 nor Ghostty means "you have seen it". It never runs inside a hook the turn waits on.
- A tab is found by `itermId` (from `ITERM_SESSION_ID`) or, in Ghostty, by `ghosttyTty`: Ghostty's AppleScript ids are not in the env (`GHOSTTY_SURFACE_ID` is a different id), so `ownGhosttyTty()` walks up from herd's parent with `ps` to Claude Code's tty, once per load (a `ps` that fails is retried), only when `TERM_PROGRAM=ghostty`. A Ghostty tty wins over an inherited `ITERM_SESSION_ID`. A tty no Ghostty terminal has, or Ghostty not running, counts as seen. Both values pass a validator (`itermGuid()`, `ghosttyTty()`) before they reach a script.
- One Haiku call per turn at most, once per 5 min per session, never two in flight; it returns the recap and the rename name together. `recaps: false` means no Haiku call at all (plan review is a separate option).
- A suggested name passes `cleanName()` before it reaches `/rename`; the rename fallback never writes into the prompt box.
- A name set with `/rename` (`customTitle`) wins over Claude Code's `aiTitle`.
- Mentions act only on a prompt the person typed (`origin.kind` `composer`, or `bridge` from the phone; not `isMeta`, not a slash command): a peer's, a schedule's, a plugin's or a `claude -p` (`sdk`) prompt is never relayed or annotated. A `bridge` prompt never refills the terminal box; its failure and typo reasons carry the message text instead. The session list is `ListAgents`' text, cached 20 s, a failed read included (it keeps the last good peers), with one read in flight at a time; at submit an unknown handle re-reads a list older than 5 s. A handle ends at the end, a space, `,:;!?)` or a closing `.`, so `@docs/x`, `@a.ts`, `@a-b.md` stay file mentions. After leading handles only spaces, `,:;` and a spaced dash are cut, so a message that starts with `.env` or `-v` stays whole. Handles match in any case, but a capitalised `@Word` that is no session ends the leading handles and starts the message (`@backend @Injectable breaks` sends `@Injectable breaks`); only an unknown lowercase handle counts as a typo. The ListAgents read gives up after 2 s and uses the last list; a late answer still lands in the cache. A prompt is a direct message only when its leading handles are ALL sessions and it has no attachment; if some are and some are not, nothing is sent and the drop names the unknown handles; if none are, it is a normal prompt with the note. A sent message's only confirmation is the drop reason (no toast); then each send runs (a throw counts as a failed send) and the prompt is dropped, no turn here and no `lastPrompt`. A failed send, or a mention with no message, refills the box 100 ms later with only the failed handles, and only while the box is empty or still holds the dropped prompt; else a toast holds the text. A handle anywhere else adds one context note with each session's SendMessage address. The generic `tool.call` hook passes `ListAgents` straight through, so a listing never clears "needs you". No model call.
- Plan review is a reminder, never a block: `isPlanFile(path)` decides by the file name and its own folder alone (for Bash also: not a `.txt`, which is command output), the `Write` / `Edit` / `Bash` hooks append `planReviewNote(path, project)` to the result's `context` once per absolute file path and writer (main agent or subagent) per module load, and a denied or failed write gets none. It makes no model call and keeps the context other hooks attached.
- The note sends the plan to a fresh `general-purpose` reviewer subagent, never a `fork`, with `reviewerPrompt(path, project)` word for word, between the `PROMPT_START` / `PROMPT_END` marker lines, with `path` made absolute against `$.session.cwd()` (`~` against `HOME`) and the session folder named as the project (the reviewer does not share the folder, and a plan-mode plan lives outside the project): herd writes the whole prompt, so the plan's writer adds none of its own context. At most `PLAN_REVIEW_ROUNDS` (3) rounds. A writer with no Agent tool reviews by itself and says so.
- The code review gate (`codeReviewGate`) lives in the module: an edit by the main agent or a subagent sets `isUnreviewed`; a review that starts (`skill.prompt` of a review skill, or an `Agent` call for a code review) clears it and counts a round; an `Agent` call that failed puts both back. The `classic.Stop` hook blocks only when the last message `saysReady()`, the flag is set and fewer than `CODE_REVIEW_ROUNDS` rounds ran, once per change: the next stop always passes and closes the change, and so does a stop with no edit open; a stop while a subagent still runs (`background_tasks`) changes nothing, so a background reviewer keeps its rounds. So herd can never hold a session in a loop. The note carries the loop and names the rounds that already ran. It keeps the block reason of the hooks beneath and fails open. `session.end` (a `/clear`) resets it; a module reload does too.
- Both review loops watch `Bash` too, because Claude writes many files with `cat >`, `sed -i` or a script (in a live `claude -p` test, all of them). `filesBefore` stats every file-like word of the command, `filesChanged` stats them again after it: a new, changed, moved or deleted file counts. Never replace it by a pattern for redirects. At most 200 words in at most 10 folders, those outside heredocs first; a file the command does not name is not seen.
- herd's own plan reviewer never counts as a code review (`isReviewAgent` reads the start of `reviewerPrompt`).
- herd bundles only its own skill. It names other plugins' skills in the README as optional, and never lists them as `dependencies`: a person who wants only the panel must not get them.

## Done loop: every change, before saying done

Do all five steps, in order, without being asked. A fix in any step restarts the loop at step 1.

1. **Review until clean.** Review the full diff (the `code-review` skill or a reviewer subagent): bugs, missed paths, UX paths no test covers, README / CLAUDE.md drift. Fix every real finding, then review again. Stop only when a review finds nothing.
2. **Test end to end.**
   ```bash
   claude plugin test .        # all tests
   claude plugin validate .    # manifest, marketplace, hooks module
   npx -y -p typescript tsc -p .
   ```
   Then a real run: `claude -p "…" --debug-file debug.log` from a scratch folder, and read the `herd` lines and the session's snapshot. Exercise the error paths too (neither iTerm2 nor Ghostty, `recaps: false`, a refused `/rename`).
3. **Test the UI in Chrome.** Use Claude in Chrome (the `claude-in-chrome` tools) on every UI surface the change touches. Take screenshots and read the console:
   - The README as GitHub renders it (the pushed branch; before the push, `assets/stage/stage.html?scene=hero`): images, GIF, links, layout at phone and desktop widths.
   - The `assets/` renders at full size, and `assets/stage/stage.html?scene=widths`.

   Chrome cannot show a terminal. So also see every pane, band or toast change in a live iTerm2 (or Ghostty, for a Ghostty change) session at a wide (≥ 62), a medium (~44) and a narrow (≤ 34) pane width.
4. **Check the ask.** Re-read the owner's request, item by item, and mark each one done (with the evidence) or not done (with the reason). An item the diff does not cover is not done.
5. **Summarize what is ready to ship.** When steps 1–4 are finished, end the final message with this summary, TL;DR style, in this order. A step that could not run, or an ask item not done, goes under Risks / open items with the reason, and then the TL;DR says the change is not ready to ship and names it:
   - **TL;DR:** one or two sentences: what the change does for the user.
   - **What changed:** a short list of the user-facing changes (features, commands, settings, defaults, costs), then the internal ones (files, invariants, tests). Name the README and CLAUDE.md sections updated.
   - **Verified:** steps 1–3, one line each with its evidence (the commands run and their output, the screenshots and console read, the iTerm2 widths seen): review rounds and findings fixed, test and validate results, Chrome and iTerm2 checks. A step that did not run gets its line too: "not run, see Risks". Then step 4, one line per ask item: done + evidence, or not done + reason.
   - **Risks / open items:** what was not tested (and why), known gaps, follow-ups.
   - **Next steps:** a numbered list of the actions to take, in order, with who does each (Claude / the owner). Examples: approve the push to `main`, run `/plugin update herd`, restart sessions to load the new hooks, check a behavior after a stated time.

Push to `main` only with the owner's go-ahead, every push.
