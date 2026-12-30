# Information architecture

## Hierarchy

```
Catalog
└ Domain                    Programming & Computer Science, Backend, Frontend, Data, Cloud & DevOps, AI, System Design
  └ Group                   Programming Languages
    └ Subject               Java (active) · Python, Go, … (planned)
      └ Roadmap             15 phases
        └ Phase             03 Object-Oriented Programming
          └ Module          Classes and objects
            └ Concept       Constructors            ← one lesson, one URL
```

A subject is either **active** (it has a roadmap) or **planned** (shown in the catalog, clearly marked, linking nowhere). A concept is `outline`, `guide` or `interactive`; outlines are labelled "soon" everywhere they appear.

## Routes

| URL | Screen | Purpose |
| --- | --- | --- |
| `/` | Landing | What Nexora is; a live lesson; the learning loop; the featured roadmap; the lab; the catalog |
| `/explore/` | Subject explorer | Every domain and subject, filterable by name and availability |
| `/learn/<subject>/` | Roadmap | Scope, outcomes, prerequisites, the phases with progress, resume |
| `/learn/<subject>/<phase>/` | Phase | Outcomes, modules, every concept with status and study time |
| `/learn/<subject>/<phase>/<concept>/` | Concept | The lesson |
| `/lab/` | Coding Lab | Editor, files, run, results |
| (no `/progress/`) | | There is no progress screen. Progress is on the roadmap page (a ring with one arc per stage, a square per lesson in every phase, the revision queue and bookmarks) and on each phase page. |
| `/data/search-index.json` | — | Static search index, fetched when search is first opened |

Routes are generated from the catalog. A new subject gets all of them with no code change.

Screens in the brief that are not separate pages: *programming-language explorer* is the Programming Languages group inside the explorer; *module explorer* is the phase page; *interactive lesson* and *code practice* are sections of the concept page; *search* is a palette available everywhere; *settings* is the theme and depth controls in place. *Project workspace* does not exist yet.

## Global navigation

Top bar on every page: logo, Explore, each active subject, Coding Lab, Progress, search (`Ctrl/⌘ K` or `/`), theme. On small screens the links collapse into a menu.

## The learning screen

```
┌────────────────┬──────────────────────────────────────┬──────────────────┐
│ LEFT           │ CENTRE                               │ RIGHT            │
│ phases 01–15   │ breadcrumb · title · summary · tags  │ status and what  │
│ modules        │ Why it exists                        │ is left to do    │
│  └ concepts    │ Explanation (3 depths)               │ bookmark, notes  │
│    with status │ Step by step (walkthrough)           │ objectives       │
│                │ Try it yourself (playground)         │ learn first      │
│                │ Code examples → Open in Lab          │ on this page     │
│                │ Where it is used · Mistakes · …      │                  │
│                │ Exercise → Lab · Checkpoint          │                  │
│                │ ← previous        next →             │                  │
└────────────────┴──────────────────────────────────────┴──────────────────┘
```

- **Left** collapses to a rail (remembered) and becomes a drawer below 1024 px.
- **Right** is shown from 1280 px; below that its status card moves to the end of the lesson.
- **Centre** keeps a readable line length at every width.

Lesson sections follow the learning loop — Understand, Visualize, Experiment, Implement, Debug, Apply, Master — and only the sections a concept has are rendered and listed under "On this page".

## Movement

- **Sequential:** previous and next at the foot of every lesson, across module and phase boundaries.
- **Hierarchical:** breadcrumb to phase and roadmap; the phase grid in the left panel jumps between phases.
- **Associative:** "learn first" and "related concepts" links.
- **Resume:** the last lesson opened is offered on the landing page and the roadmap.
- **To the lab and back:** every runnable example and every exercise opens in the lab with its files; the lab links back to the section it came from.

## States every screen handles

Loading (search index, editor, runtimes), empty (no progress yet, no search match, no filter match), failure (index not loaded, runtime offline, run rejected) and not-found. Each says what happened and what to do next.
