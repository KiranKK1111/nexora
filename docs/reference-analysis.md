# Reference analysis: Designed to Scale

A structured look at the reference, <https://designed-to-scale.vercel.app/> (and its course pages at <https://designedtoscale.app/course/>), to decide what Nexora adopts, improves and does differently.

**Method.** The site is rendered entirely in the browser, so the HTML shell says little. The analysis is based on the shell, the public stylesheet and script bundle (inspected for structure, data shape and technique — not copied), and the pre-rendered course page. Nothing from the reference is reused: no code, text, illustration, colour scheme or typeface.

## What it is

An interactive system-design course: 40 lessons in nine modules, each lesson an animated diagram stepped through one idea at a time. A single-page app with no framework.

## Findings

### Information architecture

- One screen does everything: a top bar (search, language, theme), a sidebar of modules that fold open to lessons, and the lesson itself.
- A lesson is a URL of the form `#/<lesson>/<step>`. Every step is addressable and the back button works.
- Progress and the last position are kept in `localStorage`; the home action is "continue where you left off".
- Search is a dialog over lesson titles and step names.
- Three layouts chosen before first paint: desktop, tablet and a stacked phone layout with the sidebar as a drawer.

### The lesson model — the important finding

A lesson is **data**: an ordered list of steps. Each step has a short label, a title, one or two paragraphs, an optional callout (insight, tip or warning), a set of named metrics, and a **scene** — a plain description of which entities exist, how they are linked and what is flowing. One stage engine draws every scene and animates the difference from the previous one. Lessons contain no drawing code.

That is why forty lessons feel consistent and why the bundle stays small: the cost of a new lesson is content.

### Visual design

- One typeface (a monospace) for everything; warm paper background with ink outlines in light mode, near-black in dark mode.
- Diagrams are flat, outlined shapes with a hard offset shadow; colour is used for meaning (healthy, failing, cached).
- A row of metric "chips" sits on the stage and their numbers tween when they change.
- Tokens are CSS custom properties, swapped wholesale for the dark theme.

### Animation and interaction

- No animation library. CSS transitions for state, a few keyframes for entrances, and `requestAnimationFrame` only for moving packets and tweening numbers.
- Controls: next, previous, replay the step, pause traffic. Arrow keys work.
- A timeline of dots with short labels shows where you are and lets you jump.
- Theme changes use the View Transitions API; motion is reduced when the system asks.

### Learning experience

- One change per step. The text never describes more than the picture shows.
- Each lesson starts from a problem ("users say the shop feels slow") rather than a definition.
- Numbers make trade-offs concrete: latency, hit rate, queue depth change as you step.
- Callouts carry the one sentence worth remembering.

## Decisions for Nexora

| | What | Why |
| --- | --- | --- |
| **Adopt** | Lessons as ordered steps, each with a declarative scene drawn by one engine | It is the reason the reference works and scales |
| **Adopt** | One change per step; metrics on the stage; callouts; timeline with direct jump; keyboard control | Proven to keep cognitive load low |
| **Adopt** | Progress and resume in the browser; search as a palette; reduced-motion support; no animation library | Fast, private, small |
| **Improve** | A step can highlight **lines of code** and show **program output so far** | Programming needs code beside the picture; system design did not |
| **Improve** | **Five scene kinds** (flow, memory, cells, buckets, lanes) instead of one | Stack and heap, arrays, hash tables and threads are not network diagrams |
| **Improve** | **Playgrounds**: simulators the learner drives, not only watches | Experimenting is a different activity from following |
| **Improve** | Explanations at **three depths**, examples with line notes, mistakes, exercises, checkpoints | A language course must reach "I can write it", not only "I followed it" |
| **Improve** | Mastery means doing the work; spaced revision | Opening a page is not learning |
| **Improve** | Every page **pre-rendered** as static HTML | The reference shows nothing without JavaScript and is invisible to a plain fetch; static pages are indexable, cacheable and fast on first load |
| **Improve** | Content in validated files, with **coverage tracking** against the roadmap | 500 concepts need tooling that 40 lessons did not |
| **Redesign** | Identity: three typefaces with distinct jobs, a dark ink-navy palette, soft glows instead of hard shadows | An original product, not a recolour |
| **Redesign** | Navigation: catalog → roadmap → phase → concept, with a three-panel learning screen | A multi-subject ecosystem, not a single course |
| **Redesign** | A separate Coding Lab with real execution | Out of scope for the reference; central here |
| **Not adopted** | Paid unlock, 22 interface languages | Not part of this brief |
