# Authoring curriculum

Curriculum is data. Nothing in this directory is code, and no lesson text lives in a UI component. The learning engine renders whatever these files describe, so adding a concept, a phase or a whole new subject never requires touching the application.

Every file is checked by `npm run curriculum:validate` (schema in [`packages/curriculum-schema/src/schema.ts`](../packages/curriculum-schema/src/schema.ts), scenes in [`packages/visualization-engine/src/schema.ts`](../packages/visualization-engine/src/schema.ts)). A build with validation errors fails.

## Layout

```
curricula/
  catalog.yaml                               domains → groups → subjects (active | planned)
  programming-languages/java/
    roadmap.yaml                             title, outcomes, ordered list of phase directories
    references/
      roadmap-topics.yaml                    coverage baseline: the 15-phase roadmap (ids r01.* … r15.*)
      notes-topics.yaml                      coverage baseline: reference notes inventory (ids n01.* … n22.*)
    phases/
      03-object-oriented-programming/
        phase.yaml                           phase title, outcomes, modules → ordered concept ids
        concepts/
          constructors.yaml                  one concept per file; file name = concept id
```

Two complete lessons to imitate:

- [`compile-and-run.yaml`](programming-languages/java/phases/01-java-foundations/concepts/compile-and-run.yaml) — interactive, `flow` scenes
- [`arraylist.yaml`](programming-languages/java/phases/07-collections-generics/concepts/arraylist.yaml) — interactive, `cells` scenes plus a playground

## phase.yaml

```yaml
id: 03-object-oriented-programming      # must equal the directory name
number: 3
title: "Object-Oriented Programming"
summary: "Two or three sentences: what the learner can do after this phase that they could not do before."
outcomes:
  - "Model a small domain with classes that protect their own state."
modules:
  - id: classes-and-objects             # kebab-case, unique within the phase
    title: "Classes and objects"
    summary: "One sentence."
    concepts: [classes, objects, object-creation]   # learning order
```

Group a phase into 4–8 modules of 3–8 concepts. Order concepts so that each one needs only what came before it.

## Concept files

### Fields every concept has

| Field | Rule |
| --- | --- |
| `id` | kebab-case, equals the file name, **unique across the whole roadmap** (not just the phase). Prefer the plain name: `constructors`, `hashmap`, `try-with-resources`. |
| `title` | What a learner would search for. Sentence case. |
| `summary` | 1–2 sentences that say what the learner will see or be able to do. No "In this lesson we will…". |
| `classification` | `core` (everyone needs it) · `modern` (Java 8+ features that current professional code relies on) · `advanced` (internals, tuning, uncommon machinery) · `legacy` (kept for reading old code; say what replaced it) · `specialized` (needed in particular kinds of work only) |
| `difficulty` | `beginner` · `intermediate` · `advanced` |
| `minutes` | Honest study time including the exercise (3–120). |
| `status` | `outline` · `guide` · `interactive` — see below. |
| `objectives` | 1–6 things the learner can *do* afterwards. Start with a verb: "Explain…", "Trace…", "Choose…". |
| `prerequisites` | Concept ids that must come **earlier** in the roadmap. Keep it to real dependencies. |
| `covers` | Reference topic ids this concept accounts for. Every `r…` topic of your phase and every relevant `n…` topic must be covered by some concept. |

### Status

- **`outline`** — only the fields above. The concept is on the map; the lesson is not written. Never dress an outline up as a lesson.
- **`guide`** — a full written lesson. Requires `why`, `explain`, `examples`, `mistakes`, `bestPractices`, `interview`, `exercise`, `checkpoint`.
- **`interactive`** — a guide plus a `walkthrough` (step-through visualization) and/or a `playground`.

Choose `interactive` whenever something *moves or changes*: memory being allocated, an algorithm stepping through data, a request flowing between components, threads interleaving, a structure being modified. Choose `guide` for concepts that are mostly rules, vocabulary or judgement.

### Lesson fields

| Field | What goes in it |
| --- | --- |
| `why` | The problem this concept solves. What was painful or impossible without it? 1–2 short paragraphs. |
| `analogy` | A concrete, everyday picture that maps cleanly onto the mechanism — and say what maps to what. Skip it rather than force a weak one. |
| `explain.beginner` | Plain words, no assumed vocabulary. What it is and how you use it. |
| `explain.intermediate` | The mechanism and the rules: what actually happens, the cases, the syntax that matters. |
| `explain.advanced` | Internals, edge cases, costs, what the specification or the JDK implementation really does, production relevance. |
| `walkthrough` | See *Walkthroughs*. |
| `playground` | See *Playgrounds*. |
| `examples` | 1–5 programs. Each has `title`, `code`, `runnable`, optional `notes` (line-by-line) and `output`. |
| `useCases` | Where this shows up in real work. |
| `mistakes` | What people actually get wrong: `title`, `detail` (what happens and why), `fix`. |
| `bestPractices` | Short, specific, actionable. |
| `performance` | Costs and complexity — only when there is something true and useful to say. |
| `security` | Only where relevant (serialization, reflection, input handling, randomness, SQL, secrets…). |
| `comparison` | A table against the nearest alternative: `title`, `columns` (2–5), `rows`. Every row has exactly as many cells as there are columns; the first column header must not be empty. |
| `interview` | 2–6 questions a real interviewer asks, with tight, correct answers. |
| `exercise` | One practical task: `title`, `prompt`, `starter` (a complete program), `expectedOutput` when the output is deterministic, up to 4 `hints`. |
| `checkpoint` | 2–5 questions. `mcq` tests the idea; `predict` shows `code` and asks what it prints or does. `answer` is the 0-based index of the correct option. `explain` says why — including why the tempting wrong answer is wrong. |
| `related` | Concept ids worth reading next. |
| `references` | Primary sources, `https` only: the Java SE API docs, the JLS/JVMS, JEPs (`https://openjdk.org/jeps/NNN`), dev.java. |

Text fields accept a small Markdown subset: paragraphs separated by a blank line, bullet lines starting with `- `, `` `inline code` `` and `**bold**`. No headings, links, tables or HTML.

## Writing rules

**Write original explanations.** The reference notes are a checklist of *topics*, never a source of wording, examples or structure. Do not copy or paraphrase them.

**Teach, don't list.** A learner should finish a section knowing *why* something is the way it is. Lead with the point. Use specific, concrete language. Say what happens, in order.

**Be exact.** Every claim about Java must be true for the version stated. If you are not sure of a detail, leave it out rather than guess. Name the version when a feature arrived (`since Java 16`).

**No filler.** No "Let's dive in", "It's important to note", "In conclusion", no hype adjectives, no rhetorical questions as headings.

**Layers do different jobs.** Beginner must be understandable by someone who has never programmed beyond the earlier lessons. Advanced must contain something a working developer would learn from. The three layers should not repeat one another.

## Java rules

- **Target Java 21 and later.** Code must compile and behave identically on Java 21 and Java 25. Do not use preview features in runnable code.
- **Runnable programs** are one file with `public class Main` and `public static void main(String[] args)`. Extra classes, interfaces, records and enums go in the same file as non-public top-level types (or nested static types). Set `runnable: true`.
- **Fragments** that are not complete programs (or that deliberately do not compile) set `runnable: false` and have no `output`.
- **`output` must be exactly what the program prints** — trace it by hand. Avoid anything non-deterministic in runnable examples with an `output`: hash codes and default `toString()` of objects, `HashMap`/`HashSet` iteration order of non-trivial keys, timing, thread interleaving, the current date, random numbers, memory addresses. When the behaviour itself is non-deterministic (threads), leave `output` out and say so in a note.
- Programs must finish in well under a second, read nothing from the network or file system unless the lesson is about files (then use a temp file created by the program), and never call `System.exit` casually.
- Four-space indentation, standard Java naming, no wildcard imports, no unused code.
- **Version facts** you can rely on: `var` (10), `HttpClient` (11), switch expressions (14), text blocks (15), records and pattern matching for `instanceof` (16), sealed classes (17), virtual threads, record patterns, pattern matching for `switch` and sequenced collections (21), unnamed variables `_` and the Foreign Function & Memory API (22), Markdown documentation comments (23), stream gatherers and the class-file API (24), scoped values, module import declarations, compact source files with instance `main`, and flexible constructor bodies (25). **Preview or not final** as of Java 25/26: structured concurrency, primitive types in patterns, stable values / lazy constants. **Withdrawn:** string templates. **Removed or disabled:** the Security Manager (permanently disabled in 24), `finalize()` (deprecated for removal since 18), `Thread.stop/suspend/resume` (throw `UnsupportedOperationException`), biased locking, the Applet API. Teach a preview feature only as a preview, clearly labelled, in a non-runnable fragment.
- **Legacy topics stay in.** `Vector`, `Hashtable`, `Enumeration`, `StringTokenizer`, `finalize`, green threads, `ThreadGroup`, `java.util.Date`… are classified `legacy`: explain what they were for, why they fell out of use and what to use now.

## Walkthroughs

A walkthrough is an ordered list of 3–16 **steps**. Each step is one idea: a title, one short paragraph, and the picture at that moment. The learner presses Next; the stage animates from the previous scene to this one.

```yaml
walkthrough:
  title: "Inside the backing array"
  intro: "Optional sentence shown above the stage."
  code: |                      # optional; shown beside the stage
    int a = 10;
    int b = a;
  steps:
    - title: "Short, concrete"                 # ≤ 50 characters
      body: "One short paragraph. What just happened and why it matters."
      lines: [1]                               # 1-based lines of `code` to highlight
      output: "everything printed so far"      # cumulative, not just this step
      callout: { kind: insight, text: "The one thing to remember." }   # insight | tip | warn
      metrics:                                 # up to 5 small labelled values
        - { label: "size", value: "1", tone: green }
      scene: { ... }                           # omit to keep the previous scene
```

Rules that make walkthroughs work:

- **The first step must have a scene.** Later steps may omit it to keep the picture still while the text moves on.
- **Keep ids stable between steps.** The stage animates an element from one step to the next *only if it has the same id*. Repeat the whole scene each step and change only `state`, values and what was added or removed.
- **One change per step.** If three things change, the learner sees none of them.
- **Use `state` to direct the eye:** the thing happening now is `active`/`new`/`changed`; finished things are `done`; irrelevant things are `dim`.
- `output` is cumulative: step 5 shows everything printed by steps 1–5.
- Do not narrate the UI ("click Next"). Do not restate the title in the body.

### Scene kinds

**`flow`** — boxes and arrows on a grid: pipelines, architectures, state machines, call chains, request paths.

```yaml
scene:
  kind: flow
  nodes:                                  # ≤ 24; col 0–5 and row 0–3 fit comfortably
    - { id: src, label: "Main.java", sub: "source code", col: 0, row: 1, tone: blue, state: active }
    - { id: javac, label: "javac", col: 1, row: 1 }
  edges:
    - { from: src, to: javac, label: "reads", state: flow }   # idle | active | flow | done | error
  groups:
    - { label: "JVM", nodes: [loader, verify], tone: violet } # a labelled box around nodes
```

Node `state`: `idle` · `active` · `done` · `dim` · `error`. `flow` on an edge draws moving dashes: "something is travelling here now". Labels ≤ 18 characters, `sub` ≤ 22. Lay out left→right or top→bottom; avoid edges that would cross a node. Half positions (`col: 1.5`) are allowed.

**`memory`** — the call stack on the left, heap objects on the right, references drawn as arrows.

```yaml
scene:
  kind: memory
  stack:                                   # bottom of the stack first; ≤ 5 frames, ≤ 8 vars each
    - frame: "main()"
      vars:
        - { name: age, type: int, value: "30" }
        - { name: p, type: Person, ref: p1, state: new }     # value OR ref, never both
    - frame: "rename(person)"
      state: active
      vars:
        - { name: person, type: Person, ref: p1 }
  heap:                                    # ≤ 8 objects
    - id: p1
      type: Person
      state: changed
      fields:
        - { name: name, ref: s1 }
        - { name: age, value: "30" }
    - { id: s1, type: String, value: "\"Asha\"", region: pool }   # region: heap | pool | static
    - { id: arr, type: "int[]", cells: ["3", "1", "4"] }          # arrays use cells
```

Slot `state`: `idle` · `new` · `changed` · `active` · `dim`. Object `state` adds `garbage` (unreachable). A `null` reference is `value: "null"`. String literals belong in `region: pool`; class-level (static) storage in `region: static`.

**`cells`** — one or more rows of indexed cells: arrays, lists, strings, queues, sorting, searching, loops over data.

```yaml
scene:
  kind: cells
  rows:                                    # ≤ 4 rows, ≤ 24 cells each
    - label: "elementData"
      cells: ["Asha", { v: "Ben", state: new }, { v: "", state: empty }]
      pointers: [{ at: 2, label: "size" }]     # a labelled marker under an index (may equal the length)
      caption: "optional note under the row"
      indices: true                            # default true
      linked: false                            # true draws arrows between cells (linked lists)
      dim: false
```

Cell `state`: `empty` · `filled` (default for a non-empty string) · `active` · `new` · `moved` · `removed` · `compare` · `found` · `dim`. A cell may carry `sub` (small text under the value).

**`buckets`** — a hash table: an array of buckets, each holding a chain of entries.

```yaml
scene:
  kind: buckets
  caption: "index = hash & (capacity - 1)"
  buckets:                                 # one per slot, in index order; ≤ 32
    - { entries: [] }
    - { state: active, entries: [{ k: "apple", v: "3", state: new }, { k: "melon", v: "1" }] }
```

**`lanes`** — threads side by side, the memory they share and who holds the lock.

```yaml
scene:
  kind: lanes
  lanes:                                   # ≤ 6
    - { id: t1, label: "Thread-1", state: running, note: "reads count (0)", locals: [{ name: tmp, value: "0" }] }
    - { id: t2, label: "Thread-2", state: blocked, note: "waiting for the lock" }
  shared:
    - { name: count, type: int, value: "0", state: changed }
  lock: { label: "monitor of counter", owner: t1, waiting: [t2] }
```

Lane `state`: `new` · `runnable` · `running` · `blocked` · `waiting` · `timed-waiting` · `terminated`.

Tones everywhere: `neutral` · `blue` · `cyan` · `green` · `amber` · `rose` · `violet`. Use tone for *meaning* and keep it consistent within a lesson (for example amber = work in progress, green = success, rose = error).

## Playgrounds

A playground embeds one of the engine's simulators so the learner can drive the structure themselves.

| `simulator` | What the learner does | `config` |
| --- | --- | --- |
| `dynamic-array` | Adds, inserts and removes; watches capacity grow and elements shift. | `initialCapacity` (number), `growth` (`"1.5x"` or `"2x"`), `label` |
| `hash-table` | Puts, gets and removes keys; watches hashing, collisions and resizing. | `capacity` (power of two), `loadFactor` (number) |
| `thread-race` | Steps two threads through `count++` in any order; can switch a lock on. | none |

```yaml
playground:
  simulator: hash-table
  title: "Try it: put keys into buckets"
  intro: "One or two sentences telling the learner what to try and what to look for."
  config: { capacity: 8, loadFactor: 0.75 }
```

Simulators are language-neutral: the same `dynamic-array` explains Java's `ArrayList`, Python's `list` or C++'s `vector` with a different `config`.

## Coverage and traceability

`references/*-topics.yaml` lists every topic the curriculum has to account for. A concept claims topics with `covers:`. The validator warns about any topic no concept covers, and `npm run curriculum:report` writes the coverage report under `docs/`.

- One concept may cover several topics; one topic may be covered by several concepts.
- If a reference topic does not deserve its own concept (a list of review questions, a trivial sub-point), cover it from the concept where it naturally belongs.
- If the references reveal a topic the roadmap forgot, add a concept for it.

## Running your programs for real

Never publish an `output` you have only traced by hand. With the local stack running (`docker compose -f infrastructure/docker/docker-compose.yml up -d`), every runnable example and exercise starter can be executed on a real JVM and compared with what the lesson claims:

```
npm run curriculum:verify-examples -- --concept linkedlist,treemap    # just these lessons
npm run curriculum:verify-examples -- --phase 07                      # a whole phase
```

It fails on any example whose real output differs from its `output`, and on any runnable example that does not compile. An exercise starter that does not compile is reported but allowed, for "fix the broken program" exercises.

Programs run in the sandbox, so write for its limits:

| Limit | Value | What it means for a lesson |
| --- | --- | --- |
| Run time | 10 s (compile 30 s) | Keep examples well under a second. Never `sleep` for long; end waits with `join`, a latch or `interrupt`. |
| Memory | 512 MB container, smaller heap | Do not allocate large arrays to make a point. Do not print heap sizes or `Runtime` memory numbers as `output`. |
| CPUs | 1 | Parallel code is correct but not faster. Never claim or print a speed-up. |
| Processes and threads | 128 | Stay below about 50 platform threads. Virtual threads are fine. |
| Network | none (loopback only) | No external hosts. A client and server in one program over `localhost` works. An example that needs the internet is a non-runnable fragment. |
| File system | read-only except the working directory and `/tmp` | Create files with relative paths or `Files.createTempFile`, and delete what you create. |
| Output | 128 KB per stream | Do not print in large loops. |
| JVM | Java 25, launched with the serial collector | Do not put collector names, GC log lines, default flag values or thread ids in an `output`. |

Anything that depends on timing, thread interleaving, hash codes, the current date, random numbers or the machine has no `output`; say so in a note.

## Checking your work

```
npm run curriculum:validate                      # everything
npm run curriculum:validate -- --phase 03        # issues in one phase only
npm run curriculum:validate -- --phase 03 --errors-only
```

Errors must be fixed. Warnings about uncovered reference topics in your phase must be resolved too, either by covering them or by raising why they do not belong.
