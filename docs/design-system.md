# Design system

Nexora's visual language. The source of truth is the token block at the top of [`apps/web/src/app/globals.css`](../apps/web/src/app/globals.css); this document explains it.

## Direction

**A debugger for concepts.** The learner is an engineer who knows the vocabulary but has not seen the thing work. So the product is laid out like the tool engineers already use to see things work: code with a current-line marker, a live view of memory beside it, and step controls underneath. Everything else is arranged around that.

### The app window

The interface is a single window that never scrolls. `body` is a fixed column — header, viewport and, on phones, a tab bar — and scrolling happens only inside panes (`.pane-scroll`). A page is one of two kinds:

- **A workspace** (lesson, lab): fixed panes that each manage their own scrolling.
- **A reading page** (home, Learn, roadmap, phase, progress): one `ScrollPage` pane.

### Navigation

Three destinations — **Learn, Lab, Progress** — as a pill group in the header and a tab bar on phones. Subjects are not in the navigation: they are reached through Learn, so the header does not change as subjects are added. The header also carries "Continue" (the last lesson), search and the theme switch.

### The lesson workspace

| Region | Contents |
| --- | --- |
| Rail (left, collapsible; a drawer on phones) | The current phase: its modules and lessons with the learner's status on each, phase progress, previous/next phase |
| Lesson head | Title, level, time, status, bookmark, previous/next lesson |
| Mode tabs | **Watch · Play · Code · Prove · Notes**, with a tick on each finished mode and a button to the next one |
| Mode panel | One mode at a time, mounted the first time it is opened |

- **Watch** fills the panel: picture and output on the left, explanation and code on the right, transport pinned at the bottom. The code panel follows the current line (amber, with a gutter arrow).
- **Play** is the simulator.
- **Code** shows each example and the exercise as tabs; complete programs are edited and run in place, and the exercise checks its output and records the practice.
- **Prove** is the checkpoint.
- **Notes** holds the theory as folds: explanation at three depths, why it exists, mistakes, best practices, comparison, interview questions, references, the learner's own notes.

### The lab

An IDE layout: files, editor tabs, a bottom panel (Output, Problems, Input), a status bar, and — when the code came from a lesson — the task docked on the right. A second tab embeds a full **VS Code workspace**.

### Rules

- One claim per section on reading pages: a plain heading and one sentence. No small uppercase label above headings, no numbered sections, no badges as decoration.
- Live content sits in a **frame**: one window style for walkthroughs, playgrounds, the code runner and questions.
- Structure comes from quiet, translucent borders and one-step surface changes. No shadows except under the primary button and floating frames.
- One gutter and one section gap (`--nx-gutter`, `--nx-section`). Columns fill their row; nothing floats beside a heading leaving a hole.
- Colour carries meaning inside diagrams only; the page is neutral with one accent. Amber marks "the line running now".
- Motion shows a change in the thing being taught. Nothing moves for decoration.

## Colour

"Graphite and signals": a neutral grey base in both themes, and eight signal colours that carry meaning. All values live in `apps/web/src/styles/tokens.css`; components use the variables, never raw colours.

| Role | Dark | Light |
| --- | --- | --- |
| Background | `#18191c` | `#f3f3f5` |
| Surface, raised surface | `#222327`, `#2a2b30` | `#ffffff`, `#f1f1f4` |
| Stage (inset areas, fields) | `#141517` | `#fafafb` |
| Text, secondary, muted | `#eeeff1`, `#bcbfc7`, `#8f929c` | `#17181c`, `#3c3e46`, `#676a75` |

Signals: blue, cyan, green, amber, orange, rose, pink, violet. Each has a dark and a light value.

- **Domains** take a signal by their position in the catalog (`features/catalog/hues.ts`), so a new domain needs no colour decision.
- **Lesson modes** are always the same colour: Watch blue, Play violet, Code green, Prove amber.
- **Inside diagrams:** green is new, amber is changed or the current line, blue is active, rose is an error.
- **`data-hue="…"`** on an element sets `--hue` for it and everything inside; cards, tiles, tags and hue buttons read it.
- **The spectrum** (`--nx-spectrum`) is the brand: the logo wire and progress lines. Nowhere else: headlines are solid text.
- **Ambient wash** (`--nx-wash`): three very faint colour fields behind the app in both themes.

## Typography

- **Display:** Bricolage Grotesque, for headlines and large numbers. Tight tracking (about -0.04em) at large sizes.
- **Text:** Figtree, 16px base, line-height 1.6.
- **Code and data:** Geist Mono.

All three are self-hosted variable fonts.

## Motion

Modelled on a study of designed-to-scale.vercel.app (see `docs/reference-analysis.md`).

- **Curves:** `--nx-ease` (0.2, 0.7, 0.2, 1) for movement; `--nx-ease-pop` (0.34, 1.56, 0.64, 1) for things that appear; exits are faster than entrances.
- **Diagrams:** a solid wire draws itself in; packets travel along a live wire; the active node lifts off its hard shadow and pulses a ring; a new cell sends out one ring; a changed value flashes its chip.
- **Walkthrough text** slides in from the side you are stepping towards.
- **Theme switch:** the new theme is revealed in a circle growing from the toggle (View Transitions API), with a plain swap where unsupported.
- **Navigation:** one highlight slides between destinations (`ui/SlidingThumb.tsx`); a new route fades up while the header stays still.
- **Explorer:** each domain's cards arrive in a stagger when the section scrolls into view (Motion, loaded only on that screen).
- Only transform and opacity are animated. Everything is cancelled under `prefers-reduced-motion`.

## Space, shape and depth

- 4 px spacing grid; sections are separated by 56 px inside a lesson and 64–80 px on marketing pages.
- Radii: 10–12 px for controls, 16–22 px for cards and stages, full for pills.
- Depth comes from borders and a one-step surface change. Shadow is used only under the primary button and the search dialog. Glow is reserved for the active node in a diagram.

## Components

| Component | Notes |
| --- | --- |
| `.btn`, `.btn-primary`, `.btn-quiet`, `.btn-sm` | 44 px tall by default (36 px small); primary is solid accent with dark text for contrast |
| `.card` | Border + surface; cards that are links lift 2 px and take an accent border on hover |
| `.badge` | Pill tinted by `--tone` |
| `.eyebrow`, `.section-title` | Section labelling |
| `.rich` | Rendered lesson text: paragraphs, bullets, inline code, bold |
| Stage, chips, code panel, output panel, step controls | From the visualization engine, styled by the same tokens |
| Depth tabs, checkpoint, status panel, lesson nav | Lesson features |

## Diagram conventions

- **One scene for every picture.** A lesson describes a picture as data in one of five kinds (flow, cells, memory, buckets, lanes). `layout/iso.ts` turns any of them into nodes, wires and floor tiles, `layout/flow.ts` lays those out, and `FlowView` draws them. To teach a new concept, write the data; do not add a renderer.
- **Large pictures:** when the stage has a fixed size (`camera`), the view frames the active part of a large diagram and moves with each step; `whole` frames everything. The learner can zoom with the wheel and drag the stage.
- **The layout guarantees no overlaps:** name pills and wire labels are placed where nothing else is, and a crowded floor is stretched until they fit.
- **Flow diagrams are an isometric scene.** `layout/flow.ts` places grid positions on a 2:1 inclined floor; wires follow the floor's two directions. Nodes are rounded solids (`NodeShape` in `react/views.tsx`): `block` by default, `store` for places things are kept. Each carries an icon; both can be set on a node (`shape`, `icon`) and are otherwise inferred from its words.
- **No animated outlines.** A node's outline never pulses, glows or changes width. The active node is brighter and lifted off its shadow.
- **Names go on pills** under the shape; wire labels go on pills with an arrow.
- **Progressive reveal.** In a walkthrough, a node is drawn from the first step that makes it active (or uses one of its wires) and stays.


- Flow nodes are rounded rectangles; the active node is filled, outlined in its tone and glows; finished nodes keep a coloured outline; irrelevant nodes fade to 38%.
- An edge something is travelling along shows moving dashes.
- Memory: stack on the left with the newest frame on top; heap on the right; references are violet arrows; unreachable objects are dashed rose.
- Cells: dashed outline for empty slots, solid for used ones; a labelled marker under an index for pointers such as `size`.
- Code: the lines a step is about are highlighted and the rest dims.

## Accessibility

- Text contrast meets WCAG AA in both themes; the primary button uses dark text on the accent for that reason.
- Every interactive element is reachable by keyboard with a visible focus ring; walkthroughs step with the arrow keys; tabs follow the tabs pattern; the search palette is a labelled combobox.
- Diagrams carry a text label; the step text beside them says everything the picture shows.
- Colour is never the only signal: states also change outline, fill, text or position.
- Live regions announce step numbers, checkpoint results and run results.
- `prefers-reduced-motion` removes transitions, autoplay and page cross-fades.

## Responsive behaviour

| Width | Layout |
| --- | --- |
| < 640 px | One column; menus collapse; cells shrink; lanes stack; wide diagrams scroll inside their stage |
| 640–1023 px | One column lesson; lesson list in a drawer |
| 1024–1279 px | Lesson list + lesson |
| ≥ 1280 px | Lesson list + lesson + right panel |

## Control kit

Styles in `apps/web/src/styles/controls.css`; behaviour from Radix UI primitives wrapped in `apps/web/src/ui/`.

| Control | Class or component | Notes |
| --- | --- | --- |
| Button | `.btn` + `.btn-primary`, `.btn-quiet`, `.btn-hue`, `.btn-sm`, `.btn-lg`, `.btn-icon` | Lifts 1px on hover, presses down on click |
| Field | `.field` (wraps an `<input>`), `.kbd` | Inset; accent ring on focus |
| Segmented switch | `.seg`, `.seg-item`, `<SlidingThumb>` | The thumb finds the current item by its ARIA state |
| Dropdown | `<Select>` (`ui/Select.tsx`, Radix Select) | Never a native `<select>` |
| Tooltip | `<Tooltip>` (`ui/Tooltip.tsx`, Radix Tooltip) | For icon-only buttons |
| Card, tile, tag | `.card`, `.tile`, `.tag`, `.tag-quiet` | Coloured by `data-hue` |

Style modules: `tokens.css`, `controls.css`, `shell.css`, `motion.css`, `explorer.css`, `landing.css`, `progress.css`, imported by `app/globals.css`.

## Rules that keep the product generic

- **No screen names a subject in its own copy.** The landing page, explorer and roadmap pages read subjects, counts and demo lessons from the curriculum. A new subject appears everywhere without a code change.
- **The landing demo** is the first lesson in the curriculum that has a walkthrough, a playground, a checkpoint and a runnable example (`app/page.tsx`).
- **A screen's own header control** goes through `features/shell/HeaderSlot.tsx`; the header does not know which screen put it there. The slot is hidden on phones, where the screen shows the control itself.
- **Icon-only buttons** use `.btn-icon` and need an `aria-label`.

## Scrolling and fill layouts

- **Scrolling:** only `.pane-scroll` regions scroll. Scrollbars are styled once, globally (`--nx-scroll-thumb`); do not set `scrollbar-width` or `scrollbar-color` on individual elements, because Chromium then ignores the themed bar.
- **Fill layouts:** a mode that should reach the bottom of its pane uses the `code-mode` / `code-split` pattern (flex column, `min-height: 0`, inner panes scroll) and is rendered without a `pane-scroll` wrapper.
- **Display in unlayered CSS:** do not set `display` in a component class that is toggled with Tailwind's `hidden` / `md:flex`; unlayered rules beat utilities.
