# Interaction specification

How each interactive element behaves. Animation timing lives in [animation-specification.md](animation-specification.md).

## Walkthrough

| Input | Result |
| --- | --- |
| **Next** / `→` | Advance one step. On the last step the button becomes **Replay**. |
| **Previous** / `←` | Go back one step. Disabled on the first. |
| **Play** / `Space` | Advance automatically. Each step stays for 2.6 s plus time proportional to the length of its text, divided by the speed. Stops on the last step. |
| Any manual navigation | Pauses autoplay: the learner has taken control. |
| Timeline dot | Jump to that step. Each dot names its step. |
| **Speed** | Cycles 0.5×, 1×, 1.5×, 2×. |
| `Home` | Back to the first step. |

Keys apply while focus is inside the walkthrough and never while typing in a field. Stepping updates the stage, the metric chips, the highlighted code lines, the output so far and the explanation together; nothing updates alone. Reaching the last step marks the visualization as done.

## Playgrounds

Each action returns the frames that explain it, played in sequence with a caption under the stage. A new action interrupts the current playback instead of queueing behind it, so the controls never lock.

- **Dynamic array:** add, add at index, remove at index, get, reset. Values are optional; a sample is used when the field is empty. The playground stops at 24 slots and says so.
- **Hash table:** put, get, remove, reset. Shows the hash, the bucket, each comparison, collisions and resizing.
- **Thread race:** step either thread; a blocked or finished thread's button is disabled and says why; a "synchronized" switch restarts with a lock.

## Explanation depth

Three tabs — Beginner, Intermediate, Advanced. The choice is remembered and applies to every lesson. Arrow keys move between tabs.

## Checkpoint

Choosing an option reveals at once whether it was right, marks the correct answer, and shows the explanation; the question then locks. When every question is answered the score appears. 80% passes. **Try again** clears the answers.

## Exercise and the lab

**Open in Coding Lab** carries the files, the expected output and the prompt to the lab and remembers where it came from. In the lab:

- `Ctrl/⌘ Enter` or **Run** sends the files. While a run is in flight the button is disabled and says "Running…".
- A result shows status, compile and run time, exit code, output, errors, and whether output was cut.
- If an expected output exists, the result is compared ignoring trailing whitespace. A match on an exercise records it as practised.
- Files: tabs to switch, **+ file** to add (validated name), × to delete (never the last one). The workspace is saved in the browser after a short pause in typing.
- **Runtime offline** is a first-class state: editing still works, Run is disabled, and the page says why. There is no local fallback, by design.
- Rejections (rate limited, busy, too large) show the reason and, where known, when to retry.

## Progress

| Event | Effect |
| --- | --- |
| Opening a lesson | Started; becomes the resume target |
| Moving through steps | In progress; reaching the end completes the visualization |
| Exercise output matches | Practised |
| Checkpoint ≥ 80% | Checkpoint passed |
| All that the lesson offers | Mastered; first revision due in 1 day |
| Revision due | Shown in the lesson list and beside the roadmap; re-taking the checkpoint reschedules it |

Bookmarks toggle from the status card. Notes save when the field loses focus. Erasing progress asks for confirmation.

## Search

`Ctrl/⌘ K` or `/` opens the palette. The index loads on first open. Typing filters by title first, then summary and phase; with an empty query it lists interactive lessons. `↑` `↓` move, `Enter` opens, `Esc` closes.

## Navigation and layout

- The lesson list collapses to a rail on desktop (remembered) and opens as a drawer on small screens.
- The catalog filters as you type and by availability; planned subjects are not links.
- The theme toggle applies immediately and is remembered; a saved theme is applied before first paint.

## Feedback rules

- Every control has hover, focus-visible, active and disabled states.
- Nothing that takes longer than about 100 ms happens without a visible state.
- Errors say what happened and what to do next, in the interface's own voice, and never blame the learner.
