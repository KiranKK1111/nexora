# System architecture

What Nexora is made of, why it is shaped this way, and where the parts that do not exist yet will go.

## Shape

A **static site** plus **one small service**.

- The site is pre-rendered at build time from curriculum files. No server renders pages, no database sits on the reading path.
- The service (the sandbox gateway) exists because running code needs a server. It has its own security and resource boundary and nothing else depends on it: if it is down, every lesson still works and the lab says so.

This is deliberately not a set of microservices. The master brief asks for a modular monolith unless operations justify more; the only thing that justifies a separate deployable today is code execution.

```
curricula/ (YAML)  ──build──►  apps/web (static files)  ──►  nginx / CDN  ──►  browser
                                                                                 │ progress in localStorage
                                                                                 ▼
                                                    apps/sandbox-gateway  ──►  isolated Job per run
```

## Repository

| Path | Responsibility | Depends on |
| --- | --- | --- |
| `curricula/` | All teaching content, as data. Catalog, roadmaps, phases, concepts, reference-topic baselines. | nothing |
| `packages/curriculum-schema` | The curriculum contract (Zod), the loader, the validator, the coverage report, the CLI. | visualization-engine (scene schema) |
| `packages/visualization-engine` | Scene model, step player, layouts, simulators (framework-free core); React renderers and styles. | Zod; React for the `./react` entry only |
| `packages/runtime-contracts` | Execution request/result/error schemas and the runtime-adapter contract, shared by lab and gateway. | Zod |
| `apps/web` | The site: shell, catalog, lesson engine, progress, lab client. | the three packages |
| `apps/sandbox-gateway` | HTTP API, limits, runners (Docker, Kubernetes, disabled), supervisor protocol, audit log. | runtime-contracts |
| `infrastructure/` | Dockerfiles, nginx, Kubernetes manifests, k3s examples. | — |

Packages are consumed as TypeScript source; there is no package build step.

Inside `apps/web/src`, code is grouped by feature (`features/lesson`, `features/lab`, `features/progress`, `features/catalog`, `features/shell`), with `lib/` for the few cross-cutting pieces. Features import from packages and `lib`, not from each other, with two intended exceptions: the lesson hands code to the lab through `features/lab/handoff`, and both write progress through `features/progress`.

## Domains

The brief names seventeen domains. Where each one lives now:

| Domain | State | Where |
| --- | --- | --- |
| Subject catalog | Built | `curricula/catalog.yaml`, `features/catalog` |
| Roadmap and curriculum management | Built (files + validator) | `curricula/`, `curriculum-schema` |
| Concept content engine, lesson delivery | Built | `features/lesson` |
| Animation and visualization engine | Built | `visualization-engine` |
| Assessment | Built: checkpoints (idea and predict-the-output) and output-checked exercises | `features/lesson`, `features/lab` |
| Coding laboratory, runtime adapters | Built to level 1; unverified against a real runtime | `features/lab`, `sandbox-gateway`, `runtime-contracts` |
| Learning progress, revision scheduling, bookmarks, notes | Built, stored in the browser | `features/progress` |
| Search | Built: static index, in-browser matching | `features/shell/SearchPalette`, `/data/search-index.json` |
| Identity, user profile | Not built | planned API |
| Project workspace | Not built | planned (sandbox levels 2–4) |
| Analytics, notifications | Not built | planned API |
| Administration and content management | Not built as a UI: content is reviewed and versioned in Git, validated in CI | — |

## Content model

```
Catalog → Domain → Group → Subject ──(active)──► Roadmap → Phase → Module → Concept
                                                                              ├ explanation at three depths
                                                                              ├ walkthrough: Step[] each with a Scene
                                                                              ├ playground: a Simulator + config
                                                                              ├ examples, mistakes, exercise, checkpoint …
                                                                              └ covers: ReferenceTopic[]
```

Rules that keep it extensible:

- **A subject is a directory.** Adding Python means a roadmap directory and a catalog line. The routes (`/learn/[subject]/[phase]/[concept]`), the engine and the lab read whatever exists.
- **Scenes are data, not components.** A lesson describes what the picture looks like at each step; five renderers draw every lesson. No lesson ships its own animation code.
- **Simulators are language-neutral.** `dynamic-array` explains an `ArrayList` with 1.5× growth or a C++ `vector` with 2× growth by configuration.
- **Status is explicit.** A concept is `outline`, `guide` or `interactive`. The UI never presents an outline as a lesson.
- **Coverage is checked.** Reference topics are baselines; the validator reports any topic no concept accounts for.

## Progress

Progress is a pure function of learning events (`features/progress/model.ts`):

```
visit → step → practice → checkpoint   ⇒   started → in progress → practised → assessed → mastered → (due for revision)
```

Mastery requires everything the lesson offers: stepping through the visualization, an exercise whose output matched, and a passed checkpoint (80%). Opening a page masters nothing. Revision follows a spaced schedule of 1, 3, 7, 16, 35 and 80 days.

Storage sits behind a `ProgressStore` interface. Today's implementation is `localStorage`; a synced implementation replaces it without touching components. Records are keyed by subject and concept id and are separate from curriculum files, so republishing a lesson never erases history.

## The planned API and data model

Not built. Recorded here so that the first implementation does not have to rediscover the design.

When accounts are added, one API service (modular monolith) owns identity, progress sync, notes, saved workspaces and analytics. Curriculum stays in files and in the static build; the database references concepts by id and never stores lesson content.

```sql
-- identity
users(id uuid pk, email citext unique, display_name, created_at)
sessions(id uuid pk, user_id fk, expires_at, created_at)

-- curriculum mirror: ids and versions only, synced from the build for integrity and analytics
subjects(id text pk, title)
concepts(subject_id fk, id text, phase_id text, version int, status text, primary key (subject_id, id))

-- learning state
concept_progress(user_id fk, subject_id, concept_id, visited_at, steps_seen int, walkthrough_done bool,
                 practiced_at, checkpoint_correct int, checkpoint_total int, checkpoint_passed_at,
                 mastered_at, review_stage int, review_due_at, updated_at,
                 primary key (user_id, subject_id, concept_id))
learning_events(id bigserial pk, user_id fk, subject_id, concept_id, type text, payload jsonb, at timestamptz)  -- append-only history
notes(user_id fk, subject_id, concept_id, body text, updated_at, primary key (user_id, subject_id, concept_id))
bookmarks(user_id fk, subject_id, concept_id, created_at, primary key (user_id, subject_id, concept_id))

-- lab
workspaces(id uuid pk, user_id fk, language text, origin_concept text null, files jsonb, updated_at)
executions(id uuid pk, user_id fk null, language, status, duration_ms, source_bytes int, at)  -- metadata only, never source
```

Indexes: `concept_progress(user_id, review_due_at)` for the revision queue; `learning_events(user_id, at)`. Progress rows hold a concept id, not a foreign key that cascades, so removing or renaming a concept in the curriculum never deletes a learner's history. Sync is last-write-wins per field, using the same event model the browser already applies.

## Performance budgets

Targets to hold the product to. **None has been measured in a browser profile or under load yet**; the build numbers are real.

| Metric | Budget | Current |
| --- | --- | --- |
| Largest Contentful Paint, lesson page, mid-range phone on 4G | ≤ 2.5 s | not measured |
| Interaction to Next Paint (step, tab, answer) | ≤ 200 ms | not measured |
| Cumulative Layout Shift | ≤ 0.05 | not measured |
| Walkthrough step transition | 60 fps; transform, opacity and colour only | by construction; not profiled |
| JavaScript on a lesson page | ≤ 200 KB compressed | not measured; the editor (CodeMirror) is loaded only on the lab page, on demand |
| Search index | ≤ 60 KB compressed, fetched on first use | not measured |
| Full static build | ≤ 60 s | 575 pages pre-rendered in about 24 s |
| Sandbox: queue wait / total for a small Java program | ≤ 2 s / ≤ 6 s | not measured (no runtime available) |

How the design serves them: pages are static; only interactive islands hydrate; fonts are self-hosted variable fonts; the visualization engine has no animation library and no per-frame JavaScript (CSS transitions on keyed elements); players, observers and timers are torn down on unmount; scroll effects share one `IntersectionObserver`; everything respects `prefers-reduced-motion`.

## Decisions

| Decision | Why |
| --- | --- |
| Next.js static export, not a rendering server | Read traffic is the scale problem; static files behind a CDN solve it with no moving parts. |
| YAML curriculum, validated by Zod | Authors write prose and code without escaping; the build refuses malformed lessons. |
| A hand-written visualization engine, no animation library | The reference site proves the model with none; it keeps lesson pages light and every animation declarative. |
| CodeMirror, not Monaco | A fraction of the size, loaded only in the lab. |
| A TypeScript gateway on `node:http`, not Spring Boot | Contracts are shared with the lab as source, it is testable here, and it has zero runtime dependencies beyond Zod. |
| Synchronous execution API, no job store | Keeps the gateway stateless so any replica can serve any request. |
| One Kubernetes Job per run | The strongest isolation available without extra infrastructure; the cost is start-up latency. |
| Progress in the browser first | Lets the product work with no accounts and no database, behind an interface built to be replaced. |
