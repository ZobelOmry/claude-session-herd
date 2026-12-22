---
name: plan-review
description: Base checklist to review a plan, spec or design document before anyone builds from it. Use when asked to review, check or critique a plan, spec, design, proposal or RFC file. Not for a review of code.
---

# Plan review

Review the document as the person who must build from it with no other context. Do not edit it, unless you wrote it and are fixing findings.

## Check each point

1. **Goal.** The problem, the user and the result are stated. Each part of the plan serves the goal, and no requirement is without a step.
2. **Facts.** Open the code, schema, API or document that the plan names. Files, functions, fields and commands exist and behave as the plan says. A claim you cannot confirm is a finding.
3. **Gaps.** No "TBD", no "handle errors", no step that needs knowledge the file does not give. Names and types agree between the steps.
4. **Order.** Each step has what it needs from the steps before it. Work that can break things comes with a way back.
5. **Failure paths.** Empty input, a failed call, a retry, two runs at once, old data, missing permission: the plan says what happens, where it matters.
6. **Tests.** Each behavior has a check that fails when the behavior is wrong, and the plan says how to run it. A decision based on data names its measure and its limit before the result is known.
7. **Security and data.** Secrets, personal data, untrusted input, access rights, migrations, deletes.
8. **Users.** For anything a person sees: the empty, loading, error and success states, and the wording.
9. **Size.** The simplest plan that reaches the goal. Name each part that can be left out.
10. **Release.** How it goes live, how you know that it works, how to undo it, and which docs change.

Leave out a point that does not apply.

## What counts as a finding

A finding is real when a person who follows the plan would build the wrong thing, get blocked, lose data, or ship a bug that nobody notices. Taste, wording and "could also" ideas are not findings.

For each finding give the section, the problem with its evidence (a file and line, or a quote), and the fix. Put the most severe first. If nothing is real, say that you found nothing. Do not fill the list.
